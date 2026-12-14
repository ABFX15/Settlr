/**
 * Turnkey (embedded, non-custodial signer) configuration.
 *
 * Both values are public identifiers, safe to ship to the browser. Turnkey's
 * Auth Proxy handles sub-organisation creation, email codes and passkeys with
 * them alone, so Offbank holds no Turnkey API key anywhere.
 *
 * When either is unset the integration is a no-op and the app behaves exactly
 * as it did before (Privy email wallets + browser wallets).
 */

export const TURNKEY_ORGANIZATION_ID =
    process.env.NEXT_PUBLIC_TURNKEY_ORGANIZATION_ID || "";

export const TURNKEY_AUTH_PROXY_CONFIG_ID =
    process.env.NEXT_PUBLIC_TURNKEY_AUTH_PROXY_CONFIG_ID || "";

export const TURNKEY_ENABLED =
    TURNKEY_ORGANIZATION_ID.length > 0 && TURNKEY_AUTH_PROXY_CONFIG_ID.length > 0;

/** The single Solana account every Offbank signer wallet is created with. */
export const TURNKEY_SOLANA_ACCOUNT = {
    curve: "CURVE_ED25519",
    pathFormat: "PATH_FORMAT_BIP32",
    path: "m/44'/501'/0'/0'",
    addressFormat: "ADDRESS_FORMAT_SOLANA",
} as const;
