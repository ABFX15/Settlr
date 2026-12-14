/**
 * Team seats, vault access and the fee-payer sponsorship gate.
 *
 * Runs against the real route handlers with in-memory storage.
 *
 * Run:
 *   npx tsx node_modules/mocha/bin/mocha.js 'src/__tests__/team-vault.test.ts'
 */

import { expect } from "chai";
import { NextRequest } from "next/server";
import nacl from "tweetnacl";
import bs58 from "bs58";
import { Keypair, PublicKey } from "@solana/web3.js";
import { createTransferCheckedInstruction, TOKEN_PROGRAM_ID } from "@solana/spl-token";

process.env.SESSION_SECRET =
    "test-only-session-secret-must-be-at-least-32-chars-long";
process.env.UPSTASH_REDIS_REST_URL = "";
process.env.UPSTASH_REDIS_REST_TOKEN = "";

import { GET as teamGET, POST as teamPOST, DELETE as teamDELETE } from "../app/api/team/route";
import { GET as acceptGET, POST as acceptPOST } from "../app/api/team/accept/route";
import { GET as membershipGET } from "../app/api/team/membership/route";
import { GET as vaultGET } from "../app/api/vault/route";
import { POST as vaultTxPOST } from "../app/api/vault/tx/route";
import { POST as vaultAuditPOST } from "../app/api/vault/audit/route";
import { issueSession } from "../lib/wallet-session";
import { decodeSinglePayment, permissionsFromMask } from "../lib/squads";
import { rolePermissionMask, permissionMaskLabel } from "../lib/team-roles";

const BASE = "http://localhost";
const newWallet = () => bs58.encode(nacl.sign.keyPair().publicKey);
const cookie = (wallet: string) => `offbank_session=${issueSession(wallet).token}`;

function req(
    path: string,
    init: { method?: string; cookie?: string; body?: unknown } = {},
): NextRequest {
    const headers: Record<string, string> = {};
    if (init.cookie) headers.cookie = init.cookie;
    if (init.body !== undefined) headers["content-type"] = "application/json";
    return new NextRequest(`${BASE}${path}`, {
        method: init.method || "GET",
        headers,
        body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
    });
}

const tokenFrom = (inviteUrl: string) => new URL(inviteUrl).searchParams.get("token")!;

describe("team seats", () => {
    const owner = newWallet();
    const otherOwner = newWallet();
    const invitee = newWallet();
    let inviteUrl = "";
    let memberId = "";

    it("refuses anonymous access", async () => {
        expect((await teamGET(req("/api/team"))).status).to.equal(401);
        expect(
            (await teamPOST(req("/api/team", { method: "POST", body: { email: "a@b.co", role: "admin" } })))
                .status,
        ).to.equal(401);
        expect((await teamDELETE(req("/api/team?id=x", { method: "DELETE" }))).status).to.equal(401);
    });

    it("rejects a client-supplied wallet that isn't the session's merchant", async () => {
        const res = await teamGET(req(`/api/team?wallet=${otherOwner}`, { cookie: cookie(owner) }));
        expect(res.status).to.equal(403);
    });

    it("creates an invite and never lists the token", async () => {
        const res = await teamPOST(
            req("/api/team", {
                method: "POST",
                cookie: cookie(owner),
                body: { email: "Ops@Example.com", role: "accountant" },
            }),
        );
        expect(res.status).to.equal(201);
        const body = await res.json();
        expect(body.member.email).to.equal("ops@example.com");
        expect(body.member).to.not.have.property("inviteToken");
        expect(body.inviteUrl).to.match(/\/team\/accept\?token=/);
        inviteUrl = body.inviteUrl;
        memberId = body.member.id;

        const list = await (await teamGET(req("/api/team", { cookie: cookie(owner) }))).json();
        expect(list.members).to.have.length(1);
        expect(JSON.stringify(list)).to.not.include(tokenFrom(inviteUrl));
        expect(JSON.stringify(list)).to.not.match(/token/i);
    });

    it("rejects duplicates and bad input", async () => {
        const dup = await teamPOST(
            req("/api/team", { method: "POST", cookie: cookie(owner), body: { email: "ops@example.com", role: "admin" } }),
        );
        expect(dup.status).to.equal(409);
        const badRole = await teamPOST(
            req("/api/team", { method: "POST", cookie: cookie(owner), body: { email: "x@example.com", role: "owner" } }),
        );
        expect(badRole.status).to.equal(400);
    });

    it("keeps one merchant's team invisible and unrevokable to another", async () => {
        const list = await (await teamGET(req("/api/team", { cookie: cookie(otherOwner) }))).json();
        expect(list.members).to.have.length(0);
        const res = await teamDELETE(
            req(`/api/team?id=${memberId}`, { method: "DELETE", cookie: cookie(otherOwner) }),
        );
        expect(res.status).to.equal(404);
    });

    it("describes a valid invite without exposing the full email", async () => {
        const token = tokenFrom(inviteUrl);
        const body = await (await acceptGET(req(`/api/team/accept?token=${token}`))).json();
        expect(body.valid).to.equal(true);
        expect(body.role).to.equal("accountant");
        expect(body.email).to.not.equal("ops@example.com");
        const bogus = await (await acceptGET(req(`/api/team/accept?token=${"x".repeat(43)}`))).json();
        expect(bogus.valid).to.equal(false);
    });

    it("binds the seat to the session wallet, once", async () => {
        const token = tokenFrom(inviteUrl);
        const anon = await acceptPOST(req("/api/team/accept", { method: "POST", body: { token } }));
        expect(anon.status).to.equal(401);

        expect((await (await membershipGET(req(`/api/team/membership?wallet=${invitee}`))).json()).member)
            .to.equal(false);

        const ok = await acceptPOST(
            req("/api/team/accept", { method: "POST", cookie: cookie(invitee), body: { token } }),
        );
        expect(ok.status).to.equal(200);

        const again = await acceptPOST(
            req("/api/team/accept", { method: "POST", cookie: cookie(newWallet()), body: { token } }),
        );
        expect(again.status).to.equal(410);

        const list = await (await teamGET(req("/api/team", { cookie: cookie(owner) }))).json();
        expect(list.members[0].status).to.equal("active");
        expect(list.members[0].signerWallet).to.equal(invitee);

        const membership = await (await membershipGET(req(`/api/team/membership?wallet=${invitee}`))).json();
        expect(membership).to.deep.equal({ member: true });
    });

    it("revokes a seat", async () => {
        const res = await teamDELETE(
            req(`/api/team?id=${memberId}`, { method: "DELETE", cookie: cookie(owner) }),
        );
        expect(res.status).to.equal(200);
        expect((await res.json()).member.status).to.equal("revoked");
        expect((await (await membershipGET(req(`/api/team/membership?wallet=${invitee}`))).json()).member)
            .to.equal(false);
    });
});

describe("vault routes", () => {
    it("refuse anonymous access", async () => {
        expect((await vaultGET(req("/api/vault"))).status).to.equal(401);
        expect(
            (await vaultTxPOST(req("/api/vault/tx", { method: "POST", body: { op: "approve", transactionIndex: 1 } })))
                .status,
        ).to.equal(401);
        expect(
            (await vaultAuditPOST(req("/api/vault/audit", { method: "POST", body: {} }))).status,
        ).to.equal(401);
    });

    it("give a signed-in wallet with no vault nothing to act on", async () => {
        const stranger = cookie(newWallet());
        const res = await vaultGET(req("/api/vault", { cookie: stranger }));
        expect(res.status).to.equal(404);
        expect((await res.json()).code).to.equal("no_vault");
        const tx = await vaultTxPOST(
            req("/api/vault/tx", {
                method: "POST",
                cookie: stranger,
                body: { op: "propose-payment", recipient: newWallet(), amount: 1 },
            }),
        );
        expect(tx.status).to.equal(404);
    });
});

describe("sponsorship gate (decodeSinglePayment)", () => {
    const vault = Keypair.generate().publicKey;
    const mint = Keypair.generate().publicKey;
    const source = Keypair.generate().publicKey;
    const dest = Keypair.generate().publicKey;
    const feePayer = Keypair.generate().publicKey;

    function message(extraKeys: PublicKey[] = [], instructions = 1) {
        const ix = createTransferCheckedInstruction(source, mint, dest, vault, BigInt(1_500_000), 6);
        const accountKeys = [vault, source, dest, mint, TOKEN_PROGRAM_ID, ...extraKeys];
        const compiled = {
            programIdIndex: 4,
            accountIndexes: Uint8Array.from([1, 3, 2, 0]),
            data: Uint8Array.from(ix.data),
        };
        return {
            accountKeys,
            instructions: Array.from({ length: instructions }, () => compiled),
            addressTableLookups: [] as unknown[],
        };
    }

    it("reads a single token transfer", () => {
        const p = decodeSinglePayment(message(), feePayer);
        expect(p).to.not.equal(null);
        expect(p!.amountRaw).to.equal("1500000");
        expect(p!.decimals).to.equal(6);
        expect(p!.destinationTokenAccount).to.equal(dest.toBase58());
        expect(p!.mint).to.equal(mint.toBase58());
    });

    it("refuses any message that mentions the fee payer", () => {
        expect(decodeSinglePayment(message([feePayer]), feePayer)).to.equal(null);
    });

    it("refuses more than one instruction", () => {
        expect(decodeSinglePayment(message([], 2), feePayer)).to.equal(null);
    });

    it("refuses other programs and other token instructions", () => {
        const m = message();
        m.accountKeys[4] = Keypair.generate().publicKey;
        expect(decodeSinglePayment(m, feePayer)).to.equal(null);
        const m2 = message();
        m2.instructions[0] = { ...m2.instructions[0], data: Uint8Array.from([3, 1, 0, 0, 0, 0, 0, 0, 0]) };
        expect(decodeSinglePayment(m2, feePayer)).to.equal(null);
    });

    it("refuses address lookup tables", () => {
        const m = message();
        m.addressTableLookups = [{}];
        expect(decodeSinglePayment(m, feePayer)).to.equal(null);
    });
});

describe("role → Squads permissions", () => {
    it("maps roles to the documented masks", () => {
        expect(rolePermissionMask("admin")).to.equal(7);
        expect(rolePermissionMask("accountant")).to.equal(1);
        expect(rolePermissionMask("viewer")).to.equal(null);
        expect(permissionsFromMask(7).mask).to.equal(7);
        expect(permissionsFromMask(1).mask).to.equal(1);
        expect(permissionMaskLabel(7)).to.equal("Full signer");
        expect(permissionMaskLabel(1)).to.equal("Propose");
    });
});

describe("sponsored payment proposal", () => {
    it("fits in one Solana transaction with the sponsor as fee and rent payer", async () => {
        const multisigSdk = await import("@sqds/multisig");
        const { buildVaultTransactionProposal, SQUADS_PROGRAM_ID } = await import("../lib/squads");
        const {
            createAssociatedTokenAccountIdempotentInstruction,
            getAssociatedTokenAddressSync,
        } = await import("@solana/spl-token");
        const BN = (await import("bn.js")).default;

        const member = Keypair.generate();
        const second = Keypair.generate();
        const sponsor = Keypair.generate();
        const recipient = Keypair.generate().publicKey;
        const mint = Keypair.generate().publicKey;
        const multisigPda = Keypair.generate().publicKey;
        const [vaultPda] = multisigSdk.getVaultPda({ multisigPda, index: 0, programId: SQUADS_PROGRAM_ID });

        const [data] = multisigSdk.accounts.Multisig.fromArgs({
            createKey: Keypair.generate().publicKey,
            configAuthority: PublicKey.default,
            threshold: 2,
            timeLock: 0,
            transactionIndex: new BN(4),
            staleTransactionIndex: new BN(0),
            rentCollector: null,
            bump: 255,
            members: [
                { key: member.publicKey, permissions: multisigSdk.types.Permissions.all() },
                { key: second.publicKey, permissions: multisigSdk.types.Permissions.all() },
            ],
        }).serialize();

        const connection = {
            getAccountInfo: async () => ({
                data,
                executable: false,
                lamports: 1,
                owner: SQUADS_PROGRAM_ID,
            }),
            getLatestBlockhash: async () => ({
                blockhash: Keypair.generate().publicKey.toBase58(),
                lastValidBlockHeight: 1,
            }),
        } as unknown as import("@solana/web3.js").Connection;

        const vaultAta = getAssociatedTokenAddressSync(mint, vaultPda, true);
        const recipientAta = getAssociatedTokenAddressSync(mint, recipient, true);
        const result = await buildVaultTransactionProposal({
            connection,
            multisigPda,
            creator: member.publicKey,
            sponsor: sponsor.publicKey,
            memo: `Offbank payment: ${"x".repeat(80)}`,
            preInstructions: [
                createAssociatedTokenAccountIdempotentInstruction(
                    sponsor.publicKey, recipientAta, recipient, mint,
                ),
            ],
            instructions: [
                createTransferCheckedInstruction(vaultAta, mint, recipientAta, vaultPda, BigInt(25_000_000), 6),
            ],
        });

        const tx = result.setupTransaction;
        expect(result.transactionIndex).to.equal(BigInt(5));
        expect(result.canExecuteImmediately).to.equal(false);
        expect(tx.feePayer!.equals(sponsor.publicKey)).to.equal(true);
        tx.partialSign(sponsor);
        tx.partialSign(member);
        const bytes = tx.serialize();
        expect(bytes.length).to.be.at.most(1232);
        // Exactly two signers: the sponsor and the proposing member.
        expect(tx.signatures.map((s) => s.publicKey.toBase58()).sort()).to.deep.equal(
            [sponsor.publicKey.toBase58(), member.publicKey.toBase58()].sort(),
        );
    });
});
