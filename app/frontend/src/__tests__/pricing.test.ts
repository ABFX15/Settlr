/**
 * Per-customer pricing and accepted stablecoins.
 *
 * Run:
 *   npx tsx node_modules/mocha/bin/mocha.js 'src/__tests__/pricing.test.ts'
 */

import { expect } from "chai";
import { Keypair } from "@solana/web3.js";

process.env.SESSION_SECRET =
    "test-only-session-secret-must-be-at-least-32-chars-long";
process.env.UPSTASH_REDIS_REST_URL = "";
process.env.UPSTASH_REDIS_REST_TOKEN = "";

import {
    MAX_FEE_BPS,
    acceptedFromSettings,
    feeOwed,
    getCustomerPricing,
    normalizeAcceptedStablecoins,
    parseFeeBps,
    pricingFromSettings,
    setCustomerFeeBps,
} from "../lib/pricing";
import { getMerchantSettings, upsertMerchantSettings } from "../lib/db";

describe("per-customer pricing", () => {
    it("has no flat default rate", () => {
        expect(pricingFromSettings(null).feeBps).to.equal(0);
        expect(pricingFromSettings({}).feeBps).to.equal(0);
    });

    it("accepts whole basis points within bounds only", () => {
        expect(parseFeeBps(0)).to.equal(0);
        expect(parseFeeBps(35)).to.equal(35);
        expect(parseFeeBps(MAX_FEE_BPS)).to.equal(MAX_FEE_BPS);
        expect(parseFeeBps(MAX_FEE_BPS + 1)).to.equal(null);
        expect(parseFeeBps(-1)).to.equal(null);
        expect(parseFeeBps(12.5)).to.equal(null);
        expect(parseFeeBps("35")).to.equal(null);
    });

    it("computes the fee owed at the customer's rate", () => {
        expect(feeOwed(1000, 35)).to.equal(3.5);
        expect(feeOwed(250_000, 10)).to.equal(250);
        expect(feeOwed(0.01, 35)).to.equal(0.000035);
        expect(feeOwed(1000, 0)).to.equal(0);
        expect(feeOwed(-5, 35)).to.equal(0);
    });

    it("stores a rate per customer without disturbing other settings", async () => {
        const a = Keypair.generate().publicKey.toBase58();
        const b = Keypair.generate().publicKey.toBase58();
        await upsertMerchantSettings(a, { wallet: a, businessName: "Alpha" });
        await setCustomerFeeBps(a, 20, "admin-wallet");
        await setCustomerFeeBps(b, 45, null);

        expect((await getCustomerPricing(a)).feeBps).to.equal(20);
        expect((await getCustomerPricing(b)).feeBps).to.equal(45);
        expect((await getMerchantSettings(a))!.businessName).to.equal("Alpha");
        expect((await getCustomerPricing(a)).updatedBy).to.equal("admin-wallet");
    });

    it("rejects an out-of-range rate", async () => {
        const w = Keypair.generate().publicKey.toBase58();
        let threw = false;
        try {
            await setCustomerFeeBps(w, 5000, null);
        } catch {
            threw = true;
        }
        expect(threw).to.equal(true);
        expect((await getCustomerPricing(w)).feeBps).to.equal(0);
    });
});

describe("accepted stablecoins", () => {
    const supported = ["USDC", "USDT", "USDG"] as const;

    it("defaults to every supported stablecoin", () => {
        expect(acceptedFromSettings(null, supported)).to.deep.equal(["USDC", "USDT", "USDG"]);
        expect(acceptedFromSettings({ acceptedStablecoins: [] }, supported)).to.deep.equal([
            "USDC", "USDT", "USDG",
        ]);
    });

    it("honours a stored choice and drops anything unsupported on this network", () => {
        expect(
            acceptedFromSettings({ acceptedStablecoins: ["usdg", "USDT"] }, ["USDC", "USDG"]),
        ).to.deep.equal(["USDG"]);
    });

    it("validates input: non-empty, known, supported, de-duplicated", () => {
        expect(normalizeAcceptedStablecoins(["usdt", "USDT", "USDG"], supported)).to.deep.equal([
            "USDT", "USDG",
        ]);
        expect(normalizeAcceptedStablecoins([], supported)).to.equal(null);
        expect(normalizeAcceptedStablecoins(["PYUSD"], supported)).to.equal(null);
        expect(normalizeAcceptedStablecoins("USDC", supported)).to.equal(null);
        expect(normalizeAcceptedStablecoins(["USDT"], ["USDC", "USDG"])).to.equal(null);
    });
});
