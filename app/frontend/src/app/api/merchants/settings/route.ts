import { logger } from "@/lib/logger";
import { NextRequest, NextResponse } from "next/server";
import { supabase, isSupabaseConfigured } from "@/lib/supabase";
import { requireMerchantSession, sessionOwnsMerchant } from "@/lib/merchant-auth";

/**
 * GET /api/merchants/settings?wallet=xxx
 * Get merchant KYC configuration. Public on purpose: checkout reads it to
 * decide whether the payer must pass KYC. Returns only the two KYC flags.
 */
export async function GET(request: NextRequest) {
    const { searchParams } = new URL(request.url);
    const wallet = searchParams.get("wallet");

    if (!wallet) {
        return NextResponse.json(
            { error: "wallet parameter required" },
            { status: 400 }
        );
    }

    if (!isSupabaseConfigured()) {
        // Return defaults if no database
        return NextResponse.json({
            kycEnabled: false,
            kycLevel: "basic-kyc-level",
        });
    }

    try {
        const { data, error } = await supabase
            .from("merchants")
            .select("kyc_enabled, kyc_level")
            .eq("wallet_address", wallet)
            .single();

        if (error || !data) {
            return NextResponse.json({
                kycEnabled: false,
                kycLevel: "basic-kyc-level",
            });
        }

        return NextResponse.json({
            kycEnabled: data.kyc_enabled || false,
            kycLevel: data.kyc_level || "basic-kyc-level",
        });
    } catch (err) {
        logger.error("Error fetching merchant settings:", err);
        return NextResponse.json(
            { error: "Failed to fetch settings" },
            { status: 500 }
        );
    }
}

const KYC_LEVELS = new Set(["basic-kyc-level", "enhanced-kyc-level", "gaming-kyc-level"]);

/**
 * PUT /api/merchants/settings
 * Update the authenticated merchant's settings. The merchant comes from the
 * wallet session; a `wallet` in the body must match it.
 */
export async function PUT(request: NextRequest) {
    try {
        const session = await requireMerchantSession(request);
        if (!session) {
            return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
        }

        const body = await request.json();
        const { wallet, kycEnabled, kycLevel } = body;

        if (wallet && !(await sessionOwnsMerchant(session, wallet))) {
            return NextResponse.json({ error: "Forbidden" }, { status: 403 });
        }
        if (typeof kycEnabled !== "boolean") {
            return NextResponse.json(
                { error: "kycEnabled must be a boolean" },
                { status: 400 }
            );
        }
        if (kycLevel !== undefined && !KYC_LEVELS.has(kycLevel)) {
            return NextResponse.json({ error: "Invalid kycLevel" }, { status: 400 });
        }

        if (!isSupabaseConfigured()) {
            // Just return success if no database
            return NextResponse.json({ success: true });
        }

        const { error } = await supabase
            .from("merchants")
            .update({
                kyc_enabled: kycEnabled,
                ...(kycLevel !== undefined ? { kyc_level: kycLevel } : {}),
                updated_at: new Date().toISOString(),
            })
            .eq("id", session.merchantId);

        if (error) {
            throw error;
        }

        return NextResponse.json({ success: true });
    } catch (err) {
        logger.error("Error updating merchant settings:", err);
        return NextResponse.json(
            { error: "Failed to update settings" },
            { status: 500 }
        );
    }
}
