/**
 * Who may act on which Squads vault (server only).
 *
 * The caller is identified by the verified wallet in the `offbank_session`
 * cookie — never by anything in the request body. That wallet reaches a vault
 * either as the merchant that owns it, or through an active team seat bound
 * to the wallet when the invite was accepted.
 *
 * This deliberately does NOT use `requireMerchantSession`, which auto-creates
 * a merchant record for unknown wallets: a team member must not end up with a
 * stray merchant of their own just by opening the approvals page.
 *
 * Reaching a vault here only decides what the caller may SEE and what the
 * platform will sponsor. Whether they can actually propose, approve or
 * execute is decided by the Squads program from the on-chain member list.
 */

import { NextRequest, NextResponse } from "next/server";
import { Keypair } from "@solana/web3.js";
import { getSessionWallet } from "@/lib/wallet-session";
import { getMerchant, getMerchantByWallet } from "@/lib/db";
import { getActiveSeatsByWallet } from "@/lib/team";
import type { TeamRole } from "@/lib/team-roles";
import { logger } from "@/lib/logger";

export interface VaultAccess {
    /** Verified session wallet (the signer). */
    wallet: string;
    merchantId: string;
    merchantName: string;
    multisigPda: string;
    /** Vault PDA (settlement address), when the merchant record has it. */
    vaultPda: string | null;
    relation: "owner" | TeamRole;
}

export async function resolveVaultAccess(
    request: NextRequest,
): Promise<VaultAccess | { response: NextResponse }> {
    const wallet = getSessionWallet(request);
    if (!wallet) {
        return { response: NextResponse.json({ error: "Unauthorized" }, { status: 401 }) };
    }

    const own = await getMerchantByWallet(wallet);
    if (own?.multisigPda) {
        return {
            wallet,
            merchantId: own.id,
            merchantName: own.name,
            multisigPda: own.multisigPda,
            vaultPda: own.walletAddress || null,
            relation: "owner",
        };
    }

    for (const seat of await getActiveSeatsByWallet(wallet)) {
        const merchant = await getMerchant(seat.merchantId);
        if (merchant?.multisigPda) {
            return {
                wallet,
                merchantId: merchant.id,
                merchantName: merchant.name,
                multisigPda: merchant.multisigPda,
                vaultPda: merchant.walletAddress || null,
                relation: seat.role,
            };
        }
    }

    return {
        response: NextResponse.json(
            { error: "No vault is linked to this sign-in", code: "no_vault" },
            { status: 404 },
        ),
    };
}

/** The platform fee payer that sponsors rent + fees, or null if unset. */
export function getSponsorKeypair(): Keypair | null {
    const secret = process.env.FEE_PAYER_SECRET_KEY;
    if (!secret) return null;
    try {
        return Keypair.fromSecretKey(Uint8Array.from(JSON.parse(secret)));
    } catch {
        logger.error("[vault] FEE_PAYER_SECRET_KEY is malformed");
        return null;
    }
}
