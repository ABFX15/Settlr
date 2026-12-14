/**
 * Build a non-custodial, gasless stablecoin payment from one merchant to a supplier.
 *
 * The merchant pays from their OWN wallet (they sign — we never custody the
 * funds), and the platform fee-payer sponsors the network fee + any ATA rent
 * so the payer needs zero SOL. Returns a partially-signed (fee-payer) base64
 * transaction for the merchant to add their signature and submit — same
 * pattern as sponsored vault creation.
 */

import {
    Connection,
    Keypair,
    PublicKey,
    Transaction,
} from "@solana/web3.js";
import { SOLANA_RPC_URL } from "@/lib/constants";
import {
    createStablecoinTransferInstruction,
    createTokenAccountInstruction,
    getStablecoin,
    toBaseUnits,
    transferBlocker,
    type Stablecoin,
} from "@/lib/tokens";

export interface SupplierPaymentBuild {
    /** Base64 transaction, fee-payer-signed; the payer adds their signature. */
    transaction: string;
    feePayer: string;
    payeeWallet: string;
    amount: number;
    currency: string;
    /** Needed by the client to confirm without hitting blockhash expiry. */
    blockhash: string;
    lastValidBlockHeight: number;
}

export async function buildSupplierPaymentTransaction(args: {
    payerWallet: string;
    payeeWallet: string;
    amount: number;
    /** Stablecoin to pay in. Defaults to USDC. */
    token?: Stablecoin;
}): Promise<SupplierPaymentBuild> {
    const { payerWallet, payeeWallet, amount } = args;
    const token = args.token ?? getStablecoin("USDC");

    if (!Number.isFinite(amount) || amount <= 0) {
        throw new Error("amount must be a positive number");
    }

    const payer = new PublicKey(payerWallet);
    const payee = new PublicKey(payeeWallet);
    if (payer.equals(payee)) throw new Error("payer and payee are the same wallet");

    const feePayerSecret = process.env.FEE_PAYER_SECRET_KEY;
    if (!feePayerSecret) throw new Error("FEE_PAYER_SECRET_KEY not configured");
    const feePayer = Keypair.fromSecretKey(Uint8Array.from(JSON.parse(feePayerSecret)));

    const connection = new Connection(SOLANA_RPC_URL, "confirmed");
    const amountBase = toBaseUnits(amount, token);

    // The supplier must receive exactly the amount shown to the payer.
    const blocker = await transferBlocker(connection, token, amountBase);
    if (blocker) throw new Error(blocker);

    const tx = new Transaction();

    // Open the supplier's token account if they have never held this
    // stablecoin (fee-payer pays the rent — keeps the payer gasless).
    tx.add(createTokenAccountInstruction(token, feePayer.publicKey, payee));

    // The payer is the transfer authority — only their signature moves funds.
    tx.add(
        createStablecoinTransferInstruction({
            token,
            from: payer,
            to: payee,
            amountBase,
        }),
    );

    const { blockhash, lastValidBlockHeight } =
        await connection.getLatestBlockhash("confirmed");
    tx.recentBlockhash = blockhash;
    tx.feePayer = feePayer.publicKey;
    tx.partialSign(feePayer);

    return {
        transaction: tx
            .serialize({ requireAllSignatures: false, verifySignatures: false })
            .toString("base64"),
        feePayer: feePayer.publicKey.toBase58(),
        payeeWallet,
        amount,
        currency: token.symbol,
        blockhash,
        lastValidBlockHeight,
    };
}
