/**
 * GET /api/compliance/report?wallet=<pubkey>
 *
 * Returns the merchant's compliance dossier — the bank/OTC-ready proof that
 * their funds are clean: verified identity + license, KYB, AML screening,
 * on-chain volume, and off-ramp history. A merchant pulls their own to send to
 * a partner; admins can pull any.
 */

import { logger } from "@/lib/logger";
import { NextRequest, NextResponse } from "next/server";
import { assembleMerchantComplianceReport } from "@/lib/compliance-report";
import { requireMerchantSession, sessionOwnsMerchant } from "@/lib/merchant-auth";
import { requireAdmin } from "@/lib/admin-auth";

export async function GET(request: NextRequest) {
    try {
        const wallet = new URL(request.url).searchParams.get("wallet");
        if (!wallet || wallet.length < 32) {
            return NextResponse.json({ error: "Missing wallet" }, { status: 400 });
        }
        // A merchant may pull their own dossier; platform admins may pull any.
        if (!requireAdmin(request).ok) {
            const session = await requireMerchantSession(request);
            if (!session) {
                return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
            }
            if (!(await sessionOwnsMerchant(session, wallet))) {
                return NextResponse.json({ error: "Forbidden" }, { status: 403 });
            }
        }
        const report = await assembleMerchantComplianceReport(wallet);
        return NextResponse.json({ report });
    } catch (err) {
        logger.error("[compliance/report] error:", err);
        return NextResponse.json(
            { error: "Failed to generate report" },
            { status: 500 },
        );
    }
}
