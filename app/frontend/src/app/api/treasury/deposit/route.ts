/**
 * POST /api/treasury/deposit — Generate deposit instructions or record a deposit
 *
 * Body: { amount?: number, txSignature?: string, wallet?: string }
 *
 * Two modes:
 * 1. No txSignature: Returns deposit address + instructions for the merchant to send USDC
 * 2. With txSignature: Records a confirmed deposit and credits the merchant balance
 *
 * Authentication: X-API-Key header OR wallet field in body (dashboard)
 */
import { logger } from "@/lib/logger";
import { USDC_MINT_ADDRESS, IS_DEVNET } from "@/lib/constants";

import { NextRequest, NextResponse } from "next/server";
import {
    validateApiKey,
    getOrCreateMerchantBalance,
    creditMerchantBalance,
} from "@/lib/db";
import { dispatchWebhookEvent } from "@/lib/webhooks";
import { requireMerchantSession } from "@/lib/merchant-auth";
import { verifyStablecoinPayment } from "@/lib/verify-payment";
import { DEFAULT_STABLECOIN, STABLECOINS, findStablecoin } from "@/lib/tokens";

export async function POST(request: NextRequest) {
    try {
        const body = await request.json();

        // Authenticate — signed merchant session (dashboard) or API key (SDK).
        // Never trust an unauthenticated `wallet` body field: it would let a
        // caller credit any merchant's treasury.
        let merchantId: string | undefined;
        let merchantWallet: string | undefined;

        const session = await requireMerchantSession(request);
        if (session) {
            merchantId = session.merchantId;
            merchantWallet = session.merchantWallet;
        } else {
            const apiKey =
                request.headers.get("x-api-key") ||
                request.headers.get("authorization")?.replace("Bearer ", "");
            if (!apiKey) {
                return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
            }
            const validation = await validateApiKey(apiKey);
            if (!validation.valid || !validation.merchantId || !validation.merchantWallet) {
                return NextResponse.json(
                    { error: validation.error || "Invalid API key" },
                    { status: 401 }
                );
            }
            merchantId = validation.merchantId;
            merchantWallet = validation.merchantWallet;
        }

        const { amount, txSignature } = body;

        // Mode 1: Generate deposit instructions
        if (!txSignature) {
            const balance = await getOrCreateMerchantBalance(merchantId!);

            // The deposit address is the merchant's own wallet address.
            // Users fund their treasury by sending USDC to their connected wallet.
            const depositAddress = body.wallet || "DjLFeMQ3E6i5CxERRVbQZbAHP1uF4XspLMYafjz3rSQV";

            const token = findStablecoin(body.currency ?? DEFAULT_STABLECOIN);
            if (!token) {
                return NextResponse.json(
                    { error: "Unsupported currency" },
                    { status: 400 }
                );
            }

            return NextResponse.json({
                depositAddress,
                mint: token.mint,
                // Kept for existing integrations; equals `mint` for USDC.
                usdcMint: USDC_MINT_ADDRESS,
                tokenProgram: token.program,
                supportedCurrencies: STABLECOINS.map((t) => ({ currency: t.symbol, mint: t.mint })),
                network: "solana",
                cluster: IS_DEVNET ? "devnet" : "mainnet-beta",
                currency: token.symbol,
                currentBalance: {
                    available: balance.available,
                    pending: balance.pending,
                    reserved: balance.reserved,
                },
                instructions: `Send ${token.symbol} to ${depositAddress} on Solana ${IS_DEVNET ? "devnet" : "mainnet-beta"}. After sending, call this endpoint again with the txSignature to confirm.`,
            });
        }

        // Mode 2: Record a confirmed deposit
        if (typeof txSignature !== "string" || txSignature.length < 10) {
            return NextResponse.json(
                { error: "Valid txSignature is required" },
                { status: 400 }
            );
        }

        // Validate amount
        if (!amount || typeof amount !== "number" || amount <= 0) {
            return NextResponse.json(
                { error: "Amount must be a positive number" },
                { status: 400 }
            );
        }

        if (amount > 1_000_000) {
            return NextResponse.json(
                { error: "Maximum single deposit is $1,000,000" },
                { status: 400 }
            );
        }

        // In production, we would verify the transaction on-chain:
        // 1. Fetch the transaction by signature
        // 2. Verify it's a USDC transfer to our deposit address
        // 3. Verify the amount matches
        // 4. Verify it's confirmed/finalized
        // For now, we trust the reported amount (dev mode)

        // Verify the deposit ON-CHAIN before crediting: the signature must be a
        // confirmed USDC transfer of at least `amount` to the merchant's wallet.
        // Without this, a caller could credit themselves arbitrary balance.
        // The ledger keeps one balance per stablecoin; the deposit is checked
        // against, and credited in, the token named in the request.
        const token = findStablecoin(body.currency ?? DEFAULT_STABLECOIN);
        if (!token) {
            return NextResponse.json(
                { error: "Unsupported currency" },
                { status: 400 }
            );
        }
        const verification = await verifyStablecoinPayment({
            signature: txSignature,
            recipientWallet: merchantWallet!,
            amount,
            token,
        });
        if (!verification.ok) {
            logger.warn(
                `[treasury/deposit] deposit verification failed for ${merchantId}: ${verification.error}`,
            );
            return NextResponse.json(
                {
                    error: "deposit_not_verified",
                    message:
                        verification.error ||
                        "Could not verify this deposit on-chain.",
                },
                { status: 400 }
            );
        }
        const verifiedAmount = amount;

        // Credit the merchant balance
        const updatedBalance = await creditMerchantBalance(
            merchantId!,
            verifiedAmount,
            {
                currency: token.symbol,
                txSignature,
                description: `Deposit of ${verifiedAmount} ${token.symbol} (tx: ${txSignature.slice(0, 12)}...)`,
            }
        );

        // Dispatch deposit.confirmed webhook
        dispatchWebhookEvent(merchantId!, "deposit.confirmed", {
            amount: verifiedAmount,
            currency: token.symbol,
            txSignature,
            balanceAfter: updatedBalance.available,
            totalDeposited: updatedBalance.totalDeposited,
        }).catch((err) => logger.error("[webhooks] dispatch error:", err));

        return NextResponse.json({
            status: "credited",
            amount: verifiedAmount,
            currency: token.symbol,
            txSignature,
            balance: {
                available: updatedBalance.available,
                pending: updatedBalance.pending,
                reserved: updatedBalance.reserved,
                totalDeposited: updatedBalance.totalDeposited,
            },
        });
    } catch (error) {
        logger.error("[treasury/deposit] Error:", error);
        return NextResponse.json(
            { error: "Failed to process deposit" },
            { status: 500 }
        );
    }
}
