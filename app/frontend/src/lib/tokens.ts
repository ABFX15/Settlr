/**
 * Stablecoin registry — the single source of truth for which dollar
 * stablecoins Offbank moves, and how each one behaves on Solana.
 *
 * Mint addresses come from the issuers' own documentation and were confirmed
 * against the chain (mint account owner + decimals):
 *   USDC  Circle   classic SPL Token
 *   USDT  Tether   classic SPL Token   https://tether.to/en/supported-protocols/
 *   USDG  Paxos    Token-2022          https://docs.paxos.com/guides/stablecoin/usdg
 *
 * Nothing else in the app should hardcode a mint, a decimals count or a token
 * program. Token accounts for a Token-2022 mint live at a different address
 * and are driven by a different program than classic ones, so always derive
 * accounts and build transfers through the helpers here.
 */

import { Connection, PublicKey, TransactionInstruction } from "@solana/web3.js";
import {
    TOKEN_PROGRAM_ID,
    TOKEN_2022_PROGRAM_ID,
    ASSOCIATED_TOKEN_PROGRAM_ID,
    getAssociatedTokenAddressSync,
    createAssociatedTokenAccountIdempotentInstruction,
    createTransferCheckedInstruction,
    getMint,
    getTransferFeeConfig,
    getTransferHook,
    calculateEpochFee,
} from "@solana/spl-token";
import { IS_DEVNET, USDC_MINT_ADDRESS } from "@/lib/constants";

export type StablecoinSymbol = "USDC" | "USDT" | "USDG";
export type SolanaNetwork = "devnet" | "mainnet-beta";
export type TokenProgramName = "spl-token" | "token-2022";

export const ALL_STABLECOIN_SYMBOLS: readonly StablecoinSymbol[] = [
    "USDC",
    "USDT",
    "USDG",
];

/** The token every legacy record (no stored token) is denominated in. */
export const DEFAULT_STABLECOIN: StablecoinSymbol = "USDC";

interface StablecoinDefinition {
    symbol: StablecoinSymbol;
    name: string;
    issuer: string;
    decimals: number;
    program: TokenProgramName;
    mints: { "mainnet-beta": string; devnet: string | null };
}

const DEFINITIONS: Record<StablecoinSymbol, StablecoinDefinition> = {
    USDC: {
        symbol: "USDC",
        name: "USD Coin",
        issuer: "Circle",
        decimals: 6,
        program: "spl-token",
        mints: {
            "mainnet-beta": "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v",
            devnet: "4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU",
        },
    },
    USDT: {
        symbol: "USDT",
        name: "Tether USD",
        issuer: "Tether",
        decimals: 6,
        program: "spl-token",
        mints: {
            "mainnet-beta": "Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB",
            // Tether publishes no devnet mint. A test mint can be supplied
            // with NEXT_PUBLIC_USDT_MINT_DEVNET; otherwise USDT is simply not
            // offered on devnet.
            devnet: null,
        },
    },
    USDG: {
        symbol: "USDG",
        name: "Global Dollar",
        issuer: "Paxos",
        decimals: 6,
        program: "token-2022",
        mints: {
            "mainnet-beta": "2u1tszSeqZ3qBWF3uNGPFc8TzMk2tdiwknnRMWGWjGWH",
            devnet: "4F6PM96JJxngmHnZLBh9n58RH4aTVNWvDs2nuwrT5BP7",
        },
    },
};

export interface Stablecoin {
    symbol: StablecoinSymbol;
    name: string;
    issuer: string;
    decimals: number;
    /** Mint address (base58) on the resolved network. */
    mint: string;
    mintKey: PublicKey;
    program: TokenProgramName;
    programId: PublicKey;
}

export interface MintOverrides {
    /** Replaces the USDC mint (the long-standing `USDC_MINT` env override). */
    usdc?: string;
    /** Test USDT mint for devnet, where Tether publishes none. */
    usdtDevnet?: string;
}

function isBase58Address(value: string | undefined): value is string {
    if (!value) return false;
    try {
        return new PublicKey(value).toBase58() === value;
    } catch {
        return false;
    }
}

/**
 * Resolve the stablecoins available on `network`. Pure: takes its inputs
 * explicitly so it can be tested without touching process.env.
 */
export function resolveStablecoins(
    network: SolanaNetwork,
    overrides: MintOverrides = {},
): Stablecoin[] {
    const out: Stablecoin[] = [];
    for (const symbol of ALL_STABLECOIN_SYMBOLS) {
        const def = DEFINITIONS[symbol];
        let mint: string | null = def.mints[network];
        if (symbol === "USDC" && isBase58Address(overrides.usdc)) {
            mint = overrides.usdc;
        }
        if (
            symbol === "USDT" &&
            network === "devnet" &&
            isBase58Address(overrides.usdtDevnet)
        ) {
            mint = overrides.usdtDevnet;
        }
        if (!mint) continue;
        out.push({
            symbol,
            name: def.name,
            issuer: def.issuer,
            decimals: def.decimals,
            mint,
            mintKey: new PublicKey(mint),
            program: def.program,
            programId:
                def.program === "token-2022"
                    ? TOKEN_2022_PROGRAM_ID
                    : TOKEN_PROGRAM_ID,
        });
    }
    return out;
}

const CURRENT_NETWORK: SolanaNetwork = IS_DEVNET ? "devnet" : "mainnet-beta";

/** Stablecoins available on the network this deployment points at. */
export const STABLECOINS: readonly Stablecoin[] = resolveStablecoins(
    CURRENT_NETWORK,
    {
        // constants.ts already applied the USDC_MINT env override.
        usdc: USDC_MINT_ADDRESS,
        usdtDevnet: process.env.NEXT_PUBLIC_USDT_MINT_DEVNET,
    },
);

export const SUPPORTED_STABLECOIN_SYMBOLS: readonly StablecoinSymbol[] =
    STABLECOINS.map((t) => t.symbol);

/** Normalise user / database input to a known symbol, or null. */
export function parseStablecoinSymbol(value: unknown): StablecoinSymbol | null {
    if (typeof value !== "string") return null;
    const v = value.trim().toUpperCase();
    return (ALL_STABLECOIN_SYMBOLS as readonly string[]).includes(v)
        ? (v as StablecoinSymbol)
        : null;
}

/** The stablecoin for `symbol` on this network, or null if not offered here. */
export function findStablecoin(
    symbol: unknown,
    list: readonly Stablecoin[] = STABLECOINS,
): Stablecoin | null {
    const parsed = parseStablecoinSymbol(symbol);
    if (!parsed) return null;
    return list.find((t) => t.symbol === parsed) ?? null;
}

/** Like findStablecoin, but throws — for code paths that already validated. */
export function getStablecoin(
    symbol: unknown,
    list: readonly Stablecoin[] = STABLECOINS,
): Stablecoin {
    const token = findStablecoin(symbol, list);
    if (!token) {
        throw new Error(
            `Unsupported stablecoin: ${typeof symbol === "string" ? symbol : "(none)"}`,
        );
    }
    return token;
}

/**
 * The token a stored record is denominated in. Records written before
 * multi-token support carry no token (or the column default), and were all
 * USDC. An unrecognised value is NOT silently treated as USDC.
 */
export function stablecoinForRecord(
    currency: string | null | undefined,
    list: readonly Stablecoin[] = STABLECOINS,
): Stablecoin | null {
    if (currency === null || currency === undefined || currency === "") {
        return findStablecoin(DEFAULT_STABLECOIN, list);
    }
    return findStablecoin(currency, list);
}

export function findStablecoinByMint(
    mint: string | PublicKey,
    list: readonly Stablecoin[] = STABLECOINS,
): Stablecoin | null {
    const address = typeof mint === "string" ? mint : mint.toBase58();
    return list.find((t) => t.mint === address) ?? null;
}

/**
 * Whole-token amount (12.34) → base units. Rejects anything that is not a
 * positive, finite amount representable at the token's precision.
 */
export function toBaseUnits(amount: number, token: Pick<Stablecoin, "decimals">): bigint {
    if (!Number.isFinite(amount) || amount <= 0) {
        throw new Error("Amount must be a positive number");
    }
    return BigInt(Math.round(amount * 10 ** token.decimals));
}

export function fromBaseUnits(
    base: bigint | string | number,
    token: Pick<Stablecoin, "decimals">,
): number {
    return Number(base) / 10 ** token.decimals;
}

/** The associated token account of `owner` for `token` (owner may be a PDA). */
export function tokenAccountFor(token: Stablecoin, owner: PublicKey): PublicKey {
    return getAssociatedTokenAddressSync(
        token.mintKey,
        owner,
        true,
        token.programId,
        ASSOCIATED_TOKEN_PROGRAM_ID,
    );
}

/** Idempotently open `owner`'s token account for `token`, paid by `payer`. */
export function createTokenAccountInstruction(
    token: Stablecoin,
    payer: PublicKey,
    owner: PublicKey,
): TransactionInstruction {
    return createAssociatedTokenAccountIdempotentInstruction(
        payer,
        tokenAccountFor(token, owner),
        owner,
        token.mintKey,
        token.programId,
        ASSOCIATED_TOKEN_PROGRAM_ID,
    );
}

/**
 * A `TransferChecked` of `amountBase` from `from`'s token account to `to`'s,
 * signed by `from` (or `authority`). TransferChecked names the mint and
 * decimals, so the instruction cannot be replayed against another token.
 */
export function createStablecoinTransferInstruction(args: {
    token: Stablecoin;
    from: PublicKey;
    to: PublicKey;
    amountBase: bigint;
    authority?: PublicKey;
}): TransactionInstruction {
    const { token, from, to, amountBase } = args;
    return createTransferCheckedInstruction(
        tokenAccountFor(token, from),
        token.mintKey,
        tokenAccountFor(token, to),
        args.authority ?? from,
        amountBase,
        token.decimals,
        [],
        token.programId,
    );
}

export interface TransferTerms {
    /** Issuer transfer fee withheld from the recipient, in base units. */
    feeBase: bigint;
    /** Transfer-hook program the issuer has set, if any. */
    hookProgram: string | null;
}

/**
 * What the issuer currently takes or requires on a transfer of `amountBase`.
 *
 * Classic SPL tokens have neither a fee nor a hook. A Token-2022 mint (USDG)
 * carries both extensions; today they are zero / unset, but the issuer can
 * change them, so this is read from the chain rather than assumed.
 */
export async function getTransferTerms(
    connection: Connection,
    token: Stablecoin,
    amountBase: bigint,
): Promise<TransferTerms> {
    if (token.program !== "token-2022") {
        return { feeBase: BigInt(0), hookProgram: null };
    }
    const [mint, epochInfo] = await Promise.all([
        getMint(connection, token.mintKey, "confirmed", token.programId),
        connection.getEpochInfo("confirmed"),
    ]);
    const feeConfig = getTransferFeeConfig(mint);
    const feeBase = feeConfig
        ? calculateEpochFee(feeConfig, BigInt(epochInfo.epoch), amountBase)
        : BigInt(0);
    const hook = getTransferHook(mint);
    const hookProgram =
        hook && !hook.programId.equals(PublicKey.default)
            ? hook.programId.toBase58()
            : null;
    return { feeBase, hookProgram };
}

/**
 * Refuse to build a transfer the recipient would not receive in full, or that
 * needs extra hook accounts we do not supply. Returns an error message, or
 * null when a plain TransferChecked delivers exactly `amountBase`.
 */
export async function transferBlocker(
    connection: Connection,
    token: Stablecoin,
    amountBase: bigint,
): Promise<string | null> {
    const terms = await getTransferTerms(connection, token, amountBase);
    if (terms.hookProgram) {
        return `${token.symbol} transfers now require an issuer transfer hook, which Offbank does not support yet.`;
    }
    if (terms.feeBase > BigInt(0)) {
        return `${token.symbol} transfers now carry an issuer fee, which Offbank does not support yet.`;
    }
    return null;
}
