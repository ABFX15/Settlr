/**
 * GET /api/team/membership?wallet=… → { member: boolean }
 *
 * Lets the sign-in page send an invited team member to the approvals page
 * instead of merchant onboarding. Returns a single boolean and nothing else:
 * a signer address on a team is not secret (vault members are public
 * on-chain), but which merchant, email and role are, so they aren't returned.
 */

import { NextRequest, NextResponse } from "next/server";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";
import { isValidSolanaAddress } from "@/lib/wallet-session";
import { getActiveSeatsByWallet } from "@/lib/team";

export async function GET(req: NextRequest) {
    const limited = await checkRateLimit(`team-membership:${getClientIp(req)}`);
    if (limited) return limited;
    const wallet = req.nextUrl.searchParams.get("wallet");
    if (!isValidSolanaAddress(wallet)) return NextResponse.json({ member: false });
    try {
        const seats = await getActiveSeatsByWallet(wallet);
        return NextResponse.json({ member: seats.length > 0 });
    } catch {
        return NextResponse.json({ member: false });
    }
}
