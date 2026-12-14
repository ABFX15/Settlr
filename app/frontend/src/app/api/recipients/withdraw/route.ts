/**
 * POST /api/recipients/withdraw — Withdraw balance to wallet
 *
 * Body: { amount?: number } — if omitted, withdraws full balance.
 * Authenticated by the signed recipient session cookie.
 *
 * This executes an on-chain USDC transfer from the platform treasury
 * to the recipient's saved wallet address.
 */
import { logger } from "@/lib/logger";
import { sendFromPlatformWallet } from "@/lib/platform-transfer";
import { getStablecoin } from "@/lib/tokens";

import { NextRequest, NextResponse } from "next/server";
import { requireRecipientSession } from "@/lib/recipient-session";
import {
    getOrCreateBalance,
    debitBalance,
} from "@/lib/db";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";


export async function POST(request: NextRequest) {
    try {
        const rateLimited = await checkRateLimit(`withdraw:${getClientIp(request)}`);
        if (rateLimited) return rateLimited;

        const recipient = await requireRecipientSession(request);
        if (!recipient) {
            return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
        }

        if (!recipient.walletAddress) {
            return NextResponse.json(
                { error: "No wallet address saved. Update your profile first." },
                { status: 400 }
            );
        }

        const body = await request.json().catch(() => ({}));
        const balance = await getOrCreateBalance(recipient.id, "USDC");

        if (balance.balance <= 0) {
            return NextResponse.json(
                { error: "No balance to withdraw" },
                { status: 400 }
            );
        }

        const amount = body.amount && body.amount > 0
            ? Math.min(body.amount, balance.balance)
            : balance.balance;

        if (amount < 0.01) {
            return NextResponse.json(
                { error: "Minimum withdrawal is $0.01" },
                { status: 400 }
            );
        }

        // Execute on-chain transfer
        let txSignature = "";
        try {
            // Recipient balances are held as a USDC ledger.
            txSignature = await sendFromPlatformWallet({
                recipientWallet: recipient.walletAddress,
                amount,
                token: getStablecoin("USDC"),
            });
        } catch (err) {
            logger.error("[recipients/withdraw] Transfer failed:", err);
            if (process.env.NODE_ENV === "development" || !process.env.FEE_PAYER_SECRET_KEY) {
                txSignature = `demo_withdraw_${Date.now()}`;
            } else {
                return NextResponse.json(
                    { error: "Failed to execute withdrawal" },
                    { status: 500 }
                );
            }
        }

        // Debit the balance
        const updatedBalance = await debitBalance(recipient.id, amount, txSignature, "USDC");

        return NextResponse.json({
            success: true,
            amount,
            currency: "USDC",
            txSignature,
            walletAddress: recipient.walletAddress,
            remainingBalance: updatedBalance.balance,
        });
    } catch (error) {
        logger.error("[recipients/withdraw] Error:", error);
        return NextResponse.json(
            { error: "Failed to process withdrawal" },
            { status: 500 }
        );
    }
}
