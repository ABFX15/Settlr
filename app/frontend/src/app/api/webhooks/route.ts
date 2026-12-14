import { logger } from "@/lib/logger";
import { NextRequest, NextResponse } from "next/server";
import crypto from "crypto";
import { supabase, isSupabaseConfigured } from "@/lib/supabase";
import { requireMerchantAuth, sessionOwnsMerchant } from "@/lib/merchant-auth";

// In-memory storage for webhooks (fallback)
const memoryWebhooks = new Map<string, WebhookConfig>();

interface WebhookConfig {
    id: string;
    merchantId: string;
    url: string;
    secret: string;
    events: string[];
    active: boolean;
    lastDeliveryAt?: string;
    lastDeliveryStatus?: "success" | "failed";
    createdAt: string;
}

function generateWebhookId(): string {
    return `wh_${crypto.randomBytes(16).toString("hex")}`;
}

function generateWebhookSecret(): string {
    return `whsec_${crypto.randomBytes(24).toString("hex")}`;
}

// The full signing secret is returned exactly once, by POST at creation.
// Listings only carry a hint so the merchant can tell secrets apart.
function secretHint(secret: string): string {
    return `whsec_••••••••${secret.slice(-4)}`;
}

// Webhook targets must be public HTTPS URLs. Plain-HTTP localhost is allowed
// outside production for local development only.
function isAllowedWebhookUrl(raw: string): boolean {
    let parsed: URL;
    try {
        parsed = new URL(raw);
    } catch {
        return false;
    }
    if (parsed.protocol === "https:") return true;
    return (
        process.env.NODE_ENV !== "production" &&
        parsed.protocol === "http:" &&
        (parsed.hostname === "localhost" || parsed.hostname === "127.0.0.1")
    );
}

/**
 * GET /api/webhooks - List the authenticated merchant's webhooks (no secrets)
 */
export async function GET(request: NextRequest) {
    try {
        const session = await requireMerchantAuth(request);
        if (!session) {
            return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
        }

        const rawMerchantId = request.nextUrl.searchParams.get("merchantId");
        if (rawMerchantId && !(await sessionOwnsMerchant(session, rawMerchantId))) {
            return NextResponse.json({ error: "Forbidden" }, { status: 403 });
        }

        const merchantId = session.merchantId;

        if (isSupabaseConfigured()) {
            const { data, error } = await supabase
                .from("webhooks")
                .select("id, merchant_id, url, secret, events, active, last_delivery_at, last_delivery_status, created_at")
                .eq("merchant_id", merchantId)
                .order("created_at", { ascending: false });

            if (error) {
                logger.error("Supabase error:", error);
                return NextResponse.json({ webhooks: [] });
            }

            const webhooks = data.map((w) => ({
                id: w.id,
                merchantId: w.merchant_id,
                url: w.url,
                secretHint: secretHint(w.secret),
                events: w.events,
                active: w.active,
                lastDeliveryAt: w.last_delivery_at,
                lastDeliveryStatus: w.last_delivery_status,
                createdAt: w.created_at,
            }));

            return NextResponse.json({ webhooks });
        } else {
            // Memory fallback
            const webhooks = Array.from(memoryWebhooks.values())
                .filter((w) => w.merchantId === merchantId)
                .map(({ secret, ...rest }) => ({ ...rest, secretHint: secretHint(secret) }));
            return NextResponse.json({ webhooks });
        }
    } catch (error) {
        logger.error("Error fetching webhooks:", error);
        return NextResponse.json(
            { error: "Failed to fetch webhooks" },
            { status: 500 }
        );
    }
}

/**
 * POST /api/webhooks - Create a new webhook for the authenticated merchant.
 * This response is the only time the signing secret is returned.
 */
export async function POST(request: NextRequest) {
    try {
        const session = await requireMerchantAuth(request);
        if (!session) {
            return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
        }

        const body = await request.json();
        const { merchantId: rawMerchantId, url, events } = body;

        if (
            typeof url !== "string" ||
            !Array.isArray(events) ||
            events.length === 0 ||
            !events.every((e) => typeof e === "string")
        ) {
            return NextResponse.json(
                { error: "url and events are required" },
                { status: 400 }
            );
        }

        if (rawMerchantId && !(await sessionOwnsMerchant(session, String(rawMerchantId)))) {
            return NextResponse.json({ error: "Forbidden" }, { status: 403 });
        }

        const merchantId = session.merchantId;

        if (!isAllowedWebhookUrl(url)) {
            return NextResponse.json(
                { error: "Webhook URL must be a valid HTTPS URL" },
                { status: 400 }
            );
        }

        const webhook: WebhookConfig = {
            id: generateWebhookId(),
            merchantId,
            url,
            secret: generateWebhookSecret(),
            events,
            active: true,
            createdAt: new Date().toISOString(),
        };

        if (isSupabaseConfigured()) {
            const { data, error } = await supabase
                .from("webhooks")
                .insert({
                    id: webhook.id,
                    merchant_id: merchantId,
                    url,
                    secret: webhook.secret,
                    events,
                    active: true,
                })
                .select()
                .single();

            if (error) {
                logger.error("Supabase error:", error);
                return NextResponse.json(
                    { error: "Failed to create webhook" },
                    { status: 500 }
                );
            }

            return NextResponse.json({
                webhook: {
                    id: data.id,
                    merchantId: data.merchant_id,
                    url: data.url,
                    secret: data.secret,
                    events: data.events,
                    active: data.active,
                    createdAt: data.created_at,
                },
            });
        } else {
            memoryWebhooks.set(webhook.id, webhook);
            return NextResponse.json({ webhook });
        }
    } catch (error) {
        logger.error("Error creating webhook:", error);
        return NextResponse.json(
            { error: "Failed to create webhook" },
            { status: 500 }
        );
    }
}
