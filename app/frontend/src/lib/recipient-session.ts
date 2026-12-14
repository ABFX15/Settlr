/**
 * Recipient-session authentication for the payout recipient dashboard (/me).
 *
 * GET /api/recipients/auth?token=... consumes the one-time magic-link token
 * and sets an httpOnly, HMAC-signed `offbank_recipient_session` cookie that
 * binds the verified email. Recipient routes call
 * `requireRecipientSession(request)` — they never trust a client-supplied
 * email (header, query or body) for identity.
 */

import { NextRequest, NextResponse } from "next/server";
import crypto from "crypto";
import { getRecipientByEmail, type Recipient } from "@/lib/db";

const COOKIE = "offbank_recipient_session";
const SESSION_TTL_MS = 12 * 60 * 60 * 1000; // 12 hours

function getSecret(): string {
    const s = process.env.SESSION_SECRET;
    if (!s || s.length < 32) {
        if (process.env.NODE_ENV === "production") {
            throw new Error(
                "[recipient-session] FATAL: SESSION_SECRET must be set (>= 32 chars) in production",
            );
        }
        return "dev-only-session-secret-do-not-use-in-production-xxxxxxxxxxxxxx";
    }
    return s;
}

// The "recipient-session:" prefix domain-separates these MACs from merchant
// wallet sessions, which are signed with the same SESSION_SECRET.
function sign(payload: string): string {
    return crypto
        .createHmac("sha256", getSecret())
        .update(`recipient-session:${payload}`)
        .digest("hex");
}

function timingSafeEq(a: string, b: string): boolean {
    const aBuf = Buffer.from(a);
    const bBuf = Buffer.from(b);
    if (aBuf.length !== bBuf.length) return false;
    return crypto.timingSafeEqual(aBuf, bBuf);
}

export function issueRecipientSession(email: string): { token: string; expiresAt: number } {
    const expiresAt = Date.now() + SESSION_TTL_MS;
    const encoded = Buffer.from(email.toLowerCase().trim(), "utf8").toString("base64url");
    const payload = `${encoded}.${expiresAt}`;
    return { token: `${payload}.${sign(payload)}`, expiresAt };
}

export function setRecipientSessionCookie(res: NextResponse, email: string) {
    const { token, expiresAt } = issueRecipientSession(email);
    res.cookies.set(COOKIE, token, {
        httpOnly: true,
        secure: process.env.NODE_ENV === "production",
        sameSite: "lax",
        path: "/",
        expires: new Date(expiresAt),
    });
}

export function clearRecipientSessionCookie(res: NextResponse) {
    res.cookies.set(COOKIE, "", { path: "/", maxAge: 0 });
}

/** Verified email from the session cookie, or null if missing/expired/tampered. */
export function getRecipientSessionEmail(request: NextRequest): string | null {
    const token = request.cookies.get(COOKIE)?.value;
    if (!token) return null;
    const parts = token.split(".");
    if (parts.length !== 3) return null;
    const [encoded, expStr, sig] = parts;
    const exp = Number(expStr);
    if (!Number.isFinite(exp) || Date.now() > exp) return null;
    if (!timingSafeEq(sig, sign(`${encoded}.${expStr}`))) return null;
    const email = Buffer.from(encoded, "base64url").toString("utf8");
    return email || null;
}

/** The signed-in recipient, or null. Use on every recipient-only route. */
export async function requireRecipientSession(request: NextRequest): Promise<Recipient | null> {
    const email = getRecipientSessionEmail(request);
    if (!email) return null;
    return getRecipientByEmail(email);
}
