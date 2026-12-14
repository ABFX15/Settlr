import { logger } from "@/lib/logger";
import { NextRequest, NextResponse } from "next/server";
import { getAcceptedStablecoins } from "@/lib/pricing";
import { DEFAULT_STABLECOIN, SUPPORTED_STABLECOIN_SYMBOLS, findStablecoin } from "@/lib/tokens";
import { PublicKey } from "@solana/web3.js";
import {
    createCheckoutSession,
    getCheckoutSession,
    updateCheckoutSession,
    CheckoutSession,
} from "@/lib/db";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";
import { checkoutSessions } from "../store";
import { watchAddress } from "@/lib/helius";

// Generate a unique checkout session ID
function generateSessionId(): string {
    const chars = "abcdefghijklmnopqrstuvwxyz0123456789";
    let id = "cs_";
    for (let i = 0; i < 24; i++) {
        id += chars[Math.floor(Math.random() * chars.length)];
    }
    return id;
}

// Validate Solana address
function isValidSolanaAddress(address: string): boolean {
    try {
        new PublicKey(address);
        return true;
    } catch {
        return false;
    }
}

/**
 * POST /api/checkout/sessions
 * 
 * Create a new checkout session (like Stripe Checkout)
 * 
 * Request body:
 * {
 *   merchantId: string,
 *   merchantName: string,
 *   merchantWallet: string,
 *   amount: number,
 *   currency?: "USDC" | "USDT" | "USDG",  // default USDC
 *   description?: string,
 *   metadata?: Record<string, string>,
 *   successUrl: string,
 *   cancelUrl: string,
 *   webhookUrl?: string,
 *   private?: boolean  // Enable private payment (amounts encrypted on-chain)
 * }
 */
export async function POST(request: NextRequest) {
    try {
        // Rate limit by IP
        const rateLimited = await checkRateLimit(`checkout:${getClientIp(request)}`);
        if (rateLimited) return rateLimited;

        const body = await request.json();

        // Validate required fields
        const { merchantId, merchantName, merchantWallet, amount, successUrl, cancelUrl, webhookUrl, description, metadata } = body;
        const isPrivate = body.private === true; // Privacy mode - encrypt amounts on-chain

        if (!merchantId || !merchantName || !merchantWallet || !amount || !successUrl || !cancelUrl) {
            return NextResponse.json(
                { error: "Missing required fields: merchantId, merchantName, merchantWallet, amount, successUrl, cancelUrl" },
                { status: 400 }
            );
        }

        if (!isValidSolanaAddress(merchantWallet)) {
            return NextResponse.json(
                { error: "Invalid merchant wallet address" },
                { status: 400 }
            );
        }

        if (typeof amount !== "number" || amount <= 0) {
            return NextResponse.json(
                { error: "Amount must be a positive number" },
                { status: 400 }
            );
        }

        // Create checkout session using database layer
        const now = Date.now();
        const expiresAt = now + 30 * 60 * 1000; // 30 minutes expiry

        // The stablecoin this session is priced in. Fixed here, server-side;
        // completion is verified against this token only.
        const token = findStablecoin(body.currency ?? DEFAULT_STABLECOIN);
        if (!token) {
            return NextResponse.json(
                { error: `Unsupported currency. Use one of: ${SUPPORTED_STABLECOIN_SYMBOLS.join(", ")}` },
                { status: 400 }
            );
        }

        const accepted = await getAcceptedStablecoins(merchantWallet);
        if (!accepted.includes(token.symbol)) {
            return NextResponse.json(
                { error: `This account does not accept ${token.symbol}. Accepted: ${accepted.join(", ")}` },
                { status: 400 }
            );
        }

        const session = await createCheckoutSession({
            merchantId,
            merchantName,
            merchantWallet,
            amount,
            currency: token.symbol,
            description,
            metadata,
            successUrl,
            cancelUrl,
            webhookUrl,
            expiresAt,
            private: isPrivate,
        });

        // Also store in legacy map for backwards compatibility
        checkoutSessions.set(session.id, session);

        // Server-side confirmation: register the checkout's reference key with
        // Helius so the payment is confirmed even if the buyer's browser closes.
        // No-ops when Helius isn't configured (client polling still works).
        const reference = (metadata as { reference?: string } | undefined)
            ?.reference;
        if (reference) {
            watchAddress(reference).catch(() => {});
        }

        // Build checkout URL
        const baseUrl = request.nextUrl.origin;
        const checkoutUrl = `${baseUrl}/checkout/${session.id}`;

        return NextResponse.json({
            id: session.id,
            url: checkoutUrl,
            expiresAt: session.expiresAt,
            status: "pending",
        });

    } catch (error) {
        logger.error("Error creating checkout session:", error);
        return NextResponse.json(
            { error: "Failed to create checkout session" },
            { status: 500 }
        );
    }
}

/**
 * GET /api/checkout/sessions?id=xxx
 * 
 * Get checkout session details
 */
export async function GET(request: NextRequest) {
    const sessionId = request.nextUrl.searchParams.get("id");

    if (!sessionId) {
        return NextResponse.json(
            { error: "Session ID required" },
            { status: 400 }
        );
    }

    // Try database first, then fallback to in-memory
    let session = await getCheckoutSession(sessionId);

    if (!session) {
        // Fallback to legacy in-memory store
        session = checkoutSessions.get(sessionId) || null;
    }

    if (!session) {
        return NextResponse.json(
            { error: "Session not found" },
            { status: 404 }
        );
    }

    // Check if expired
    if (session.status === "pending" && Date.now() > session.expiresAt) {
        session.status = "expired";
        await updateCheckoutSession(sessionId, { status: "expired" });
        checkoutSessions.set(sessionId, session);
    }

    return NextResponse.json(session);
}

// Clean up expired sessions (legacy, keep for backwards compatibility)
function cleanupExpiredSessions() {
    const now = Date.now();
    for (const [id, session] of checkoutSessions.entries()) {
        if (session.status === "pending" && now > session.expiresAt) {
            session.status = "expired";
            checkoutSessions.set(id, session);
        }
        // Remove sessions older than 24 hours
        if (now - session.createdAt > 24 * 60 * 60 * 1000) {
            checkoutSessions.delete(id);
        }
    }
}
