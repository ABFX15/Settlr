/**
 * Team management — invite, list and revoke seats for a merchant.
 *
 * Stored in Supabase `merchant_team_members` via the service role (see
 * lib/team.ts). Only the merchant's own signed-in owner can manage the team;
 * the merchant always comes from the session, never from the request.
 *
 * A seat is not a signer by itself. After the invitee accepts (binding their
 * signer address to the seat), an admin proposes adding that address to the
 * Squads vault with the permissions their role maps to (lib/team-roles.ts).
 * Squads remains the source of truth for who can move funds.
 */

import { NextRequest, NextResponse } from "next/server";
import { requireMerchantSession, sessionOwnsMerchant } from "@/lib/merchant-auth";
import { getSessionWallet } from "@/lib/wallet-session";
import { checkRateLimit } from "@/lib/rate-limit";
import { sendEmail } from "@/lib/email";
import { logger } from "@/lib/logger";
import { isTeamRole, ROLE_DESCRIPTION, ROLE_LABEL, type TeamRole } from "@/lib/team-roles";
import {
    createTeamInvite,
    listTeamMembers,
    revokeTeamMember,
    TeamStorageUnavailableError,
    type TeamMember,
} from "@/lib/team";

const APP_URL = process.env.NEXT_PUBLIC_APP_URL || "https://offbankpay.com";

function isValidEmail(s: string): boolean {
    return s.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s);
}

// What the dashboard may see. Never includes the invite token or its hash.
function publicMember(m: TeamMember) {
    return {
        id: m.id,
        email: m.email,
        role: m.role,
        status: m.status,
        signerWallet: m.signerWallet,
        invitedAt: m.invitedAt,
        activatedAt: m.activatedAt ?? undefined,
    };
}

// Team data belongs to the signed-in merchant. The merchant comes from the
// wallet session; a `wallet` supplied by the client must match it.
async function authorize(
    req: NextRequest,
    wallet: string | null | undefined,
): Promise<{ merchantId: string; merchantName: string; actor: string } | { response: NextResponse }> {
    const session = await requireMerchantSession(req);
    if (!session) {
        return { response: NextResponse.json({ error: "Unauthorized" }, { status: 401 }) };
    }
    if (wallet && !(await sessionOwnsMerchant(session, wallet))) {
        return { response: NextResponse.json({ error: "Forbidden" }, { status: 403 }) };
    }
    return {
        merchantId: session.merchantId,
        merchantName: session.merchantName,
        actor: getSessionWallet(req) ?? session.merchantWallet,
    };
}

function storageError(err: unknown): NextResponse {
    if (err instanceof TeamStorageUnavailableError) {
        return NextResponse.json(
            {
                error: "Team storage isn't set up yet. Apply the team migration in Supabase.",
                code: "team_storage_unavailable",
            },
            { status: 503 },
        );
    }
    logger.error("[team] request failed:", err);
    return NextResponse.json({ error: "Team request failed" }, { status: 500 });
}

async function sendInviteEmail(args: {
    to: string;
    merchantName: string;
    role: TeamRole;
    inviteUrl: string;
}): Promise<boolean> {
    const { to, merchantName, role, inviteUrl } = args;
    const safeName = merchantName.replace(/[<>&"]/g, "");
    const subject = `You've been invited to ${safeName} on Offbank`;
    const text =
        `${safeName} invited you to their Offbank team as ${ROLE_LABEL[role]} ` +
        `(${ROLE_DESCRIPTION[role].toLowerCase()}).\n\n` +
        `Accept the invite: ${inviteUrl}\n\nThis link expires in 7 days and can be used once.`;
    const html = `
    <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 480px; margin: 0 auto; padding: 40px 20px; color: #171717;">
        <h1 style="font-size: 22px; font-weight: 500; margin: 0 0 16px;">Join ${safeName} on Offbank</h1>
        <p style="color: #444; font-size: 15px; line-height: 1.6;">
            You've been invited as <strong>${ROLE_LABEL[role]}</strong>: ${ROLE_DESCRIPTION[role].toLowerCase()}.
            You'll sign in with your own email or passkey. No shared credentials.
        </p>
        <p style="margin: 28px 0;">
            <a href="${inviteUrl}" style="display: inline-block; background: #171717; color: #fff; font-size: 15px; text-decoration: none; padding: 12px 28px; border-radius: 999px;">Accept invite</a>
        </p>
        <p style="color: #999; font-size: 12px;">This link expires in 7 days and can be used once. If you weren't expecting it, you can ignore this email.</p>
    </div>`;
    return sendEmail({ to, subject, html, text });
}

export async function GET(req: NextRequest) {
    const auth = await authorize(req, req.nextUrl.searchParams.get("wallet"));
    if ("response" in auth) return auth.response;
    try {
        const members = await listTeamMembers(auth.merchantId);
        return NextResponse.json({ members: members.map(publicMember) });
    } catch (err) {
        return storageError(err);
    }
}

export async function POST(req: NextRequest) {
    let body: { wallet?: string; email?: string; role?: string };
    try {
        body = await req.json();
    } catch {
        return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
    }

    const auth = await authorize(req, typeof body.wallet === "string" ? body.wallet : null);
    if ("response" in auth) return auth.response;

    // Each invite sends an email; bound it per merchant.
    const limited = await checkRateLimit(`team-invite:${auth.merchantId}`);
    if (limited) return limited;

    const { email, role } = body;
    if (!email || typeof email !== "string" || !isValidEmail(email.trim())) {
        return NextResponse.json({ error: "Valid email required" }, { status: 400 });
    }
    if (!isTeamRole(role)) {
        return NextResponse.json(
            { error: "role must be admin | accountant | viewer" },
            { status: 400 },
        );
    }

    try {
        const { member, inviteToken } = await createTeamInvite({
            merchantId: auth.merchantId,
            email,
            role,
            invitedBy: auth.actor,
        });
        const inviteUrl = `${APP_URL}/team/accept?token=${encodeURIComponent(inviteToken)}`;
        const emailed = await sendInviteEmail({
            to: member.email,
            merchantName: auth.merchantName,
            role,
            inviteUrl,
        }).catch(() => false);

        // The link is returned once so the admin can pass it on directly if
        // the email doesn't arrive. It is never retrievable afterwards.
        return NextResponse.json(
            { member: publicMember(member), inviteUrl, emailed },
            { status: 201 },
        );
    } catch (err) {
        if (err instanceof Error && err.message === "already_invited") {
            return NextResponse.json({ error: "Already invited" }, { status: 409 });
        }
        return storageError(err);
    }
}

export async function DELETE(req: NextRequest) {
    const auth = await authorize(req, req.nextUrl.searchParams.get("wallet"));
    if ("response" in auth) return auth.response;
    const memberId = req.nextUrl.searchParams.get("id");
    if (!memberId) {
        return NextResponse.json({ error: "id required" }, { status: 400 });
    }
    try {
        const member = await revokeTeamMember(auth.merchantId, memberId);
        if (!member) return NextResponse.json({ error: "Not found" }, { status: 404 });
        return NextResponse.json({ member: publicMember(member) });
    } catch (err) {
        return storageError(err);
    }
}
