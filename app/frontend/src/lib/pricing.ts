/**
 * Per-customer pricing and accepted stablecoins.
 *
 * Offbank's fee is agreed with each customer according to their volume —
 * there is no flat platform rate. The rate lives in the customer's settings
 * blob under `pricing` and is written ONLY by an admin (the customer's own
 * settings endpoint strips and preserves it). Until a rate is set, the rate
 * is zero.
 *
 * Fees are not deducted on-chain from payments: the full amount reaches the
 * recipient, and the fee owed is recorded on each payment for billing.
 */

import { getMerchantSettings, upsertMerchantSettings } from "@/lib/db";
import {
    SUPPORTED_STABLECOIN_SYMBOLS,
    parseStablecoinSymbol,
    type StablecoinSymbol,
} from "@/lib/tokens";

/** Hard ceiling on a configurable rate (10%) — guards against typos. */
export const MAX_FEE_BPS = 1000;

export interface CustomerPricing {
    /** Fee in basis points (25 = 0.25%). */
    feeBps: number;
    /** ISO time the rate was last set, if ever. */
    updatedAt?: string;
    /** Admin wallet that set it. */
    updatedBy?: string;
}

/** A whole number of basis points in [0, MAX_FEE_BPS], or null. */
export function parseFeeBps(value: unknown): number | null {
    if (typeof value !== "number" || !Number.isInteger(value)) return null;
    if (value < 0 || value > MAX_FEE_BPS) return null;
    return value;
}

/** Fee owed on `amount` at `feeBps`, rounded to 6 decimal places. */
export function feeOwed(amount: number, feeBps: number): number {
    if (!Number.isFinite(amount) || amount <= 0 || feeBps <= 0) return 0;
    return Math.round(amount * feeBps * 100) / 1_000_000;
}

export function pricingFromSettings(
    settings: Record<string, unknown> | null,
): CustomerPricing {
    const raw = settings?.pricing as Partial<CustomerPricing> | undefined;
    const feeBps = parseFeeBps(raw?.feeBps);
    return {
        feeBps: feeBps ?? 0,
        updatedAt: typeof raw?.updatedAt === "string" ? raw.updatedAt : undefined,
        updatedBy: typeof raw?.updatedBy === "string" ? raw.updatedBy : undefined,
    };
}

export async function getCustomerPricing(wallet: string): Promise<CustomerPricing> {
    return pricingFromSettings(await getMerchantSettings(wallet));
}

/** Admin-only: set a customer's rate. Callers must have checked admin auth. */
export async function setCustomerFeeBps(
    wallet: string,
    feeBps: number,
    adminWallet: string | null,
): Promise<CustomerPricing> {
    const parsed = parseFeeBps(feeBps);
    if (parsed === null) {
        throw new Error(`feeBps must be a whole number from 0 to ${MAX_FEE_BPS}`);
    }
    const settings = (await getMerchantSettings(wallet)) ?? { wallet };
    const pricing: CustomerPricing = {
        feeBps: parsed,
        updatedAt: new Date().toISOString(),
        updatedBy: adminWallet ?? "admin",
    };
    await upsertMerchantSettings(wallet, { ...settings, pricing });
    return pricing;
}

/**
 * Normalise a customer's accepted-stablecoin list: known symbols, offered on
 * this network, de-duplicated. Returns null for input that is not a non-empty
 * list of supported symbols.
 */
export function normalizeAcceptedStablecoins(
    value: unknown,
    supported: readonly StablecoinSymbol[] = SUPPORTED_STABLECOIN_SYMBOLS,
): StablecoinSymbol[] | null {
    if (!Array.isArray(value) || value.length === 0) return null;
    const out: StablecoinSymbol[] = [];
    for (const v of value) {
        const sym = parseStablecoinSymbol(v);
        if (!sym || !supported.includes(sym)) return null;
        if (!out.includes(sym)) out.push(sym);
    }
    return out;
}

/** The stablecoins a customer accepts. Default: every supported one. */
export function acceptedFromSettings(
    settings: Record<string, unknown> | null,
    supported: readonly StablecoinSymbol[] = SUPPORTED_STABLECOIN_SYMBOLS,
): StablecoinSymbol[] {
    const stored = Array.isArray(settings?.acceptedStablecoins)
        ? (settings!.acceptedStablecoins as unknown[])
              .map(parseStablecoinSymbol)
              .filter((s): s is StablecoinSymbol => !!s && supported.includes(s))
        : [];
    return stored.length > 0 ? [...new Set(stored)] : [...supported];
}

export async function getAcceptedStablecoins(
    wallet: string,
): Promise<StablecoinSymbol[]> {
    return acceptedFromSettings(await getMerchantSettings(wallet));
}

/**
 * The platform fee attributable to a recorded payment, for reports.
 * Payments recorded with a per-customer rate carry `platformFeeOwed` in their
 * metadata. Older payments carry nothing and had 1% split off on-chain.
 */
export function recordedPlatformFee(payment: {
    amount: number;
    metadata?: Record<string, unknown> | null;
}): number {
    const raw = payment.metadata?.platformFeeOwed;
    if (raw === undefined || raw === null || raw === "") {
        return Math.round(payment.amount * 100 * 100) / 1_000_000;
    }
    const owed = Number(raw);
    return Number.isFinite(owed) && owed > 0 ? owed : 0;
}
