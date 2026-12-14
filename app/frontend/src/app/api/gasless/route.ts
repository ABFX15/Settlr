import { logger } from "@/lib/logger";
import { NextRequest, NextResponse } from "next/server";
import {
    findStablecoinByMint,
    createTokenAccountInstruction,
    createStablecoinTransferInstruction,
} from "@/lib/tokens";
import { SOLANA_RPC_URL } from "@/lib/constants";
import {
    getKoraClient,
    isKoraEnabled,
    getKoraSigner,
    getSupportedTokens,
} from "@/lib/kora";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";

/**
 * GET /api/gasless
 * 
 * Returns gasless configuration and status
 */
export async function GET() {
    try {
        if (!isKoraEnabled()) {
            return NextResponse.json({
                enabled: false,
                message: "Gasless transactions not configured. Set NEXT_PUBLIC_KORA_RPC_URL.",
            });
        }

        const client = getKoraClient();
        const signer = await getKoraSigner(client);
        const supportedTokens = await getSupportedTokens(client);

        return NextResponse.json({
            enabled: true,
            feePayer: signer.signerAddress,
            paymentDestination: signer.paymentDestination,
            supportedTokens,
        });
    } catch (error) {
        logger.error("Gasless config error:", error);
        return NextResponse.json(
            { enabled: false, error: "Failed to connect to Kora" },
            { status: 500 }
        );
    }
}

/**
 * POST /api/gasless
 * 
 * Handles gasless transaction operations:
 * - action: "estimate" - Estimate transaction fee
 * - action: "sign" - Sign transaction with Kora
 * - action: "signAndSend" - Sign and submit transaction
 */
export async function POST(req: NextRequest) {
    try {
        const rateLimited = await checkRateLimit(`gasless:${getClientIp(req)}`);
        if (rateLimited) return rateLimited;

        if (!isKoraEnabled()) {
            return NextResponse.json(
                { error: "Gasless not configured" },
                { status: 400 }
            );
        }

        const body = await req.json();
        const { action, transaction, feeToken, sourceWallet } = body;

        const client = getKoraClient();

        switch (action) {
            case "estimate": {
                if (!transaction || !feeToken) {
                    return NextResponse.json(
                        { error: "Missing transaction or feeToken" },
                        { status: 400 }
                    );
                }

                const estimate = await client.estimateTransactionFee({
                    transaction,
                    fee_token: feeToken,
                });

                return NextResponse.json({
                    lamports: estimate.fee_in_lamports,
                    tokenAmount: estimate.fee_in_token,
                    tokenMint: feeToken,
                });
            }

            case "payment": {
                if (!transaction || !feeToken || !sourceWallet) {
                    return NextResponse.json(
                        { error: "Missing transaction, feeToken, or sourceWallet" },
                        { status: 400 }
                    );
                }

                const paymentInstruction = await client.getPaymentInstruction({
                    transaction,
                    fee_token: feeToken,
                    source_wallet: sourceWallet,
                });

                return NextResponse.json({
                    paymentInstruction: paymentInstruction.payment_instruction,
                });
            }

            case "sign": {
                if (!transaction) {
                    return NextResponse.json(
                        { error: "Missing transaction" },
                        { status: 400 }
                    );
                }

                const signer = await getKoraSigner(client);
                const result = await client.signTransaction({
                    transaction,
                    signer_key: signer.signerAddress,
                });

                return NextResponse.json({
                    signedTransaction: result.signed_transaction,
                });
            }

            case "signAndSend": {
                if (!transaction) {
                    return NextResponse.json(
                        { error: "Missing transaction" },
                        { status: 400 }
                    );
                }

                try {
                    logger.info("[Gasless] signAndSend: Signing and submitting transaction...");
                    const signer = await getKoraSigner(client);
                    logger.info("[Gasless] Using signer:", signer.signerAddress);

                    const result = await client.signAndSendTransaction({
                        transaction,
                        signer_key: signer.signerAddress,
                    });

                    logger.info("[Gasless] signAndSendTransaction result:", JSON.stringify(result));

                    // Cast to access potential fields returned by API
                    const response = result as unknown as {
                        signed_transaction?: string;
                        signature?: string;
                        transaction_hash?: string;
                    };

                    // Try to get signature from response or extract from signed tx
                    let signature = response.signature || response.transaction_hash;

                    if (!signature && response.signed_transaction) {
                        // Extract signature from the signed transaction
                        try {
                            const { VersionedTransaction, Transaction } = await import("@solana/web3.js");
                            const bs58 = await import("bs58");
                            const txBytes = Buffer.from(response.signed_transaction, "base64");

                            try {
                                const vtx = VersionedTransaction.deserialize(txBytes);
                                if (vtx.signatures[0] && !vtx.signatures[0].every(b => b === 0)) {
                                    signature = bs58.default.encode(vtx.signatures[0]);
                                    logger.info("[Gasless] Extracted signature from versioned tx:", signature);
                                }
                            } catch {
                                const tx = Transaction.from(txBytes);
                                if (tx.signature) {
                                    signature = bs58.default.encode(tx.signature);
                                    logger.info("[Gasless] Extracted signature from legacy tx:", signature);
                                }
                            }
                        } catch (extractErr) {
                            logger.info("[Gasless] Could not extract signature:", extractErr);
                        }
                    }

                    return NextResponse.json({
                        signedTransaction: response.signed_transaction,
                        signature,
                        success: true,
                    });
                } catch (txError) {
                    const errorMessage = txError instanceof Error ? txError.message : String(txError);
                    logger.error("[Gasless] signAndSend error:", errorMessage);

                    // Handle "already processed" - this means the transaction succeeded previously
                    if (errorMessage.includes('already been processed') ||
                        errorMessage.includes('AlreadyProcessed') ||
                        errorMessage.includes('-32002')) {
                        logger.info('[Gasless] Transaction already processed - treating as success');

                        // Try to extract signature from the transaction if possible
                        // The transaction was already submitted successfully
                        return NextResponse.json({
                            signedTransaction: transaction,
                            signature: null, // Signature unknown but tx succeeded
                            alreadyProcessed: true,
                            message: 'Transaction was already processed successfully'
                        });
                    }

                    // Re-throw other errors
                    throw txError;
                }
            }

            case "transfer": {
                const { amount, token, source, destination, nonce } = body;
                if (!amount || !token || !source || !destination) {
                    return NextResponse.json(
                        { error: "Missing transfer parameters" },
                        { status: 400 }
                    );
                }

                // Only the stablecoins Offbank supports may be relayed, and
                // only classic SPL ones: sponsoring Token-2022 transfers has
                // not been validated against the relayer.
                const payToken = findStablecoinByMint(String(token));
                if (!payToken) {
                    return NextResponse.json(
                        { error: "Unsupported token" },
                        { status: 400 }
                    );
                }
                if (payToken.program !== "spl-token") {
                    return NextResponse.json(
                        { error: `Gasless payments are not available for ${payToken.symbol} yet` },
                        { status: 400 }
                    );
                }

                let totalAmount: bigint;
                try {
                    totalAmount = BigInt(amount);
                } catch {
                    return NextResponse.json({ error: "Invalid amount" }, { status: 400 });
                }
                if (totalAmount <= BigInt(0)) {
                    return NextResponse.json({ error: "Invalid amount" }, { status: 400 });
                }

                logger.info(`[Gasless] Creating transfer: ${totalAmount} ${payToken.symbol} from ${source} to ${destination} (nonce: ${nonce || 'none'})`);

                const { Connection, PublicKey, Transaction } = await import("@solana/web3.js");

                const connection = new Connection(
                    SOLANA_RPC_URL,
                    "confirmed"
                );

                const sourcePubkey = new PublicKey(source);
                const destinationPubkey = new PublicKey(destination);

                // Get Kora signer for fee payer
                const koraSigner = await getKoraSigner();
                const feePayerPubkey = new PublicKey(koraSigner.signerAddress);

                const tx = new Transaction();

                // Open the recipient's token account if it does not exist.
                tx.add(createTokenAccountInstruction(payToken, feePayerPubkey, destinationPubkey));

                // The full amount goes to the recipient.
                tx.add(
                    createStablecoinTransferInstruction({
                        token: payToken,
                        from: sourcePubkey,
                        to: destinationPubkey,
                        amountBase: totalAmount,
                    })
                );

                // Get blockhash and set fee payer
                const { blockhash } = await connection.getLatestBlockhash("confirmed");
                tx.recentBlockhash = blockhash;
                tx.feePayer = feePayerPubkey;

                // Serialize for client signing
                const serialized = tx.serialize({
                    requireAllSignatures: false,
                    verifySignatures: false,
                }).toString("base64");

                logger.info(`[Gasless] Transfer transaction created`);

                return NextResponse.json({
                    transaction: serialized,
                    nonce: nonce,
                    platformFee: "0",
                    merchantAmount: totalAmount.toString(),
                });
            }

            case "broadcast": {
                // Broadcast a fully-signed transaction directly to Solana
                // Use this when the transaction is already signed by all parties
                if (!transaction) {
                    return NextResponse.json(
                        { error: "Missing transaction" },
                        { status: 400 }
                    );
                }

                logger.info("[Gasless] Broadcasting fully-signed transaction to Solana...");

                const { Connection } = await import("@solana/web3.js");
                const connection = new Connection(
                    SOLANA_RPC_URL,
                    "confirmed"
                );

                try {
                    // Decode the base64 transaction
                    const txBuffer = Buffer.from(transaction, "base64");

                    // Send the transaction
                    const signature = await connection.sendRawTransaction(txBuffer, {
                        skipPreflight: false,
                        preflightCommitment: "confirmed",
                    });

                    logger.info("[Gasless] Transaction broadcast, signature:", signature);

                    // Wait for confirmation
                    const confirmation = await connection.confirmTransaction(signature, "confirmed");

                    if (confirmation.value.err) {
                        throw new Error(`Transaction failed: ${JSON.stringify(confirmation.value.err)}`);
                    }

                    logger.info("[Gasless] Transaction confirmed!");

                    return NextResponse.json({
                        signature,
                        confirmed: true,
                    });
                } catch (broadcastError) {
                    const errorMessage = broadcastError instanceof Error ? broadcastError.message : String(broadcastError);

                    // Handle "already processed" as success
                    if (errorMessage.includes('already been processed') ||
                        errorMessage.includes('AlreadyProcessed') ||
                        errorMessage.includes('has already been processed')) {
                        logger.info('[Gasless] Transaction already processed - treating as success');
                        return NextResponse.json({
                            signature: null,
                            alreadyProcessed: true,
                            message: 'Transaction was already processed successfully'
                        });
                    }

                    throw broadcastError;
                }
            }

            default:
                return NextResponse.json(
                    { error: `Unknown action: ${action}` },
                    { status: 400 }
                );
        }
    } catch (error) {
        logger.error("Gasless API error:", error);
        return NextResponse.json(
            { error: error instanceof Error ? error.message : "Gasless operation failed" },
            { status: 500 }
        );
    }
}
