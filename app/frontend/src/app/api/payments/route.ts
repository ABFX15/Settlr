import { logger } from "@/lib/logger";
import { NextRequest, NextResponse } from "next/server";
import { getPaymentsByMerchant } from "@/lib/db";
import { requireMerchantAuth, sessionOwnsMerchant } from "@/lib/merchant-auth";

/**
 * GET /api/payments
 *
 * Returns the authenticated merchant's payments (dashboard session cookie or
 * API key). The merchant is taken from the session, never from the query.
 * Query params:
 *   - wallet: optional; if present it must belong to the authenticated merchant
 */
export async function GET(request: NextRequest) {
    try {
        const session = await requireMerchantAuth(request);
        if (!session) {
            return NextResponse.json(
                { error: "Unauthorized", payments: [] },
                { status: 401 }
            );
        }

        const wallet = new URL(request.url).searchParams.get("wallet");
        if (wallet && !(await sessionOwnsMerchant(session, wallet))) {
            return NextResponse.json(
                { error: "Forbidden", payments: [] },
                { status: 403 }
            );
        }

        const payments = await getPaymentsByMerchant(session.merchantId);

        return NextResponse.json({
            payments,
            count: payments.length,
        });
    } catch (error) {
        logger.error("Error fetching payments:", error);
        return NextResponse.json(
            { error: "Failed to fetch payments", payments: [] },
            { status: 500 }
        );
    }
}
