"use client";

/**
 * TurnkeyProvider — the Offbank signer.
 *
 * A merchant signs in with an email code or a passkey. Turnkey creates (or
 * loads) a sub-organisation that the merchant alone controls, holding one
 * Solana key inside Turnkey's secure enclave. Offbank never sees the key and
 * has no credential that can sign with it, so this stays non-custodial.
 *
 * Everything the rest of the app needs is published through
 * `TurnkeySignerContext`, which has a safe "disabled" default. That is what
 * lets `useActiveWallet` read it unconditionally: Turnkey's own `useTurnkey`
 * hook throws outside its provider, so it is only ever called inside the
 * bridge below, which is only mounted when the env vars are set.
 *
 * Where policy is enforced: NOT here. A merchant is the root user of their
 * own sub-organisation, and Turnkey's policy engine does not bind root users.
 * Spending controls come from the Squads vault threshold and member
 * permissions, which are enforced on-chain.
 */

import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  type ReactNode,
} from "react";
import {
  TurnkeyProvider as TurnkeyKitProvider,
  useTurnkey,
  AuthState,
  ClientState,
  OtpType,
  type TurnkeyProviderConfig,
} from "@turnkey/react-wallet-kit";
import { TurnkeySigner } from "@turnkey/solana";
import type { Transaction } from "@solana/web3.js";
import {
  TURNKEY_AUTH_PROXY_CONFIG_ID,
  TURNKEY_ENABLED,
  TURNKEY_ORGANIZATION_ID,
  TURNKEY_SOLANA_ACCOUNT,
} from "@/lib/turnkey-config";

export interface EmailCodeChallenge {
  otpId: string;
  otpEncryptionTargetBundle: string;
  email: string;
}

export interface TurnkeySignerValue {
  /** False when the env vars are unset; everything else is then inert. */
  enabled: boolean;
  /** True once the client has loaded (always true when disabled). */
  ready: boolean;
  authenticated: boolean;
  /** Base58 Solana address of the merchant's signer key, once signed in. */
  address: string | undefined;
  signTransaction: ((tx: Transaction) => Promise<Transaction>) | undefined;
  signMessage: ((message: Uint8Array) => Promise<Uint8Array>) | undefined;
  sendEmailCode: (email: string) => Promise<EmailCodeChallenge>;
  verifyEmailCode: (
    challenge: EmailCodeChallenge,
    code: string,
  ) => Promise<void>;
  loginWithPasskey: () => Promise<void>;
  signUpWithPasskey: () => Promise<void>;
  logout: () => Promise<void>;
}

const notEnabled = async (): Promise<never> => {
  throw new Error("Offbank signer is not configured");
};

const DISABLED: TurnkeySignerValue = {
  enabled: false,
  ready: true,
  authenticated: false,
  address: undefined,
  signTransaction: undefined,
  signMessage: undefined,
  sendEmailCode: notEnabled,
  verifyEmailCode: notEnabled,
  loginWithPasskey: notEnabled,
  signUpWithPasskey: notEnabled,
  logout: async () => {},
};

const TurnkeySignerContext = createContext<TurnkeySignerValue>(DISABLED);

/** Safe anywhere in the tree, whether or not Turnkey is configured. */
export function useTurnkeySigner(): TurnkeySignerValue {
  return useContext(TurnkeySignerContext);
}

const customWallet = {
  walletName: "Offbank signer",
  walletAccounts: [{ ...TURNKEY_SOLANA_ACCOUNT }],
};

const kitConfig: TurnkeyProviderConfig = {
  organizationId: TURNKEY_ORGANIZATION_ID,
  authProxyConfigId: TURNKEY_AUTH_PROXY_CONFIG_ID,
  auth: {
    autoRefreshSession: true,
    createSuborgParams: {
      emailOtpAuth: { customWallet },
      passkeyAuth: { customWallet, passkeyName: "Offbank passkey" },
    },
  },
  ui: {
    // Offbank renders its own sign-in form and never opens Turnkey's modal,
    // so the kit's stylesheet is deliberately not imported.
    supressMissingStylesError: true,
  },
};

function TurnkeyBridge({ children }: { children: ReactNode }) {
  const {
    httpClient,
    wallets,
    clientState,
    authState,
    initOtp,
    completeOtp,
    loginWithPasskey: kitLoginWithPasskey,
    signUpWithPasskey: kitSignUpWithPasskey,
    logout: kitLogout,
  } = useTurnkey();

  const authenticated = authState === AuthState.Authenticated;
  // An errored client must not hold the rest of the app in a loading state.
  const ready = clientState !== ClientState.Loading && clientState !== undefined;

  // The merchant's Solana account inside their own sub-organisation.
  let address: string | undefined;
  let organizationId: string | undefined;
  if (authenticated) {
    for (const w of wallets ?? []) {
      if (w.source !== "embedded") continue;
      const acct = w.accounts.find(
        (a) => a.addressFormat === "ADDRESS_FORMAT_SOLANA",
      );
      if (acct) {
        address = acct.address;
        organizationId = acct.organizationId;
        break;
      }
    }
  }

  const signer = useMemo(() => {
    if (!httpClient || !organizationId) return undefined;
    return new TurnkeySigner({ organizationId, client: httpClient });
  }, [httpClient, organizationId]);

  const signTransaction = useMemo(() => {
    if (!signer || !address) return undefined;
    const from = address;
    // `addSignature` signs the transaction message and attaches the result in
    // place, so signatures already present (the platform fee payer, a Squads
    // createKey) survive. Offbank's sponsored flows depend on that.
    return async (tx: Transaction): Promise<Transaction> => {
      await signer.addSignature(tx, from);
      return tx;
    };
  }, [signer, address]);

  const signMessage = useMemo(() => {
    if (!signer || !address) return undefined;
    const from = address;
    return (message: Uint8Array) => signer.signMessage(message, from);
  }, [signer, address]);

  const sendEmailCode = useCallback(
    async (email: string): Promise<EmailCodeChallenge> => {
      const contact = email.trim().toLowerCase();
      const res = await initOtp({ otpType: OtpType.Email, contact });
      return {
        otpId: res.otpId,
        otpEncryptionTargetBundle: res.otpEncryptionTargetBundle,
        email: contact,
      };
    },
    [initOtp],
  );

  const verifyEmailCode = useCallback(
    async (challenge: EmailCodeChallenge, code: string) => {
      await completeOtp({
        otpId: challenge.otpId,
        otpEncryptionTargetBundle: challenge.otpEncryptionTargetBundle,
        otpCode: code.trim(),
        contact: challenge.email,
        otpType: OtpType.Email,
      });
    },
    [completeOtp],
  );

  const loginWithPasskey = useCallback(async () => {
    await kitLoginWithPasskey();
  }, [kitLoginWithPasskey]);

  const signUpWithPasskey = useCallback(async () => {
    await kitSignUpWithPasskey();
  }, [kitSignUpWithPasskey]);

  const logout = useCallback(async () => {
    try {
      await kitLogout();
    } catch {
      /* no active session */
    }
  }, [kitLogout]);

  const value = useMemo<TurnkeySignerValue>(
    () => ({
      enabled: true,
      ready,
      authenticated,
      address,
      signTransaction,
      signMessage,
      sendEmailCode,
      verifyEmailCode,
      loginWithPasskey,
      signUpWithPasskey,
      logout,
    }),
    [
      ready,
      authenticated,
      address,
      signTransaction,
      signMessage,
      sendEmailCode,
      verifyEmailCode,
      loginWithPasskey,
      signUpWithPasskey,
      logout,
    ],
  );

  return (
    <TurnkeySignerContext.Provider value={value}>
      {children}
    </TurnkeySignerContext.Provider>
  );
}

export function TurnkeyProvider({ children }: { children: ReactNode }) {
  // Not configured (forks, CI, local dev without keys): pass straight
  // through. `useTurnkeySigner` then returns the disabled default.
  if (!TURNKEY_ENABLED) return <>{children}</>;

  return (
    <TurnkeyKitProvider
      config={kitConfig}
      callbacks={{
        onError: (error) => console.error("[turnkey]", error),
      }}
    >
      <TurnkeyBridge>{children}</TurnkeyBridge>
    </TurnkeyKitProvider>
  );
}
