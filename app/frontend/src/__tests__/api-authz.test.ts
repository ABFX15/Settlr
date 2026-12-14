/**
 * API authorization regression tests.
 *
 * Replays the requests from the December 2026 security report against the
 * real route handlers (in-memory storage) and asserts they are now refused:
 *   - recipient identity taken from a forgeable X-Recipient-Email header
 *   - anonymous GET /api/payments and /api/merchants/[id]/export
 *   - anonymous GET/POST/DELETE on /api/webhooks, secrets in listings
 *   - anonymous PUT /api/merchants/settings
 *
 * Run:
 *   npx tsx node_modules/mocha/bin/mocha.js 'src/__tests__/api-authz.test.ts'
 */

import { expect } from "chai";
import { NextRequest } from "next/server";
import nacl from "tweetnacl";
import bs58 from "bs58";

process.env.SESSION_SECRET =
    "test-only-session-secret-must-be-at-least-32-chars-long";
process.env.UPSTASH_REDIS_REST_URL = "";
process.env.UPSTASH_REDIS_REST_TOKEN = "";

import { GET as recipientAuthGET } from "../app/api/recipients/auth/route";
import { GET as meGET, PATCH as mePATCH } from "../app/api/recipients/me/route";
import { GET as balanceGET } from "../app/api/recipients/balance/route";
import { POST as withdrawPOST } from "../app/api/recipients/withdraw/route";
import { GET as paymentsGET } from "../app/api/payments/route";
import { GET as exportGET } from "../app/api/merchants/[id]/export/route";
import { GET as webhooksGET, POST as webhooksPOST } from "../app/api/webhooks/route";
import { DELETE as webhookDELETE } from "../app/api/webhooks/[id]/route";
import { POST as webhookTestPOST } from "../app/api/webhooks/[id]/test/route";
import { PUT as settingsPUT } from "../app/api/merchants/settings/route";
import {
    registerRecipient,
    createRecipientAuthToken,
    getRecipientByEmail,
} from "../lib/db";
import { issueSession } from "../lib/wallet-session";
import { issueRecipientSession } from "../lib/recipient-session";

const BASE = "http://localhost";
const newWallet = () => bs58.encode(nacl.sign.keyPair().publicKey);

function req(
    path: string,
    init: { method?: string; headers?: Record<string, string>; cookie?: string; body?: unknown } = {},
): NextRequest {
    const headers: Record<string, string> = { ...(init.headers || {}) };
    if (init.cookie) headers.cookie = init.cookie;
    if (init.body !== undefined) headers["content-type"] = "application/json";
    return new NextRequest(`${BASE}${path}`, {
        method: init.method || "GET",
        headers,
        body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
    });
}

const merchantCookie = (wallet: string) => `offbank_session=${issueSession(wallet).token}`;
const idParams = (id: string) => ({ params: Promise.resolve({ id }) });

function sessionCookieFrom(res: Response): string | null {
    for (const raw of (res.headers as any).getSetCookie() as string[]) {
        const pair = raw.split(";")[0];
        if (pair.startsWith("offbank_recipient_session=") && pair.length > 30) return pair;
    }
    return null;
}

describe("authz: recipient dashboard", () => {
    const email = `authz-${Date.now()}@test.com`;
    const originalWallet = newWallet();
    const attackerWallet = newWallet();

    before(async () => {
        await registerRecipient({ email, walletAddress: originalWallet });
    });

    it("ignores a forged x-recipient-email header on every recipient route", async () => {
        const forged = { "x-recipient-email": email };

        expect((await meGET(req("/api/recipients/me", { headers: forged }))).status).to.equal(401);
        expect((await balanceGET(req("/api/recipients/balance", { headers: forged }))).status).to.equal(401);
        expect(
            (await withdrawPOST(req("/api/recipients/withdraw", { method: "POST", headers: forged, body: {} }))).status,
        ).to.equal(401);

        const patch = await mePATCH(
            req("/api/recipients/me", { method: "PATCH", headers: forged, body: { walletAddress: attackerWallet } }),
        );
        expect(patch.status).to.equal(401);
        expect((await getRecipientByEmail(email))!.walletAddress).to.equal(originalWallet);
    });

    it("rejects tampered, expired and cross-type session cookies", async () => {
        const { token } = issueRecipientSession(email);
        const [payload, exp, sig] = token.split(".");
        const other = Buffer.from("someone-else@test.com").toString("base64url");

        const bad = [
            `${other}.${exp}.${sig}`, // swapped identity, original MAC
            `${payload}.${Number(exp) + 1000}.${sig}`, // extended expiry
            `${payload}.${exp}.${"0".repeat(sig.length)}`,
            issueSession(newWallet()).token, // a merchant session is not a recipient session
        ];
        for (const t of bad) {
            const res = await meGET(req("/api/recipients/me", { cookie: `offbank_recipient_session=${t}` }));
            expect(res.status, t).to.equal(401);
        }
    });

    it("magic link issues a session that authorizes only that recipient", async () => {
        const token = await createRecipientAuthToken(email);
        const authRes = await recipientAuthGET(req(`/api/recipients/auth?token=${token}`));
        expect(authRes.status).to.equal(200);
        const cookie = sessionCookieFrom(authRes);
        expect(cookie, "session cookie set").to.be.a("string");

        // Token is single-use.
        expect((await recipientAuthGET(req(`/api/recipients/auth?token=${token}`))).status).to.equal(401);

        const me = await meGET(req("/api/recipients/me", { cookie: cookie! }));
        expect(me.status).to.equal(200);
        expect((await me.json()).profile.email).to.equal(email);

        // A header naming another recipient does not change who is acted on.
        const victim = `authz-victim-${Date.now()}@test.com`;
        const victimWallet = newWallet();
        await registerRecipient({ email: victim, walletAddress: victimWallet });
        const next = newWallet();
        const patch = await mePATCH(
            req("/api/recipients/me", {
                method: "PATCH",
                cookie: cookie!,
                headers: { "x-recipient-email": victim },
                body: { walletAddress: next },
            }),
        );
        expect(patch.status).to.equal(200);
        expect((await getRecipientByEmail(victim))!.walletAddress).to.equal(victimWallet);
        expect((await getRecipientByEmail(email))!.walletAddress).to.equal(next);
    });

    it("rejects a wallet address that is not valid base58", async () => {
        const cookie = `offbank_recipient_session=${issueRecipientSession(email).token}`;
        const res = await mePATCH(
            req("/api/recipients/me", {
                method: "PATCH",
                cookie,
                body: { walletAddress: "0".repeat(40) },
            }),
        );
        expect(res.status).to.equal(400);
    });
});

describe("authz: merchant routes", () => {
    const merchantA = newWallet();
    const merchantB = newWallet();

    it("payments: anonymous is 401, another merchant's wallet is 403", async () => {
        expect((await paymentsGET(req("/api/payments"))).status).to.equal(401);
        expect((await paymentsGET(req(`/api/payments?wallet=${merchantA}`))).status).to.equal(401);

        const own = await paymentsGET(req(`/api/payments?wallet=${merchantA}`, { cookie: merchantCookie(merchantA) }));
        expect(own.status).to.equal(200);

        // Make sure merchant B exists, then try to read it as A.
        await paymentsGET(req("/api/payments", { cookie: merchantCookie(merchantB) }));
        const cross = await paymentsGET(req(`/api/payments?wallet=${merchantB}`, { cookie: merchantCookie(merchantA) }));
        expect(cross.status).to.equal(403);
    });

    it("payments: a forged x-merchant-wallet header is not a session", async () => {
        const res = await paymentsGET(req("/api/payments", { headers: { "x-merchant-wallet": merchantA } }));
        expect(res.status).to.equal(401);
    });

    it("export: anonymous is 401, another merchant is 403, own is 200", async () => {
        const path = (w: string) => `/api/merchants/${w}/export?format=json`;
        expect((await exportGET(req(path(merchantA)), idParams(merchantA))).status).to.equal(401);
        expect(
            (await exportGET(req(path(merchantB), { cookie: merchantCookie(merchantA) }), idParams(merchantB))).status,
        ).to.equal(403);
        expect(
            (await exportGET(req(path(merchantA), { cookie: merchantCookie(merchantA) }), idParams(merchantA))).status,
        ).to.equal(200);
    });

    it("webhooks: anonymous list/create/delete/test are 401", async () => {
        expect((await webhooksGET(req(`/api/webhooks?merchantId=${merchantA}`))).status).to.equal(401);
        expect(
            (
                await webhooksPOST(
                    req("/api/webhooks", {
                        method: "POST",
                        body: { merchantId: merchantA, url: "https://attacker.example/hook", events: ["payment.completed"] },
                    }),
                )
            ).status,
        ).to.equal(401);
        expect((await webhookDELETE(req("/api/webhooks/wh_x", { method: "DELETE" }), idParams("wh_x"))).status).to.equal(401);
        expect((await webhookTestPOST(req("/api/webhooks/wh_x/test", { method: "POST" }), idParams("wh_x"))).status).to.equal(401);
    });

    it("webhooks: secret is returned at creation only, and never across merchants", async () => {
        const create = await webhooksPOST(
            req("/api/webhooks", {
                method: "POST",
                cookie: merchantCookie(merchantA),
                body: { merchantId: merchantA, url: "https://merchant-a.example/hook", events: ["payment.completed"] },
            }),
        );
        expect(create.status).to.equal(200);
        const { webhook } = await create.json();
        expect(webhook.secret).to.match(/^whsec_[0-9a-f]{48}$/);

        const list = await webhooksGET(req("/api/webhooks", { cookie: merchantCookie(merchantA) }));
        const body = await list.json();
        expect(body.webhooks).to.have.length(1);
        expect(body.webhooks[0].secret).to.equal(undefined);
        expect(JSON.stringify(body)).to.not.include(webhook.secret);

        // B cannot list A's webhooks, nor create one on A's behalf.
        expect(
            (await webhooksGET(req(`/api/webhooks?merchantId=${merchantA}`, { cookie: merchantCookie(merchantB) }))).status,
        ).to.equal(403);
        expect(
            (
                await webhooksPOST(
                    req("/api/webhooks", {
                        method: "POST",
                        cookie: merchantCookie(merchantB),
                        body: { merchantId: merchantA, url: "https://attacker.example/hook", events: ["payment.completed"] },
                    }),
                )
            ).status,
        ).to.equal(403);
        const listB = await webhooksGET(req("/api/webhooks", { cookie: merchantCookie(merchantB) }));
        expect((await listB.json()).webhooks).to.have.length(0);
    });

    it("webhooks: rejects non-HTTPS URLs that merely mention localhost", async () => {
        const res = await webhooksPOST(
            req("/api/webhooks", {
                method: "POST",
                cookie: merchantCookie(merchantA),
                body: { url: "http://169.254.169.254/?localhost", events: ["payment.completed"] },
            }),
        );
        expect(res.status).to.equal(400);
    });

    it("settings: anonymous PUT is 401, another merchant's wallet is 403", async () => {
        const body = { wallet: merchantA, kycEnabled: false, kycLevel: "basic-kyc-level" };
        expect((await settingsPUT(req("/api/merchants/settings", { method: "PUT", body }))).status).to.equal(401);
        expect(
            (await settingsPUT(req("/api/merchants/settings", { method: "PUT", cookie: merchantCookie(merchantB), body })))
                .status,
        ).to.equal(403);
        expect(
            (await settingsPUT(req("/api/merchants/settings", { method: "PUT", cookie: merchantCookie(merchantA), body })))
                .status,
        ).to.equal(200);
    });
});

// ---------------------------------------------------------------------------
// Second pass: the remaining merchant-only routes found in the follow-up audit.
// ---------------------------------------------------------------------------

import { GET as teamGET, POST as teamPOST, DELETE as teamDELETE } from "../app/api/team/route";
import { GET as complianceGET } from "../app/api/compliance/report/route";
import { GET as pipelineExportGET } from "../app/api/pipeline/export/route";
import { GET as pipelineStatsGET } from "../app/api/pipeline/stats/route";
import { GET as pipelineStreamGET } from "../app/api/pipeline/stream/route";
import { GET as offrampGET } from "../app/api/auto-offramp/route";
import { GET as subsGET, POST as subsPOST } from "../app/api/subscriptions/route";
import { GET as subGET } from "../app/api/subscriptions/[id]/route";
import { POST as plansPOST } from "../app/api/subscriptions/plans/route";
import { PATCH as planPATCH, DELETE as planDELETE } from "../app/api/subscriptions/plans/[id]/route";
import { POST as kycTokenPOST } from "../app/api/kyc/token/route";
import { GET as privacyReceiptGET } from "../app/api/privacy/receipt/route";

describe("authz: remaining merchant-only routes", () => {
    const merchantA = newWallet();
    const merchantB = newWallet();

    before(async () => {
        // Make sure both merchants exist.
        await paymentsGET(req("/api/payments", { cookie: merchantCookie(merchantA) }));
        await paymentsGET(req("/api/payments", { cookie: merchantCookie(merchantB) }));
    });

    it("team: anonymous is 401, cross-merchant is 403, members stay per-merchant", async () => {
        expect((await teamGET(req(`/api/team?wallet=${merchantA}`))).status).to.equal(401);
        const invite = { wallet: merchantA, email: "cfo@example.com", role: "admin" };
        expect((await teamPOST(req("/api/team", { method: "POST", body: invite }))).status).to.equal(401);
        expect(
            (await teamPOST(req("/api/team", { method: "POST", cookie: merchantCookie(merchantB), body: invite }))).status,
        ).to.equal(403);

        const created = await teamPOST(req("/api/team", { method: "POST", cookie: merchantCookie(merchantA), body: invite }));
        expect(created.status).to.equal(201);
        const { member } = await created.json();

        const listB = await teamGET(req("/api/team", { cookie: merchantCookie(merchantB) }));
        expect((await listB.json()).members).to.have.length(0);
        expect(
            (await teamDELETE(req(`/api/team?id=${member.id}`, { method: "DELETE", cookie: merchantCookie(merchantB) }))).status,
        ).to.equal(404);
        expect((await teamDELETE(req(`/api/team?wallet=${merchantA}&id=${member.id}`, { method: "DELETE" }))).status).to.equal(401);
    });

    it("compliance report: anonymous is 401, another merchant's wallet is 403", async () => {
        expect((await complianceGET(req(`/api/compliance/report?wallet=${merchantA}`))).status).to.equal(401);
        expect(
            (await complianceGET(req(`/api/compliance/report?wallet=${merchantA}`, { cookie: merchantCookie(merchantB) }))).status,
        ).to.equal(403);
    });

    it("pipeline: export/stats/stream need the owning merchant; platform stats need an admin", async () => {
        for (const [handler, path] of [
            [pipelineExportGET, "/api/pipeline/export"],
            [pipelineStatsGET, "/api/pipeline/stats"],
            [pipelineStreamGET, "/api/pipeline/stream"],
        ] as const) {
            expect((await handler(req(`${path}?merchant=${merchantA}`))).status, path).to.equal(401);
            expect(
                (await handler(req(`${path}?merchant=${merchantA}`, { cookie: merchantCookie(merchantB) }))).status,
                path,
            ).to.equal(403);
        }
        expect((await pipelineStatsGET(req("/api/pipeline/stats?scope=platform"))).status).to.equal(401);
        expect(
            (await pipelineStatsGET(req("/api/pipeline/stats?scope=platform", { cookie: merchantCookie(merchantA) }))).status,
        ).to.equal(403);
        expect(
            (await pipelineStatsGET(req(`/api/pipeline/stats?merchant=${merchantA}`, { cookie: merchantCookie(merchantA) }))).status,
        ).to.equal(200);
    });

    it("auto-offramp log: anonymous is 401, another merchant's wallet is 403", async () => {
        expect((await offrampGET(req(`/api/auto-offramp?wallet=${merchantA}`))).status).to.equal(401);
        expect(
            (await offrampGET(req(`/api/auto-offramp?wallet=${merchantA}`, { cookie: merchantCookie(merchantB) }))).status,
        ).to.equal(403);
        expect(
            (await offrampGET(req(`/api/auto-offramp?wallet=${merchantA}`, { cookie: merchantCookie(merchantA) }))).status,
        ).to.equal(200);
    });

    it("subscriptions and plans: every read and write needs merchant auth", async () => {
        expect((await subsGET(req("/api/subscriptions"))).status).to.equal(401);
        expect(
            (await subsGET(req(`/api/subscriptions?merchantId=${merchantA}`, { cookie: merchantCookie(merchantB) }))).status,
        ).to.equal(403);
        for (const action of ["subscribe", "cancel", "pause", "resume", "charge"]) {
            const res = await subsPOST(req("/api/subscriptions", { method: "POST", body: { action, subscriptionId: "sub_x" } }));
            expect(res.status, action).to.equal(401);
        }
        expect((await subGET(req("/api/subscriptions/sub_x"), idParams("sub_x"))).status).to.equal(401);

        const plan = { merchantId: merchantA, name: "Pro", amount: 10 };
        expect((await plansPOST(req("/api/subscriptions/plans", { method: "POST", body: plan }))).status).to.equal(401);
        expect(
            (await plansPOST(req("/api/subscriptions/plans", { method: "POST", cookie: merchantCookie(merchantB), body: plan })))
                .status,
        ).to.equal(403);
        expect(
            (await planPATCH(req("/api/subscriptions/plans/p", { method: "PATCH", body: { amount: 0 } }), idParams("p"))).status,
        ).to.equal(401);
        expect((await planDELETE(req("/api/subscriptions/plans/p", { method: "DELETE" }), idParams("p"))).status).to.equal(401);
    });

    it("kyc token: a merchant's own applicant id needs that merchant's session", async () => {
        const post = (body: unknown, cookie?: string) =>
            kycTokenPOST(req("/api/kyc/token", { method: "POST", body, cookie }));
        expect((await post({ userId: merchantA, kyb: true })).status).to.equal(401);
        expect((await post({ customerId: merchantA })).status).to.equal(401);
        expect((await post({ userId: merchantA, kyb: true }, merchantCookie(merchantB))).status).to.equal(403);
        // The payer flow needs a session for the payer's own wallet. With one,
        // and without Sumsub configured, it reaches "not configured".
        const payer = newWallet();
        const payerBody = { customerId: payer, merchantId: merchantA };
        expect((await post(payerBody)).status).to.equal(401);
        expect((await post(payerBody, merchantCookie(newWallet()))).status).to.equal(403);
        expect((await post({ userId: `${payer}:${merchantA}` }, merchantCookie(newWallet()))).status).to.equal(403);
        expect((await post({ userId: `${payer}:${merchantA}`, kyb: true }, merchantCookie(payer))).status).to.equal(400);
        expect((await post(payerBody, merchantCookie(payer))).status).to.equal(503);
        expect((await post({ userId: merchantA, kyb: true }, merchantCookie(merchantA))).status).to.equal(503);
    });

    it("privacy receipts: rejects a wallet value that would rewrite the query filter", async () => {
        const injected = encodeURIComponent(`${merchantA},payment_id.neq.x`);
        expect((await privacyReceiptGET(req(`/api/privacy/receipt?wallet=${injected}`))).status).to.equal(400);
    });
});

// ---------------------------------------------------------------------------
// Merchant registration: you can only register a wallet you control.
// ---------------------------------------------------------------------------

import { POST as registerPOST } from "../app/api/merchants/register/route";
import { getMerchantByWallet } from "../lib/db";

describe("authz: merchant registration", () => {
    const post = (body: unknown, cookie?: string) =>
        registerPOST(req("/api/merchants/register", { method: "POST", body, cookie }));

    it("refuses anonymous registration", async () => {
        const wallet = newWallet();
        const res = await post({ name: "Squatter Ltd", walletAddress: wallet, signerWallet: wallet });
        expect(res.status).to.equal(401);
        expect(await getMerchantByWallet(wallet)).to.equal(null);
    });

    it("refuses registering someone else's wallet, as settlement address or as signer", async () => {
        const attacker = newWallet();
        const victim = newWallet();
        const cookie = merchantCookie(attacker);

        expect((await post({ name: "Squatter Ltd", walletAddress: victim }, cookie)).status).to.equal(403);
        expect(
            (await post({ name: "Squatter Ltd", walletAddress: victim, signerWallet: victim }, cookie)).status,
        ).to.equal(403);
        expect(
            (await post({ name: "Squatter Ltd", walletAddress: attacker, signerWallet: victim }, cookie)).status,
        ).to.equal(403);
        // Own signer, victim's address as the settlement wallet, no vault proof.
        expect(
            (await post({ name: "Squatter Ltd", walletAddress: victim, signerWallet: attacker }, cookie)).status,
        ).to.equal(400);
        // ...or with a multisig whose vault is a different address.
        expect(
            (
                await post(
                    { name: "Squatter Ltd", walletAddress: victim, signerWallet: attacker, multisigPda: newWallet() },
                    cookie,
                )
            ).status,
        ).to.equal(400);
        expect(await getMerchantByWallet(victim)).to.equal(null);
    });

    it("lets a signed-in wallet register itself, with itself as signer", async () => {
        const wallet = newWallet();
        const res = await post({ name: "Honest Co", walletAddress: wallet }, merchantCookie(wallet));
        expect(res.status).to.equal(200);
        const { merchant } = await res.json();
        expect(merchant.walletAddress).to.equal(wallet);
        expect(merchant.signerWallet).to.equal(wallet);
    });
});

// ---------------------------------------------------------------------------
// Payer KYC status and the auto off-ramp trigger.
// ---------------------------------------------------------------------------

import { GET as kycStatusGET } from "../app/api/kyc/status/route";
import { POST as offrampPOST } from "../app/api/auto-offramp/route";

describe("authz: payer KYC status and auto off-ramp trigger", () => {
    it("kyc status: only the payer, or the merchant for its own record, may read it", async () => {
        const payer = newWallet();
        const merchant = newWallet();
        const payerPath = `/api/kyc/status?customerId=${payer}&merchantId=${merchant}`;

        expect((await kycStatusGET(req(payerPath))).status).to.equal(401);
        expect((await kycStatusGET(req(payerPath, { cookie: merchantCookie(newWallet()) }))).status).to.equal(403);
        expect((await kycStatusGET(req(payerPath, { cookie: merchantCookie(payer) }))).status).to.equal(200);

        const bizPath = `/api/kyc/status?userId=${merchant}`;
        expect((await kycStatusGET(req(bizPath))).status).to.equal(401);
        expect((await kycStatusGET(req(bizPath, { cookie: merchantCookie(payer) }))).status).to.equal(403);
        expect((await kycStatusGET(req(bizPath, { cookie: merchantCookie(merchant) }))).status).to.equal(200);
    });

    it("auto off-ramp: a payment that cannot be verified on-chain is rejected", async () => {
        // An address that is not valid base58 fails verification before any
        // network call, so this runs offline.
        const res = await offrampPOST(
            req("/api/auto-offramp", {
                method: "POST",
                body: { merchantWallet: "0".repeat(44), amount: 5000, txSignature: "made-up-signature" },
            }),
        );
        expect(res.status).to.equal(400);
        expect((await res.json()).error).to.match(/verification failed/i);
    });
});
