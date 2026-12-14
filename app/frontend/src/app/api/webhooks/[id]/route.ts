import { logger } from "@/lib/logger";
import { NextRequest, NextResponse } from "next/server";
import { supabase, isSupabaseConfigured } from "@/lib/supabase";
import { requireMerchantAuth } from "@/lib/merchant-auth";

/**
 * DELETE /api/webhooks/[id] - Delete one of the authenticated merchant's webhooks
 */
export async function DELETE(
    request: NextRequest,
    { params }: { params: Promise<{ id: string }> }
) {
    try {
        const session = await requireMerchantAuth(request);
        if (!session) {
            return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
        }

        const { id } = await params;

        if (isSupabaseConfigured()) {
            // Scoped to the caller's merchant: another merchant's webhook id
            // matches no row and is reported as not found.
            const { data, error } = await supabase
                .from("webhooks")
                .delete()
                .eq("id", id)
                .eq("merchant_id", session.merchantId)
                .select("id");

            if (error) {
                logger.error("Supabase error:", error);
                return NextResponse.json(
                    { error: "Failed to delete webhook" },
                    { status: 500 }
                );
            }
            if (!data || data.length === 0) {
                return NextResponse.json(
                    { error: "Webhook not found" },
                    { status: 404 }
                );
            }
        }

        return NextResponse.json({ success: true });
    } catch (error) {
        logger.error("Error deleting webhook:", error);
        return NextResponse.json(
            { error: "Failed to delete webhook" },
            { status: 500 }
        );
    }
}
