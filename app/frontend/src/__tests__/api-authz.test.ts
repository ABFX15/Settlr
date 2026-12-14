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
