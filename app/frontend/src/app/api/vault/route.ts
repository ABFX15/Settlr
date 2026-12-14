/**
 * GET /api/vault — everything the approvals page needs in one call:
 * the vault's threshold and signers, the caller's own permissions, recent
 * proposals (open and finished) read from chain, and the recorded audit
 * events (who did what, with which transaction).
 */

import { NextRequest, NextResponse } from "next/server";
import { Connection, PublicKey } from "@solana/web3.js";
import { TOKEN_PROGRAM_ID, TOKEN_2022_PROGRAM_ID } from "@solana/spl-token";
import { logger } from "@/lib/logger";
import { SOLANA_RPC_URL } from "@/lib/constants";
import { STABLECOINS, tokenAccountFor } from "@/lib/tokens";
import { getVaultInfo, listProposalDetails } from "@/lib/squads";
import { getSponsorKeypair, resolveVaultAccess } from "@/lib/vault-access";
import { listTeamMembers, listVaultAuditEvents } from "@/lib/team";
import { getMerchant } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
    const access = await resolveVaultAccess(request);
    if ("response" in access) return access.response;

    try {
        const connection = new Connection(SOLANA_RPC_URL, "confirmed");
        const multisigPda = new PublicKey(access.multisigPda);
        const sponsor = getSponsorKeypair();

        const info = await getVaultInfo(connection, multisigPda);
        if (!info) {
            return NextResponse.json(
                { error: "Vault not found on-chain", code: "vault_missing" },
                { status: 404 },
            );
        }

        const [proposals, audit, merchant, team] = await Promise.all([
            listProposalDetails(connection, multisigPda, {
                sponsorKey: sponsor?.publicKey,
            }),
            listVaultAuditEvents(access.merchantId, access.multisigPda),
            getMerchant(access.merchantId),
            // Seat list is only used to put names on addresses.
            listTeamMembers(access.merchantId).catch(() => []),
        ]);

        // Vault balance in each supported stablecoin.
        const balances = await Promise.all(
            STABLECOINS.map(async (token) => {
                try {
                    const bal = await connection.getTokenAccountBalance(
                        tokenAccountFor(token, info.vaultPda),
                        "confirmed",
                    );
                    return { symbol: token.symbol, amount: bal.value.uiAmount ?? 0 };
                } catch {
                    return { symbol: token.symbol, amount: 0 }; // account not created yet
                }
            }),
        );
        const usdcBalance = balances.find((b) => b.symbol === "USDC")?.amount ?? 0;

        // Payments name a token account; resolve each to the wallet that owns it.
        const destinations = [
            ...new Set(
                proposals.flatMap((p) =>
                    p.actions.flatMap((a) =>
                        a.type === "payment" ? [a.destinationTokenAccount] : [],
                    ),
                ),
            ),
        ];
        const recipients: Record<string, string> = {};
        if (destinations.length > 0) {
            const infos = await connection.getMultipleAccountsInfo(
                destinations.map((d) => new PublicKey(d)),
                "confirmed",
            );
            infos.forEach((acc, i) => {
                if (
                    acc &&
                    (acc.owner.equals(TOKEN_PROGRAM_ID) ||
                        acc.owner.equals(TOKEN_2022_PROGRAM_ID)) &&
                    acc.data.length >= 64
                ) {
                    recipients[destinations[i]] = new PublicKey(
                        acc.data.subarray(32, 64),
                    ).toBase58();
                }
            });
        }

        // Labels for addresses: the owner's signer, then accepted team seats.
        const labels: Record<string, string> = {};
        for (const m of team) {
            if (m.signerWallet && m.status === "active") labels[m.signerWallet] = m.email;
        }
        if (merchant?.signerWallet) labels[merchant.signerWallet] = "Owner";

        const me = info.members.find((m) => m.key.toBase58() === access.wallet);

        return NextResponse.json({
            merchantName: access.merchantName,
            relation: access.relation,
            you: { wallet: access.wallet, permissions: me?.permissions ?? 0, isMember: !!me },
            vault: {
                multisigPda: access.multisigPda,
                vaultPda: info.vaultPda.toBase58(),
                threshold: info.threshold,
                usdcBalance,
                balances,
                members: info.members.map((m) => ({
                    address: m.key.toBase58(),
                    permissions: m.permissions,
                    label: labels[m.key.toBase58()] ?? null,
                })),
            },
            proposals,
            recipients,
            labels,
            audit,
            sponsored: !!sponsor,
        });
    } catch (err) {
        logger.error("[vault] GET failed:", err);
        return NextResponse.json({ error: "Failed to load vault" }, { status: 500 });
    }
}
