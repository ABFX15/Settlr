/**
 * Accept a team invite.
 *
 * GET  ?token=…   → what the invite is for (shown before signing in).
 * POST { token }  → bind the caller's verified signer wallet to the seat.
 *
 * The wallet comes from the `offbank_session` cookie (a signed nonce), so a
 * seat can only be bound to an address the caller has proven they control.
 * The token is single-use and expires after 7 days.
 */

import { NextRequest, NextResponse } from "next/server";
import { getSessionWallet } from "@/lib/wallet-session";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";
import { getMerchant, getMerchantByWallet } from "@/lib/db";
import { logger } from "@/lib/logger";
import {
    acceptTeamInvite,
    getInviteByToken,
    TeamStorageUnavailableError,
} from "@/lib/team";

const TOKEN_RE = /^[A-Za-z0-9_-]{20,128}$/;

function maskEmail(email: string): string {
    const [user, domain] = email.split("@");
    if (!domain) return "•••";
    return `${user.slice(0, 2)}${"•".repeat(Math.max(1, user.length - 2))}@${domain}`;
}

function unavailable(err: unknown): NextResponse {
    if (err instanceof TeamStorageUnavailableError) {
        return NextResponse.json({ error: "Invites aren't available yet" }, { status: 503 });
    }
    logger.error("[team/accept] failed:", err);
    return NextResponse.json({ error: "Could not process invite" }, { status: 500 });
}

export async function GET(req: NextRequest) {
    const limited = await checkRateLimit(`team-accept:${getClientIp(req)}`);
    if (limited) return limited;
    const token = req.nextUrl.searchParams.get("token") ?? "";
    if (!TOKEN_RE.test(token)) return NextResponse.json({ valid: false });
    try {
        const invite = await getInviteByToken(token);
        if (!invite) return NextResponse.json({ valid: false });
        const merchant = await getMerchant(invite.merchantId);
        return NextResponse.json({
            valid: true,
            role: invite.role,
            email: maskEmail(invite.email),
            merchantName: merchant?.name ?? "an Offbank merchant",
        });
    } catch (err) {
        return unavailable(err);
    }
}

export async function POST(req: NextRequest) {
    const limited = await checkRateLimit(`team-accept:${getClientIp(req)}`);
    if (limited) return limited;

    const wallet = getSessionWallet(req);
    if (!wallet) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    let body: { token?: unknown };
    try {
        body = await req.json();
    } catch {
        return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
    }
    const token = typeof body.token === "string" ? body.token : "";
    if (!TOKEN_RE.test(token)) {
        return NextResponse.json({ error: "Invalid invite" }, { status: 400 });
    }

    try {
        const invite = await getInviteByToken(token);
        if (!invite) {
            return NextResponse.json(
                { error: "This invite has expired or was already used" },
                { status: 410 },
            );
        }
        // The owner's own signer already controls the vault; binding it to a
        // seat would only muddy who is who.
        const own = await getMerchantByWallet(wallet);
        if (own?.id === invite.merchantId) {
            return NextResponse.json(
                { error: "You're signed in as this merchant's owner. Sign in as the invited person instead." },
                { status: 409 },
            );
        }
        const member = await acceptTeamInvite(token, wallet);
        if (!member) {
            return NextResponse.json(
                { error: "This invite has expired or was already used" },
                { status: 410 },
            );
        }
        return NextResponse.json({ ok: true, role: member.role });
    } catch (err) {
        return unavailable(err);
    }
}
