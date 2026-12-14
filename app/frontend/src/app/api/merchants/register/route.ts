import { logger } from "@/lib/logger";
import { NextRequest, NextResponse } from "next/server";
import { createMerchant, getMerchantByWallet, getMerchantBySignerWallet } from "@/lib/db";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";
import { getSessionWallet, isValidSolanaAddress } from "@/lib/wallet-session";
import { getVaultInfo, SQUADS_PROGRAM_ID } from "@/lib/squads";
import { SOLANA_RPC_URL } from "@/lib/constants";
import { Connection, PublicKey } from "@solana/web3.js";
import * as multisig from "@sqds/multisig";

/**
 * Proves the signed-in wallet controls `vaultAddress`: it must be vault 0 of
 * the given Squads multisig, and the wallet must be a member of that multisig
 * on-chain. Returns an error response, or null when the proof holds.
 */
async function verifyVaultControl(
    sessionWallet: string,
    vaultAddress: string,
    multisigPda: unknown,
): Promise<NextResponse | null> {
    if (!isValidSolanaAddress(multisigPda)) {
        return NextResponse.json(
            { error: "multisigPda is required when the settlement address is not your signed-in wallet" },
            { status: 400 }
        );
    }
    const multisigKey = new PublicKey(multisigPda);
    const [derivedVault] = multisig.getVaultPda({
        multisigPda: multisigKey,
        index: 0,
        programId: SQUADS_PROGRAM_ID,
    });
    if (derivedVault.toBase58() !== vaultAddress) {
        return NextResponse.json(
            { error: "Settlement address is not the vault of the given multisig" },
            { status: 400 }
        );
    }
    const info = await getVaultInfo(new Connection(SOLANA_RPC_URL, "confirmed"), multisigKey);
    if (!info) {
        return NextResponse.json(
            { error: "Could not read the vault on-chain yet. Wait a few seconds and try again." },
            { status: 503 }
        );
    }
    if (!info.members.some((m) => m.key.toBase58() === sessionWallet)) {
        return NextResponse.json(
            { error: "Your wallet is not a member of this vault" },
            { status: 403 }
        );
    }
    return null;
}

/**
 * POST /api/merchants/register
 * Register a new merchant.
 *
 * Requires a wallet session (wallet signature or Privy sign-in). The caller
 * can only register themselves: the signer must be the signed-in wallet, and
 * a separate settlement address must be a Squads vault that wallet is a
 * member of. Nobody can register a record for a wallet they don't control.
 * 
 * Accepts:
 *   - name: Business name (required)
 *   - walletAddress: Settlement address — vault PDA if Squads, or personal wallet (required)
 *   - signerWallet: The user's personal wallet (Phantom/Solflare) for auth lookups
 *   - multisigPda: The Squads multisig PDA (if using Squads vault)
 *   - licenseNumber: Cannabis license number (optional)
 *   - websiteUrl: Business website (optional)
 *   - webhookUrl: Webhook endpoint (optional)
 */
export async function POST(request: NextRequest) {
    try {
        // Rate limit by IP
        const rateLimited = await checkRateLimit(`register:${getClientIp(request)}`);
        if (rateLimited) return rateLimited;

        const sessionWallet = getSessionWallet(request);
        if (!sessionWallet) {
            return NextResponse.json(
                { error: "Sign in with your wallet to register" },
                { status: 401 }
            );
        }

        const body = await request.json();
        const { name, websiteUrl, walletAddress, webhookUrl, signerWallet, licenseNumber } = body;
        let multisigPda: string | null = null;

        // Validate required fields
        if (!name || typeof name !== "string" || name.trim().length < 2) {
            return NextResponse.json(
                { error: "Business name is required (min 2 characters)" },
                { status: 400 }
            );
        }

        if (!walletAddress || typeof walletAddress !== "string") {
            return NextResponse.json(
                { error: "Wallet address is required" },
                { status: 400 }
            );
        }

        // Validate Solana address format
        const solanaAddressRegex = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
        if (!solanaAddressRegex.test(walletAddress)) {
            return NextResponse.json(
                { error: "Invalid Solana wallet address" },
                { status: 400 }
            );
        }

        // The signer is always the signed-in wallet.
        if ((signerWallet || walletAddress) !== sessionWallet) {
            return NextResponse.json(
                { error: "You can only register the wallet you are signed in with" },
                { status: 403 }
            );
        }

        // A settlement address other than the signed-in wallet must be a
        // Squads vault that wallet controls.
        if (walletAddress !== sessionWallet) {
            const failure = await verifyVaultControl(sessionWallet, walletAddress, body.multisigPda);
            if (failure) return failure;
            multisigPda = body.multisigPda;
        }

        // Check if already registered by wallet_address OR signer_wallet
        const existingByWallet = await getMerchantByWallet(walletAddress);
        const existingBySigner = await getMerchantBySignerWallet(sessionWallet);
        const existing = existingByWallet || existingBySigner;

        if (existing) {
            return NextResponse.json(
                { error: "This wallet address is already registered" },
                { status: 409 }
            );
        }

        // Create merchant with all fields
        const merchant = await createMerchant({
            name: name.trim(),
            websiteUrl: websiteUrl || null,
            walletAddress,
            webhookUrl: webhookUrl || null,
            signerWallet: sessionWallet,
            multisigPda,
            licenseNumber: licenseNumber || null,
        });

        return NextResponse.json({
            success: true,
            merchant: {
                id: merchant.id,
                name: merchant.name,
                walletAddress: merchant.walletAddress,
                signerWallet: merchant.signerWallet,
                multisigPda: merchant.multisigPda,
                createdAt: merchant.createdAt,
            },
        });
    } catch (error) {
        logger.error("Merchant registration error:", error);
        return NextResponse.json(
            { error: error instanceof Error ? error.message : "Registration failed" },
            { status: 500 }
        );
    }
}

/**
 * GET /api/merchants/register
 * Check if a wallet is already registered (checks both wallet_address and signer_wallet)
 */
export async function GET(request: NextRequest) {
    try {
        const { searchParams } = new URL(request.url);
        const walletAddress = searchParams.get("wallet");

        if (!walletAddress) {
            return NextResponse.json(
                { error: "Wallet address is required" },
                { status: 400 }
            );
        }

        // getMerchantByWallet now checks both wallet_address and signer_wallet
        const merchant = await getMerchantByWallet(walletAddress);

        return NextResponse.json({
            registered: !!merchant,
            merchant: merchant
                ? {
                    id: merchant.id,
                    name: merchant.name,
                    walletAddress: merchant.walletAddress,
                    signerWallet: merchant.signerWallet,
                    multisigPda: merchant.multisigPda,
                }
                : null,
        });
    } catch (error) {
        logger.error("Merchant lookup error:", error);
        return NextResponse.json(
            { error: "Failed to check registration" },
            { status: 500 }
        );
    }
}
