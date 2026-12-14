/**
 * POST /api/vault/audit — record who proposed / approved / rejected / executed
 * a vault proposal, with the Solana transaction that did it.
 *
 * Nothing is taken on trust from the client. Before a row is written the
 * server checks that the transaction exists and succeeded, was signed by the
 * caller's verified session wallet, touches this vault's proposal, and that
 * the on-chain proposal now reflects the claimed action.
 */

import { NextRequest, NextResponse } from "next/server";
import { Connection, PublicKey } from "@solana/web3.js";
import * as multisig from "@sqds/multisig";
import { logger } from "@/lib/logger";
import { SOLANA_RPC_URL } from "@/lib/constants";
import { checkRateLimit } from "@/lib/rate-limit";
import { listProposalDetails, SQUADS_PROGRAM_ID } from "@/lib/squads";
import { resolveVaultAccess } from "@/lib/vault-access";
import {
    recordVaultAuditEvent,
    TeamStorageUnavailableError,
    type AuditAction,
} from "@/lib/team";

const ACTIONS: AuditAction[] = ["proposed", "approved", "rejected", "executed"];
const SIGNATURE_RE = /^[1-9A-HJ-NP-Za-km-z]{64,88}$/;

export async function POST(request: NextRequest) {
    const access = await resolveVaultAccess(request);
    if ("response" in access) return access.response;

    const limited = await checkRateLimit(`vault-audit:${access.wallet}`);
    if (limited) return limited;

    let body: { signature?: unknown; transactionIndex?: unknown; action?: unknown };
    try {
        body = await request.json();
    } catch {
        return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
    }
    const signature = typeof body.signature === "string" ? body.signature : "";
    const index = Number(body.transactionIndex);
    const action = body.action as AuditAction;
    if (!SIGNATURE_RE.test(signature) || !Number.isInteger(index) || index < 1 || !ACTIONS.includes(action)) {
        return NextResponse.json({ error: "Invalid audit event" }, { status: 400 });
    }

    try {
        const connection = new Connection(SOLANA_RPC_URL, "confirmed");
        const multisigPda = new PublicKey(access.multisigPda);
        const [proposalPda] = multisig.getProposalPda({
            multisigPda,
            transactionIndex: BigInt(index),
            programId: SQUADS_PROGRAM_ID,
        });

        const tx = await connection.getTransaction(signature, {
            commitment: "confirmed",
            maxSupportedTransactionVersion: 0,
        });
        if (!tx || tx.meta?.err) {
            return NextResponse.json({ error: "Transaction not confirmed" }, { status: 409 });
        }
        const msg = tx.transaction.message;
        const keys = msg.staticAccountKeys.map((k) => k.toBase58());
        const signers = keys.slice(0, msg.header.numRequiredSignatures);
        if (
            !signers.includes(access.wallet) ||
            !keys.includes(proposalPda.toBase58()) ||
            !keys.includes(SQUADS_PROGRAM_ID.toBase58())
        ) {
            return NextResponse.json(
                { error: "Transaction does not match this proposal" },
                { status: 400 },
            );
        }

        const details = (
            await listProposalDetails(connection, multisigPda, { lookback: 100 })
        ).find((p) => p.transactionIndex === index);
        if (!details) {
            return NextResponse.json({ error: "Proposal not found" }, { status: 404 });
        }
        const reflected =
            (action === "proposed" && details.proposer === access.wallet) ||
            (action === "approved" && details.approvers.includes(access.wallet)) ||
            (action === "rejected" && details.rejectors.includes(access.wallet)) ||
            (action === "executed" && details.status === "executed");
        if (!reflected) {
            return NextResponse.json(
                { error: "On-chain state does not show this action" },
                { status: 409 },
            );
        }

        await recordVaultAuditEvent({
            merchantId: access.merchantId,
            multisigPda: access.multisigPda,
            transactionIndex: index,
            action,
            kind: details.kind,
            actorWallet: access.wallet,
            txSignature: signature,
            details: { actions: details.actions },
        });
        return NextResponse.json({ ok: true });
    } catch (err) {
        if (err instanceof TeamStorageUnavailableError) {
            // Migration not applied yet. The on-chain record is still complete;
            // only the transaction link / executor name is missing.
            return NextResponse.json({ ok: false, code: "audit_storage_unavailable" });
        }
        logger.error("[vault/audit] failed:", err);
        return NextResponse.json({ error: "Failed to record audit event" }, { status: 500 });
    }
}
