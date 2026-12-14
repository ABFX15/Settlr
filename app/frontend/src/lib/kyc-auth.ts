/**
 * Who may act on a KYC applicant id.
 *
 *  - "<payerWallet>:<merchant>"  — a checkout payer's record with a merchant.
 *    Only that payer, proven by a wallet session for <payerWallet>.
 *  - "<wallet>" (no suffix)      — a merchant's own business verification.
 *    Only that merchant's session.
 *
 * Returns an error response, or null when the caller is authorized.
 */

import { NextRequest, NextResponse } from "next/server";
import { getSessionWallet } from "@/lib/wallet-session";
import { requireMerchantSession, sessionOwnsMerchant } from "@/lib/merchant-auth";

export async function authorizeKycApplicant(
    request: NextRequest,
    externalUserId: string,
): Promise<NextResponse | null> {
    const unauthorized = () =>
        NextResponse.json(
            { error: "Sign in with your wallet to continue verification" },
            { status: 401 },
        );
    const forbidden = () => NextResponse.json({ error: "Forbidden" }, { status: 403 });

    if (externalUserId.includes(":")) {
        const sessionWallet = getSessionWallet(request);
        if (!sessionWallet) return unauthorized();
        return externalUserId.split(":")[0] === sessionWallet ? null : forbidden();
    }

    const session = await requireMerchantSession(request);
    if (!session) return unauthorized();
    return (await sessionOwnsMerchant(session, externalUserId)) ? null : forbidden();
}
