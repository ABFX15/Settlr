/**
 * POST /api/vault/tx — build a Squads transaction for the caller to sign.
 *
 * Email / passkey signers hold no SOL, so the platform fee payer sponsors
 * rent and network fees, exactly as it does for vault creation. The server
 * constructs every instruction itself and co-signs only that: the fee payer
 * never signs anything a client supplied.
 *
 * Ops (body.op):
 *   propose-payment        { recipient, amount, currency?, memo? }
 *                          a stablecoin (USDC by default) out of the vault
 *   propose-add-member     { member, role, newThreshold }
 *   propose-remove-member  { member, newThreshold }
 *   propose-threshold      { newThreshold }
 *   approve | reject | execute   { transactionIndex }
 *
 * The caller must be an on-chain member of the vault with the permission the
 * op needs. The Squads program enforces that anyway; checking first means the
 * fee payer isn't spent on transactions that are certain to fail.
 *
 * Execute is only sponsored for proposals we can fully read (one stablecoin
 * token transfer, or member / threshold changes). The fee payer's signature
 * on an execute transaction is visible to whatever the vault runs, so an
 * arbitrary stored transaction could otherwise spend the fee payer's funds.
 * Anything else can still be executed, but the executor pays the fee.
 */

import { NextRequest, NextResponse } from "next/server";
import { Connection, PublicKey, Transaction } from "@solana/web3.js";
import { logger } from "@/lib/logger";
import { SOLANA_RPC_URL } from "@/lib/constants";
import {
    DEFAULT_STABLECOIN,
    SUPPORTED_STABLECOIN_SYMBOLS,
    createStablecoinTransferInstruction,
    createTokenAccountInstruction,
    findStablecoin,
    toBaseUnits,
    transferBlocker,
} from "@/lib/tokens";
import { checkRateLimit } from "@/lib/rate-limit";
import { isValidSolanaAddress } from "@/lib/wallet-session";
import {
    buildAddMemberTransactions,
    buildApproveProposalTransaction,
    buildChangeThresholdTransactions,
    buildExecuteProposalTransaction,
    buildRejectProposalTransaction,
    buildRemoveMemberTransaction,
    buildVaultTransactionExecute,
    buildVaultTransactionProposal,
    getVaultInfo,
    hasPermission,
    listProposalDetails,
    PERMISSION,
    type VaultInfo,
} from "@/lib/squads";
import { getSponsorKeypair, resolveVaultAccess } from "@/lib/vault-access";
import { isTeamRole, rolePermissionMask } from "@/lib/team-roles";

const MAX_PAYMENT = 10_000_000;

function bad(error: string, status = 400) {
    return NextResponse.json({ error }, { status });
}

function countWith(info: VaultInfo, perm: number, exclude?: string): number {
    return info.members.filter(
        (m) => m.key.toBase58() !== exclude && hasPermission(m.permissions, perm),
    ).length;
}

export async function POST(request: NextRequest) {
    const access = await resolveVaultAccess(request);
    if ("response" in access) return access.response;

    const limited = await checkRateLimit(`vault-tx:${access.wallet}`);
    if (limited) return limited;

    let body: Record<string, unknown>;
    try {
        body = await request.json();
    } catch {
        return bad("Invalid JSON");
    }
    const op = typeof body.op === "string" ? body.op : "";

    try {
        const connection = new Connection(SOLANA_RPC_URL, "confirmed");
        const multisigPda = new PublicKey(access.multisigPda);
        const member = new PublicKey(access.wallet);
        const sponsorKp = getSponsorKeypair();
        const sponsor = sponsorKp?.publicKey;

        const info = await getVaultInfo(connection, multisigPda);
        if (!info) return bad("Vault not found on-chain", 404);

        const me = info.members.find((m) => m.key.equals(member));
        if (!me) {
            return bad("Your signer is not a member of this vault yet", 403);
        }
        const need = (perm: number, what: string) =>
            hasPermission(me.permissions, perm)
                ? null
                : bad(`Your role does not allow you to ${what}`, 403);

        let transactions: { label: string; transaction: Transaction }[] = [];
        let transactionIndex: bigint;
        let canExecuteImmediately = false;
        let sponsored = !!sponsor;

        switch (op) {
            case "propose-payment": {
                const denied = need(PERMISSION.Initiate, "propose payments");
                if (denied) return denied;
                const recipient = body.recipient;
                const amount = Number(body.amount);
                if (!isValidSolanaAddress(recipient)) return bad("Enter a valid Solana address");
                const token = findStablecoin(body.currency ?? DEFAULT_STABLECOIN);
                if (!token) {
                    return bad(
                        `Choose a supported stablecoin (${SUPPORTED_STABLECOIN_SYMBOLS.join(", ")})`,
                    );
                }
                if (!Number.isFinite(amount) || amount <= 0 || amount > MAX_PAYMENT) {
                    return bad(`Enter a valid ${token.symbol} amount`);
                }
                const amountRaw = toBaseUnits(amount, token);
                if (amountRaw <= BigInt(0)) return bad("Amount is too small");
                // The recipient must get exactly what was approved: refuse if
                // the issuer has switched on a transfer fee or hook.
                const blocker = await transferBlocker(connection, token, amountRaw);
                if (blocker) return bad(blocker);
                const recipientKey = new PublicKey(recipient);
                if (recipientKey.equals(info.vaultPda)) {
                    return bad("The recipient is this vault");
                }
                const memo =
                    typeof body.memo === "string" && body.memo.trim()
                        ? body.memo.trim().slice(0, 80)
                        : undefined;

                const result = await buildVaultTransactionProposal({
                    connection,
                    multisigPda,
                    creator: member,
                    sponsor,
                    memo: memo ? `Offbank payment: ${memo}` : "Offbank payment",
                    // The vault holds no SOL, so the recipient's token account
                    // is opened up-front by whoever pays for the proposal.
                    preInstructions: [
                        createTokenAccountInstruction(token, sponsor ?? member, recipientKey),
                    ],
                    instructions: [
                        createStablecoinTransferInstruction({
                            token,
                            from: info.vaultPda,
                            to: recipientKey,
                            amountBase: amountRaw,
                        }),
                    ],
                });
                transactionIndex = result.transactionIndex;
                canExecuteImmediately = result.canExecuteImmediately;
                transactions = [
                    { label: "Propose payment", transaction: result.setupTransaction },
                ];
                break;
            }

            case "propose-add-member": {
                const denied = need(PERMISSION.Initiate, "change signers");
                if (denied) return denied;
                const newMember = body.member;
                const newThreshold = Number(body.newThreshold);
                if (!isValidSolanaAddress(newMember)) return bad("Enter a valid signer address");
                if (!isTeamRole(body.role)) return bad("role must be admin or accountant");
                const mask = rolePermissionMask(body.role);
                if (mask === null) {
                    return bad("Viewers are not added to the vault; they have no signing rights");
                }
                const votersAfter =
                    countWith(info, PERMISSION.Vote) + (hasPermission(mask, PERMISSION.Vote) ? 1 : 0);
                if (!Number.isInteger(newThreshold) || newThreshold < 1 || newThreshold > votersAfter) {
                    return bad(
                        `Threshold must be between 1 and ${votersAfter} (the number of signers who can approve)`,
                    );
                }
                const result = await buildAddMemberTransactions(
                    connection,
                    multisigPda,
                    member,
                    new PublicKey(newMember),
                    newThreshold,
                    { sponsor, permissionsMask: mask },
                );
                transactionIndex = result.transactionIndex;
                canExecuteImmediately = result.canExecuteImmediately;
                transactions = result.transactions;
                break;
            }

            case "propose-remove-member": {
                const denied = need(PERMISSION.Initiate, "change signers");
                if (denied) return denied;
                const target = body.member;
                const newThreshold = Number(body.newThreshold);
                if (!isValidSolanaAddress(target)) return bad("Enter a valid signer address");
                const votersAfter = countWith(info, PERMISSION.Vote, target);
                if (
                    countWith(info, PERMISSION.Initiate, target) < 1 ||
                    countWith(info, PERMISSION.Execute, target) < 1 ||
                    votersAfter < 1
                ) {
                    return bad("Removing this signer would leave the vault without a full set of permissions");
                }
                if (!Number.isInteger(newThreshold) || newThreshold < 1 || newThreshold > votersAfter) {
                    return bad(`Threshold must be between 1 and ${votersAfter}`);
                }
                const result = await buildRemoveMemberTransaction(
                    connection,
                    multisigPda,
                    member,
                    new PublicKey(target),
                    newThreshold,
                    { sponsor },
                );
                transactionIndex = result.transactionIndex;
                canExecuteImmediately = result.canExecuteImmediately;
                transactions = result.transactions;
                break;
            }

            case "propose-threshold": {
                const denied = need(PERMISSION.Initiate, "change the approval threshold");
                if (denied) return denied;
                const newThreshold = Number(body.newThreshold);
                const voters = countWith(info, PERMISSION.Vote);
                if (!Number.isInteger(newThreshold) || newThreshold < 1 || newThreshold > voters) {
                    return bad(`Threshold must be between 1 and ${voters}`);
                }
                if (newThreshold === info.threshold) return bad("That is already the threshold");
                const result = await buildChangeThresholdTransactions(
                    connection,
                    multisigPda,
                    member,
                    newThreshold,
                    { sponsor },
                );
                transactionIndex = result.transactionIndex;
                canExecuteImmediately = result.canExecuteImmediately;
                transactions = result.transactions;
                break;
            }

            case "approve":
            case "reject":
            case "execute": {
                const index = Number(body.transactionIndex);
                if (!Number.isInteger(index) || index < 1) return bad("transactionIndex required");
                transactionIndex = BigInt(index);
                const denied =
                    op === "execute"
                        ? need(PERMISSION.Execute, "execute proposals")
                        : need(PERMISSION.Vote, "approve or reject proposals");
                if (denied) return denied;

                const details = (
                    await listProposalDetails(connection, multisigPda, {
                        lookback: 100,
                        sponsorKey: sponsor,
                    })
                ).find((p) => p.transactionIndex === index);
                if (!details) return bad("Proposal not found", 404);
                if (details.stale) {
                    return bad("This proposal was superseded by a later signer change");
                }

                if (op === "approve" || op === "reject") {
                    if (details.status !== "active") return bad(`Proposal is ${details.status}`);
                    const voted =
                        op === "approve"
                            ? details.approvers.includes(access.wallet)
                            : details.rejectors.includes(access.wallet);
                    if (voted) return bad(`You have already ${op === "approve" ? "approved" : "rejected"} this`);
                    const tx =
                        op === "approve"
                            ? await buildApproveProposalTransaction(
                                  connection, multisigPda, member, transactionIndex, { sponsor },
                              )
                            : await buildRejectProposalTransaction(
                                  connection, multisigPda, member, transactionIndex, { sponsor },
                              );
                    transactions = [
                        { label: op === "approve" ? "Approve" : "Reject", transaction: tx },
                    ];
                } else {
                    if (details.status !== "approved") {
                        return bad(
                            details.status === "active"
                                ? "This proposal needs more approvals before it can be executed"
                                : `Proposal is ${details.status}`,
                        );
                    }
                    // See the header: only sponsor what we can fully read.
                    const execSponsor = details.sponsorable ? sponsor : undefined;
                    sponsored = !!execSponsor;
                    const tx =
                        details.kind === "config"
                            ? await buildExecuteProposalTransaction(
                                  connection, multisigPda, member, transactionIndex,
                                  { sponsor: execSponsor },
                              )
                            : await buildVaultTransactionExecute({
                                  connection,
                                  multisigPda,
                                  executor: member,
                                  transactionIndex,
                                  sponsor: execSponsor,
                              });
                    transactions = [{ label: "Execute", transaction: tx }];
                }
                break;
            }

            default:
                return bad("Unknown op");
        }

        const out = transactions.map(({ label, transaction }) => {
            if (sponsorKp && transaction.feePayer?.equals(sponsorKp.publicKey)) {
                transaction.partialSign(sponsorKp);
            }
            return {
                label,
                transaction: transaction
                    .serialize({ requireAllSignatures: false, verifySignatures: false })
                    .toString("base64"),
                blockhash: transaction.recentBlockhash,
                lastValidBlockHeight: transaction.lastValidBlockHeight,
            };
        });

        logger.info(
            `[vault/tx] ${op} #${transactionIndex.toString()} for ${access.wallet.slice(0, 8)}… ` +
                `(multisig ${access.multisigPda.slice(0, 8)}…, sponsored=${sponsored})`,
        );

        return NextResponse.json({
            transactionIndex: Number(transactionIndex),
            transactions: out,
            canExecuteImmediately,
            sponsored,
        });
    } catch (err) {
        logger.error(`[vault/tx] ${op} failed:`, err);
        const msg = err instanceof Error ? err.message : "";
        // Builder validation errors are safe and useful to show.
        if (/threshold|Member|member|Multisig not found/.test(msg)) return bad(msg);
        return bad("Failed to prepare transaction", 500);
    }
}
