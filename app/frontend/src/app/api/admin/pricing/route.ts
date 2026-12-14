/**
 * GET  /api/admin/pricing?wallet=…   — a customer's fee rate
 * POST /api/admin/pricing            — set it   { wallet, feeBps }
 *
 * Admin only (ADMIN_WALLETS). Fees are agreed per customer by volume, so this
 * is the only place a rate is written; customers cannot change their own.
 */

import { NextRequest, NextResponse } from "next/server";
import { logger } from "@/lib/logger";
import { requireAdmin } from "@/lib/admin-auth";
import { isValidSolanaAddress } from "@/lib/wallet-session";
import {
    MAX_FEE_BPS,
    getCustomerPricing,
    parseFeeBps,
    setCustomerFeeBps,
} from "@/lib/pricing";

export async function GET(request: NextRequest) {
    const auth = requireAdmin(request);
    if (!auth.ok) return auth.response;

    const wallet = request.nextUrl.searchParams.get("wallet") || "";
    if (!isValidSolanaAddress(wallet)) {
        return NextResponse.json({ error: "Valid wallet is required" }, { status: 400 });
    }
    return NextResponse.json({ wallet, pricing: await getCustomerPricing(wallet) });
}

export async function POST(request: NextRequest) {
    const auth = requireAdmin(request);
    if (!auth.ok) return auth.response;

    let body: { wallet?: unknown; feeBps?: unknown };
    try {
        body = await request.json();
    } catch {
        return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
    }
    if (typeof body.wallet !== "string" || !isValidSolanaAddress(body.wallet)) {
        return NextResponse.json({ error: "Valid wallet is required" }, { status: 400 });
    }
    const feeBps = parseFeeBps(body.feeBps);
    if (feeBps === null) {
        return NextResponse.json(
            { error: `feeBps must be a whole number from 0 to ${MAX_FEE_BPS}` },
            { status: 400 },
        );
    }

    const pricing = await setCustomerFeeBps(body.wallet, feeBps, auth.wallet);
    logger.info(
        `[admin/pricing] ${body.wallet.slice(0, 8)}… set to ${feeBps} bps by ${auth.wallet ?? "legacy admin"}`,
    );
    return NextResponse.json({ wallet: body.wallet, pricing });
}
