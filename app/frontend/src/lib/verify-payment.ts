/**
 * Server-side verification of an on-chain stablecoin payment.
 *
 * Used by every server route that records or trusts a client-supplied
 * transaction signature (checkout, invoices, deposits, SDK recording), so a
 * caller cannot forge a "completed" payment with an arbitrary signature.
 *
 * The check is made on token-balance deltas (pre/post), keyed by the
 * recipient's wallet AND the mint of the token the payment was priced in:
 *
 *   - A payment in one stablecoin can never satisfy an amount owed in
 *     another: USDT credited to the recipient moves no USDC balance.
 *   - It is robust to transfer vs transferChecked, account creation, CPI
 *     transfers and the classic / Token-2022 program split.
 *   - It measures what the recipient actually RECEIVED, so an issuer
 *     transfer fee (possible on Token-2022 mints) counts as underpayment
 *     instead of being silently absorbed.
 */

import { Connection, PublicKey } from "@solana/web3.js";
import { SOLANA_RPC_URL } from "@/lib/constants";
import { toBaseUnits, type Stablecoin } from "@/lib/tokens";

const PROGRAM_ID = new PublicKey("339A4zncMj8fbM2zvEopYXu6TZqRieJKebDiXCKwquA5");

/**
 * Before per-customer pricing, clients split every USDC payment 99% to the
 * recipient and 1% to the program's USDC treasury account. Browsers holding
 * an older bundle may still do that, so a USDC payment made that way is
 * still accepted. No current client produces this split.
 */
const LEGACY_FEE_BPS = BigInt(100);
const [LEGACY_USDC_TREASURY] = PublicKey.findProgramAddressSync(
    [Buffer.from("platform_treasury")],
    PROGRAM_ID,
);

export interface VerifyPaymentResult {
    ok: boolean;
    error?: string;
    /** Base units of the token the recipient's balance rose by. */
    merchantAmountBase?: bigint;
    /** Base units sent to the legacy USDC fee treasury, when that split was used. */
    platformFeeBase?: bigint;
}

interface TokenBalanceLike {
    accountIndex: number;
    mint: string;
    owner?: string;
    programId?: string;
    uiTokenAmount: { amount: string };
}

/** The slice of a parsed transaction the check reads. */
export interface ParsedPaymentTx {
    meta?: {
        err?: unknown;
        preTokenBalances?: TokenBalanceLike[] | null;
        postTokenBalances?: TokenBalanceLike[] | null;
    } | null;
    transaction?: {
        message?: {
            accountKeys?: Array<{ pubkey: { toBase58(): string } | string }>;
        };
    };
}

export interface CreditCheckArgs {
    /** Recipient's owner wallet (base58). */
    recipientWallet: string;
    /** The stablecoin the amount is denominated in. */
    token: Stablecoin;
    /** Base units the recipient must have received. */
    expectedBase: bigint;
}

function accountKeyAt(tx: ParsedPaymentTx, index: number): string | null {
    const key = tx.transaction?.message?.accountKeys?.[index];
    if (!key) return null;
    const pk = key.pubkey;
    return typeof pk === "string" ? pk : pk.toBase58();
}

/**
 * Pure check: did `tx` raise the recipient's balance of `token` by at least
 * `expectedBase`? Reads only balances of that exact mint.
 */
export function checkStablecoinCredit(
    tx: ParsedPaymentTx | null | undefined,
    args: CreditCheckArgs,
): VerifyPaymentResult {
    const { recipientWallet, token, expectedBase } = args;

    if (!tx) return { ok: false, error: "transaction not found on-chain" };
    if (tx.meta?.err) return { ok: false, error: "on-chain transaction failed" };
    if (expectedBase <= BigInt(0)) {
        return { ok: false, error: "amount must be positive" };
    }

    const pre = tx.meta?.preTokenBalances ?? [];
    const post = tx.meta?.postTokenBalances ?? [];
    const preByIndex = new Map(pre.map((b) => [b.accountIndex, b]));

    const deltaOf = (b: TokenBalanceLike): bigint => {
        const before = preByIndex.get(b.accountIndex);
        // A pre-balance for the same account index is always the same mint;
        // guard anyway so a mismatch can never inflate the delta.
        const beforeAmt =
            before && before.mint === b.mint
                ? BigInt(before.uiTokenAmount.amount)
                : BigInt(0);
        return BigInt(b.uiTokenAmount.amount) - beforeAmt;
    };

    const isToken = (b: TokenBalanceLike): boolean =>
        b.mint === token.mint &&
        (b.programId === undefined || b.programId === token.programId.toBase58());

    // Everything the recipient's wallet gained in this token (normally one
    // associated token account).
    let received = BigInt(0);
    let sawAccount = false;
    for (const b of post) {
        if (!isToken(b) || b.owner !== recipientWallet) continue;
        sawAccount = true;
        received += deltaOf(b);
    }

    if (!sawAccount) {
        return {
            ok: false,
            error: `transaction credits no ${token.symbol} to the recipient wallet`,
        };
    }

    if (received >= expectedBase) {
        return { ok: true, merchantAmountBase: received };
    }

    // Legacy USDC 99% / 1% split (see LEGACY_FEE_BPS).
    if (token.symbol === "USDC") {
        const fee = (expectedBase * LEGACY_FEE_BPS) / BigInt(10000);
        const treasury = LEGACY_USDC_TREASURY.toBase58();
        const treasuryBal = post.find(
            (b) => isToken(b) && accountKeyAt(tx, b.accountIndex) === treasury,
        );
        const treasuryDelta = treasuryBal ? deltaOf(treasuryBal) : BigInt(0);
        if (
            fee > BigInt(0) &&
            received >= expectedBase - fee &&
            treasuryDelta >= fee
        ) {
            return {
                ok: true,
                merchantAmountBase: received,
                platformFeeBase: treasuryDelta,
            };
        }
    }

    return {
        ok: false,
        error: `underpaid: recipient received ${received} of ${expectedBase} ${token.symbol} base units`,
    };
}

export interface VerifyStablecoinPaymentArgs {
    /** Transaction signature supplied by the paying client. */
    signature: string;
    /** Recipient's owner wallet address (base58). */
    recipientWallet: string;
    /** Amount owed, in whole tokens (12.34 = 12.34 of `token`). */
    amount: number;
    /** The stablecoin the amount is priced in — fixed server-side, never
     *  taken from the paying client. */
    token: Stablecoin;
}

/**
 * Fetch `signature` and verify it credited at least `amount` of `token` to
 * `recipientWallet`. Any lookup problem is "unverifiable", never "paid".
 */
export async function verifyStablecoinPayment(
    args: VerifyStablecoinPaymentArgs,
): Promise<VerifyPaymentResult> {
    const { signature, recipientWallet, amount, token } = args;

    if (!signature || typeof signature !== "string") {
        return { ok: false, error: "signature required" };
    }
    if (!recipientWallet || typeof recipientWallet !== "string") {
        return { ok: false, error: "recipient wallet required" };
    }
    if (!token) {
        return { ok: false, error: "unsupported stablecoin" };
    }

    let owner: string;
    try {
        owner = new PublicKey(recipientWallet).toBase58();
    } catch {
        return { ok: false, error: "invalid recipient wallet" };
    }

    let expectedBase: bigint;
    try {
        expectedBase = toBaseUnits(amount, token);
    } catch {
        return { ok: false, error: "amount must be a positive number" };
    }

    const connection = new Connection(SOLANA_RPC_URL, "confirmed");
    let parsedTx;
    try {
        parsedTx = await connection.getParsedTransaction(signature, {
            commitment: "confirmed",
            maxSupportedTransactionVersion: 0,
        });
    } catch {
        // Malformed signature or RPC error — unverifiable, never paid.
        return { ok: false, error: "could not look up transaction" };
    }

    return checkStablecoinCredit(parsedTx as ParsedPaymentTx | null, {
        recipientWallet: owner,
        token,
        expectedBase,
    });
}
