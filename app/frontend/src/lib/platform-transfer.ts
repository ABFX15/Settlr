/**
 * Send a stablecoin from the platform payout wallet (FEE_PAYER_SECRET_KEY)
 * to a recipient. Shared by email payouts, payout claims and recipient
 * withdrawals so all three build the transfer the same way, for any
 * supported stablecoin and either token program.
 */

import { Connection, Keypair, PublicKey, Transaction } from "@solana/web3.js";
import { logger } from "@/lib/logger";
import { SOLANA_RPC_URL } from "@/lib/constants";
import {
    createStablecoinTransferInstruction,
    createTokenAccountInstruction,
    toBaseUnits,
    transferBlocker,
    type Stablecoin,
} from "@/lib/tokens";

export async function sendFromPlatformWallet(params: {
    recipientWallet: string;
    /** Whole-token amount. */
    amount: number;
    token: Stablecoin;
    /** For logs only. */
    reference?: string;
}): Promise<string> {
    const { token } = params;

    const secret = process.env.FEE_PAYER_SECRET_KEY;
    if (!secret) throw new Error("FEE_PAYER_SECRET_KEY not configured");
    const payer = Keypair.fromSecretKey(Uint8Array.from(JSON.parse(secret)));

    const connection = new Connection(SOLANA_RPC_URL, "confirmed");
    const recipient = new PublicKey(params.recipientWallet);
    const amountBase = toBaseUnits(params.amount, token);

    // The recipient must receive the full amount recorded against them.
    const blocker = await transferBlocker(connection, token, amountBase);
    if (blocker) throw new Error(blocker);

    const tx = new Transaction();
    tx.add(createTokenAccountInstruction(token, payer.publicKey, recipient));
    tx.add(
        createStablecoinTransferInstruction({
            token,
            from: payer.publicKey,
            to: recipient,
            amountBase,
        }),
    );

    const { blockhash, lastValidBlockHeight } =
        await connection.getLatestBlockhash("confirmed");
    tx.recentBlockhash = blockhash;
    tx.feePayer = payer.publicKey;
    tx.sign(payer);

    const signature = await connection.sendRawTransaction(tx.serialize(), {
        skipPreflight: false,
    });
    await connection.confirmTransaction(
        { signature, blockhash, lastValidBlockHeight },
        "confirmed",
    );
    logger.info(
        `[platform-transfer] ${params.amount} ${token.symbol} sent${params.reference ? ` for ${params.reference}` : ""}: ${signature}`,
    );
    return signature;
}
