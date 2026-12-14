"use client";

import { useWallet } from "@solana/wallet-adapter-react";
import { usePrivy } from "@privy-io/react-auth";
import {
    useWallets as useSolanaPrivyWallets,
    useSignTransaction as usePrivySignTransaction,
    useSignMessage as usePrivySignMessage,
} from "@privy-io/react-auth/solana";
import { Transaction } from "@solana/web3.js";
import { useTurnkeySigner } from "@/providers/TurnkeyProvider";

/**
 * Hook to get the currently active wallet. Three signer sources, in order
 * of precedence:
 *   1. Solana wallet-adapter (Phantom/Solflare/etc.) — the "advanced" path.
 *   2. The Offbank signer (Turnkey): email code or passkey sign-in, key held
 *      in the merchant's own Turnkey sub-organisation. Default for new users.
 *   3. A Privy embedded wallet provisioned during email login (existing
 *      merchants whose vault was created with one).
 *
 * Crucially, `signTransaction` is unified: it routes to the adapter for
 * extension wallets and to Privy's signer for embedded (email) wallets — so
 * email users can actually sign transactions (vault creation, supplier
 * payments), which previously silently failed.
 */
export function useActiveWallet() {
    const {
        publicKey,
        connected,
        wallet,
        wallets,
        signTransaction: adapterSignTransaction,
        signAllTransactions,
        signMessage: adapterSignMessage,
        disconnect,
        connecting,
    } = useWallet();

    // Hooks must be called unconditionally. PrivyProvider is mounted
    // app-wide (or these hooks return safe defaults when disabled).
    const { authenticated: privyAuthenticated, ready: privyReady } = usePrivy();
    const { wallets: privyWalletsRaw } = useSolanaPrivyWallets();
    const { signTransaction: privySignTransaction } = usePrivySignTransaction();
    const { signMessage: privySignMessage } = usePrivySignMessage();
    const privyWallets =
        (privyWalletsRaw ?? []) as { address: string; walletClientType?: string }[];

    // Safe when Turnkey isn't configured: returns an inert default.
    const turnkey = useTurnkeySigner();
    const turnkeyAddress = turnkey.authenticated ? turnkey.address : undefined;

    const adapterAddress = publicKey?.toBase58();
    const privyEmbedded = privyWallets.find((w) => w.walletClientType === "privy");
    const privyAddress = privyAuthenticated
        ? (privyEmbedded?.address ?? privyWallets[0]?.address)
        : undefined;

    const address = adapterAddress ?? turnkeyAddress ?? privyAddress;
    const isConnected =
        connected || !!turnkeyAddress || (!!privyAddress && privyAuthenticated);

    // The full Privy wallet object (carries the embedded signing capability),
    // resolved once and shared by the transaction + message signers below.
    const privyWalletObj = privyAddress
        ? (privyWalletsRaw ?? []).find(
              (w: { address: string }) => w.address === privyAddress,
          )
        : undefined;

    // ── Unified transaction signer ──────────────────────────────
    let signTransaction:
        | ((tx: Transaction) => Promise<Transaction>)
        | undefined;
    if (adapterAddress && adapterSignTransaction) {
        signTransaction = (tx: Transaction) => adapterSignTransaction(tx);
    } else if (turnkeyAddress) {
        signTransaction = turnkey.signTransaction;
    } else if (privyAddress && privyWalletObj) {
        signTransaction = async (tx: Transaction) => {
            const serialized = tx.serialize({
                requireAllSignatures: false,
                verifySignatures: false,
            });
            const { signedTransaction } = await privySignTransaction({
                transaction: new Uint8Array(serialized),
                // eslint-disable-next-line @typescript-eslint/no-explicit-any
                wallet: privyWalletObj as any,
            });
            return Transaction.from(signedTransaction);
        };
    }

    // ── Unified message signer ──────────────────────────────────
    // Routes to the adapter for extension wallets and to Privy's signer for
    // embedded (email) wallets. Accepts a string or raw bytes; always returns
    // the raw signature bytes so callers can bs58-encode uniformly. This is
    // what makes sign-in-with-wallet (useWalletSession) work for email users.
    const toBytes = (m: Uint8Array | string) =>
        typeof m === "string" ? new TextEncoder().encode(m) : m;
    let signMessage:
        | ((message: Uint8Array | string) => Promise<Uint8Array>)
        | undefined;
    if (adapterAddress && adapterSignMessage) {
        signMessage = (m: Uint8Array | string) => adapterSignMessage(toBytes(m));
    } else if (turnkeyAddress && turnkey.signMessage) {
        const turnkeySignMessage = turnkey.signMessage;
        signMessage = (m: Uint8Array | string) => turnkeySignMessage(toBytes(m));
    } else if (privyAddress && privyWalletObj) {
        signMessage = async (m: Uint8Array | string) => {
            const { signature } = await privySignMessage({
                message: toBytes(m),
                // eslint-disable-next-line @typescript-eslint/no-explicit-any
                wallet: privyWalletObj as any,
            });
            return signature;
        };
    }

    return {
        wallet,
        solanaWallet: wallet,
        address,
        publicKey: address,
        connected: isConnected,
        ready: !connecting && privyReady && turnkey.ready,
        /** Which signer is active — for UI copy only, never for auth. */
        signerSource: adapterAddress
            ? ("wallet" as const)
            : turnkeyAddress
              ? ("offbank" as const)
              : privyAddress
                ? ("privy" as const)
                : null,
        wallets,
        signTransaction,
        signAllTransactions,
        signMessage,
        disconnect,
    };
}
