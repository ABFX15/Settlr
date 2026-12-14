/**
 * Stablecoin registry and cross-token payment verification.
 *
 * Run:
 *   npx tsx node_modules/mocha/bin/mocha.js 'src/__tests__/tokens.test.ts'
 */

import { expect } from "chai";
import { Keypair, PublicKey } from "@solana/web3.js";
import {
    TOKEN_PROGRAM_ID,
    TOKEN_2022_PROGRAM_ID,
    getAssociatedTokenAddressSync,
} from "@solana/spl-token";

import {
    resolveStablecoins,
    findStablecoin,
    getStablecoin,
    stablecoinForRecord,
    findStablecoinByMint,
    parseStablecoinSymbol,
    toBaseUnits,
    fromBaseUnits,
    tokenAccountFor,
    createStablecoinTransferInstruction,
    createTokenAccountInstruction,
    type Stablecoin,
} from "../lib/tokens";
import {
    checkStablecoinCredit,
    type ParsedPaymentTx,
} from "../lib/verify-payment";

const MAINNET = resolveStablecoins("mainnet-beta");
const DEVNET = resolveStablecoins("devnet");
const bySymbol = (list: Stablecoin[], s: string) =>
    list.find((t) => t.symbol === s)!;

describe("stablecoin registry", () => {
    it("lists USDC, USDT and USDG on mainnet with the issuers' mints", () => {
        expect(MAINNET.map((t) => t.symbol)).to.deep.equal(["USDC", "USDT", "USDG"]);
        expect(bySymbol(MAINNET, "USDC").mint).to.equal(
            "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v",
        );
        expect(bySymbol(MAINNET, "USDT").mint).to.equal(
            "Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB",
        );
        expect(bySymbol(MAINNET, "USDG").mint).to.equal(
            "2u1tszSeqZ3qBWF3uNGPFc8TzMk2tdiwknnRMWGWjGWH",
        );
    });

    it("uses 6 decimals for all three", () => {
        for (const t of MAINNET) expect(t.decimals).to.equal(6);
    });

    it("puts USDG on Token-2022 and the others on classic SPL Token", () => {
        expect(bySymbol(MAINNET, "USDC").programId.equals(TOKEN_PROGRAM_ID)).to.equal(true);
        expect(bySymbol(MAINNET, "USDT").programId.equals(TOKEN_PROGRAM_ID)).to.equal(true);
        expect(bySymbol(MAINNET, "USDG").programId.equals(TOKEN_2022_PROGRAM_ID)).to.equal(true);
        expect(bySymbol(MAINNET, "USDG").program).to.equal("token-2022");
    });

    it("offers no USDT on devnet unless a test mint is supplied", () => {
        expect(DEVNET.map((t) => t.symbol)).to.deep.equal(["USDC", "USDG"]);
        expect(bySymbol(DEVNET, "USDG").mint).to.equal(
            "4F6PM96JJxngmHnZLBh9n58RH4aTVNWvDs2nuwrT5BP7",
        );
        const testMint = Keypair.generate().publicKey.toBase58();
        const withMock = resolveStablecoins("devnet", { usdtDevnet: testMint });
        expect(bySymbol(withMock, "USDT").mint).to.equal(testMint);
        // A devnet test mint never leaks onto mainnet, and junk is ignored.
        expect(
            bySymbol(resolveStablecoins("mainnet-beta", { usdtDevnet: testMint }), "USDT").mint,
        ).to.equal("Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB");
        expect(
            resolveStablecoins("devnet", { usdtDevnet: "not-a-mint" }).map((t) => t.symbol),
        ).to.deep.equal(["USDC", "USDG"]);
    });

    it("has no two tokens sharing a mint", () => {
        for (const list of [MAINNET, DEVNET]) {
            expect(new Set(list.map((t) => t.mint)).size).to.equal(list.length);
        }
    });

    it("parses symbols case-insensitively and rejects unknown ones", () => {
        expect(parseStablecoinSymbol(" usdg ")).to.equal("USDG");
        expect(parseStablecoinSymbol("PYUSD")).to.equal(null);
        expect(parseStablecoinSymbol(undefined)).to.equal(null);
        expect(findStablecoin("usdt", MAINNET)!.symbol).to.equal("USDT");
        expect(findStablecoin("USDT", DEVNET)).to.equal(null);
        expect(() => getStablecoin("DAI", MAINNET)).to.throw(/Unsupported stablecoin/);
    });

    it("treats a record with no token as USDC, but never an unknown one", () => {
        expect(stablecoinForRecord(undefined, MAINNET)!.symbol).to.equal("USDC");
        expect(stablecoinForRecord(null, MAINNET)!.symbol).to.equal("USDC");
        expect(stablecoinForRecord("USDG", MAINNET)!.symbol).to.equal("USDG");
        expect(stablecoinForRecord("EURC", MAINNET)).to.equal(null);
    });

    it("looks tokens up by mint", () => {
        expect(
            findStablecoinByMint("2u1tszSeqZ3qBWF3uNGPFc8TzMk2tdiwknnRMWGWjGWH", MAINNET)!.symbol,
        ).to.equal("USDG");
        expect(findStablecoinByMint(Keypair.generate().publicKey, MAINNET)).to.equal(null);
    });

    it("converts amounts to base units and back", () => {
        const usdc = bySymbol(MAINNET, "USDC");
        expect(toBaseUnits(12.34, usdc)).to.equal(BigInt(12_340_000));
        expect(toBaseUnits(0.000001, usdc)).to.equal(BigInt(1));
        expect(fromBaseUnits(BigInt(12_340_000), usdc)).to.equal(12.34);
        expect(() => toBaseUnits(0, usdc)).to.throw();
        expect(() => toBaseUnits(-1, usdc)).to.throw();
        expect(() => toBaseUnits(Number.NaN, usdc)).to.throw();
    });

    it("derives token accounts under each token's own program", () => {
        const owner = Keypair.generate().publicKey;
        const usdc = bySymbol(MAINNET, "USDC");
        const usdg = bySymbol(MAINNET, "USDG");
        expect(
            tokenAccountFor(usdc, owner).equals(
                getAssociatedTokenAddressSync(usdc.mintKey, owner, true, TOKEN_PROGRAM_ID),
            ),
        ).to.equal(true);
        expect(
            tokenAccountFor(usdg, owner).equals(
                getAssociatedTokenAddressSync(usdg.mintKey, owner, true, TOKEN_2022_PROGRAM_ID),
            ),
        ).to.equal(true);
        // The classic-program derivation is a different (wrong) address for USDG.
        expect(
            tokenAccountFor(usdg, owner).equals(
                getAssociatedTokenAddressSync(usdg.mintKey, owner, true, TOKEN_PROGRAM_ID),
            ),
        ).to.equal(false);
    });

    it("builds transfers and account creation against the right program", () => {
        const from = Keypair.generate().publicKey;
        const to = Keypair.generate().publicKey;
        for (const token of MAINNET) {
            const ix = createStablecoinTransferInstruction({
                token,
                from,
                to,
                amountBase: BigInt(5_000_000),
            });
            expect(ix.programId.equals(token.programId)).to.equal(true);
            // TransferChecked: [12, amount u64 LE, decimals u8]
            expect(ix.data[0]).to.equal(12);
            expect(ix.data.readBigUInt64LE(1)).to.equal(BigInt(5_000_000));
            expect(ix.data[9]).to.equal(token.decimals);
            expect(ix.keys[0].pubkey.equals(tokenAccountFor(token, from))).to.equal(true);
            expect(ix.keys[1].pubkey.equals(token.mintKey)).to.equal(true);
            expect(ix.keys[2].pubkey.equals(tokenAccountFor(token, to))).to.equal(true);

            const create = createTokenAccountInstruction(token, from, to);
            expect(create.keys[1].pubkey.equals(tokenAccountFor(token, to))).to.equal(true);
            expect(create.keys[5].pubkey.equals(token.programId)).to.equal(true);
        }
    });
});

// ── Cross-token verification ────────────────────────────────────────────────

const LEGACY_TREASURY = PublicKey.findProgramAddressSync(
    [Buffer.from("platform_treasury")],
    new PublicKey("339A4zncMj8fbM2zvEopYXu6TZqRieJKebDiXCKwquA5"),
)[0];

interface Credit {
    token: Stablecoin;
    owner: string;
    before: bigint;
    after: bigint;
    /** Override the account address (defaults to the owner's token account). */
    account?: PublicKey;
    /** Omit the pre-balance, as when the account is created in this tx. */
    created?: boolean;
}

/** Build the slice of a parsed transaction the verifier reads. */
function tx(credits: Credit[], err: unknown = null): ParsedPaymentTx {
    const accountKeys: { pubkey: PublicKey }[] = [];
    const pre: NonNullable<NonNullable<ParsedPaymentTx["meta"]>["preTokenBalances"]> = [];
    const post: typeof pre = [];
    credits.forEach((c, i) => {
        accountKeys.push({
            pubkey: c.account ?? tokenAccountFor(c.token, new PublicKey(c.owner)),
        });
        const base = {
            accountIndex: i,
            mint: c.token.mint,
            owner: c.owner,
            programId: c.token.programId.toBase58(),
        };
        if (!c.created) {
            pre.push({ ...base, uiTokenAmount: { amount: c.before.toString() } });
        }
        post.push({ ...base, uiTokenAmount: { amount: c.after.toString() } });
    });
    return {
        meta: { err, preTokenBalances: pre, postTokenBalances: post },
        transaction: { message: { accountKeys } },
    };
}

describe("payment verification is bound to the token", () => {
    const recipient = Keypair.generate().publicKey.toBase58();
    const payer = Keypair.generate().publicKey.toBase58();
    const usdc = bySymbol(MAINNET, "USDC");
    const usdt = bySymbol(MAINNET, "USDT");
    const usdg = bySymbol(MAINNET, "USDG");
    const HUNDRED = BigInt(100_000_000);

    const paid = (token: Stablecoin, amount: bigint = HUNDRED) =>
        tx([
            { token, owner: payer, before: amount * BigInt(2), after: amount * BigInt(2) - amount },
            { token, owner: recipient, before: BigInt(7), after: BigInt(7) + amount },
        ]);

    it("accepts a payment in the token the amount is priced in", () => {
        for (const token of MAINNET) {
            const r = checkStablecoinCredit(paid(token), {
                recipientWallet: recipient,
                token,
                expectedBase: HUNDRED,
            });
            expect(r.ok, token.symbol).to.equal(true);
            expect(r.merchantAmountBase).to.equal(HUNDRED);
        }
    });

    it("rejects a payment made in any other token", () => {
        for (const priced of MAINNET) {
            for (const sent of MAINNET) {
                if (priced.symbol === sent.symbol) continue;
                const r = checkStablecoinCredit(paid(sent), {
                    recipientWallet: recipient,
                    token: priced,
                    expectedBase: HUNDRED,
                });
                expect(r.ok, `${sent.symbol} for ${priced.symbol}`).to.equal(false);
                expect(r.error).to.match(new RegExp(`no ${priced.symbol}`));
            }
        }
    });

    it("rejects an overpayment in the wrong token alongside a short one in the right token", () => {
        const mixed = tx([
            { token: usdt, owner: recipient, before: BigInt(0), after: HUNDRED * BigInt(10) },
            { token: usdc, owner: recipient, before: BigInt(0), after: HUNDRED / BigInt(2) },
        ]);
        const r = checkStablecoinCredit(mixed, {
            recipientWallet: recipient,
            token: usdc,
            expectedBase: HUNDRED,
        });
        expect(r.ok).to.equal(false);
        expect(r.error).to.match(/underpaid/);
    });

    it("rejects a look-alike mint, or the right mint under the wrong program", () => {
        const fake: Stablecoin = {
            ...usdg,
            mint: Keypair.generate().publicKey.toBase58(),
        };
        fake.mintKey = new PublicKey(fake.mint);
        expect(
            checkStablecoinCredit(paid(fake), {
                recipientWallet: recipient,
                token: usdg,
                expectedBase: HUNDRED,
            }).ok,
        ).to.equal(false);

        const wrongProgram: Stablecoin = { ...usdg, programId: TOKEN_PROGRAM_ID };
        expect(
            checkStablecoinCredit(paid(wrongProgram), {
                recipientWallet: recipient,
                token: usdg,
                expectedBase: HUNDRED,
            }).ok,
        ).to.equal(false);
    });

    it("rejects underpayment, a credit to someone else, and a failed transaction", () => {
        expect(
            checkStablecoinCredit(paid(usdc, HUNDRED - BigInt(1)), {
                recipientWallet: recipient,
                token: usdc,
                expectedBase: HUNDRED,
            }).ok,
        ).to.equal(false);
        expect(
            checkStablecoinCredit(paid(usdc), {
                recipientWallet: Keypair.generate().publicKey.toBase58(),
                token: usdc,
                expectedBase: HUNDRED,
            }).ok,
        ).to.equal(false);
        const failed = paid(usdc);
        failed.meta!.err = { InstructionError: [0, "Custom"] };
        expect(
            checkStablecoinCredit(failed, {
                recipientWallet: recipient,
                token: usdc,
                expectedBase: HUNDRED,
            }).ok,
        ).to.equal(false);
        expect(
            checkStablecoinCredit(null, {
                recipientWallet: recipient,
                token: usdc,
                expectedBase: HUNDRED,
            }).ok,
        ).to.equal(false);
    });

    it("counts a newly created recipient account from zero", () => {
        const r = checkStablecoinCredit(
            tx([{ token: usdg, owner: recipient, before: BigInt(0), after: HUNDRED, created: true }]),
            { recipientWallet: recipient, token: usdg, expectedBase: HUNDRED },
        );
        expect(r.ok).to.equal(true);
    });

    it("treats an issuer transfer fee as underpayment (measures what arrived)", () => {
        // Payer sent 100 USDG, issuer fee withheld 0.10: recipient got 99.90.
        const withheld = tx([
            { token: usdg, owner: payer, before: HUNDRED, after: BigInt(0) },
            { token: usdg, owner: recipient, before: BigInt(0), after: HUNDRED - BigInt(100_000) },
        ]);
        expect(
            checkStablecoinCredit(withheld, {
                recipientWallet: recipient,
                token: usdg,
                expectedBase: HUNDRED,
            }).ok,
        ).to.equal(false);
    });

    it("still accepts the legacy 99% / 1% USDC split, and only for USDC", () => {
        const fee = HUNDRED / BigInt(100);
        const split = (token: Stablecoin) =>
            tx([
                { token, owner: recipient, before: BigInt(0), after: HUNDRED - fee },
                {
                    token,
                    owner: Keypair.generate().publicKey.toBase58(),
                    before: BigInt(0),
                    after: fee,
                    account: LEGACY_TREASURY,
                },
            ]);
        const ok = checkStablecoinCredit(split(usdc), {
            recipientWallet: recipient,
            token: usdc,
            expectedBase: HUNDRED,
        });
        expect(ok.ok).to.equal(true);
        expect(ok.platformFeeBase).to.equal(fee);

        // 99% with no treasury leg is simply underpaid.
        expect(
            checkStablecoinCredit(
                tx([{ token: usdc, owner: recipient, before: BigInt(0), after: HUNDRED - fee }]),
                { recipientWallet: recipient, token: usdc, expectedBase: HUNDRED },
            ).ok,
        ).to.equal(false);

        // The split is not honoured for other tokens.
        expect(
            checkStablecoinCredit(split(usdt), {
                recipientWallet: recipient,
                token: usdt,
                expectedBase: HUNDRED,
            }).ok,
        ).to.equal(false);
    });
});

// ── Vault payment decoding / sponsorship gate across token programs ─────────

import { createTransferCheckedInstruction } from "@solana/spl-token";
import { decodeSinglePayment } from "../lib/squads";
import { STABLECOINS } from "../lib/tokens";

describe("vault payment decoding across token programs", () => {
    const vault = Keypair.generate().publicKey;
    const source = Keypair.generate().publicKey;
    const dest = Keypair.generate().publicKey;
    const feePayer = Keypair.generate().publicKey;

    function message(mint: PublicKey, program: PublicKey) {
        const ix = createTransferCheckedInstruction(
            source, mint, dest, vault, BigInt(2_000_000), 6, [], program,
        );
        return {
            accountKeys: [vault, source, dest, mint, program],
            instructions: [
                {
                    programIdIndex: 4,
                    accountIndexes: Uint8Array.from([1, 3, 2, 0]),
                    data: Uint8Array.from(ix.data),
                },
            ],
            addressTableLookups: [] as unknown[],
        };
    }

    const usdc = STABLECOINS.find((t) => t.symbol === "USDC")!;
    const usdg = STABLECOINS.find((t) => t.symbol === "USDG")!;

    it("reads a USDG (Token-2022) payment and names the token", () => {
        const p = decodeSinglePayment(message(usdg.mintKey, TOKEN_2022_PROGRAM_ID), feePayer);
        expect(p).to.not.equal(null);
        expect(p!.symbol).to.equal("USDG");
        expect(p!.mint).to.equal(usdg.mint);
        expect(p!.amountRaw).to.equal("2000000");
    });

    it("names USDC on the classic program", () => {
        const p = decodeSinglePayment(message(usdc.mintKey, TOKEN_PROGRAM_ID), feePayer);
        expect(p!.symbol).to.equal("USDC");
    });

    it("refuses an unknown Token-2022 mint", () => {
        const unknown = Keypair.generate().publicKey;
        expect(decodeSinglePayment(message(unknown, TOKEN_2022_PROGRAM_ID), feePayer)).to.equal(null);
    });

    it("refuses a supported mint driven by the wrong token program", () => {
        expect(decodeSinglePayment(message(usdg.mintKey, TOKEN_PROGRAM_ID), feePayer)).to.equal(null);
        expect(decodeSinglePayment(message(usdc.mintKey, TOKEN_2022_PROGRAM_ID), feePayer)).to.equal(null);
    });
});
