"use client";

/**
 * OffbankSignIn — email-code and passkey sign-in backed by the Offbank
 * signer (Turnkey). Renders nothing when the signer isn't configured, so it
 * is safe to drop into any page.
 *
 * On success the signer becomes the active wallet (see useActiveWallet); the
 * caller's existing "connected" logic takes it from there.
 */

import { useState, type FormEvent } from "react";
import { useWallet } from "@solana/wallet-adapter-react";
import { Fingerprint, Loader2 } from "lucide-react";
import {
  useTurnkeySigner,
  type EmailCodeChallenge,
} from "@/providers/TurnkeyProvider";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function friendly(e: unknown): string {
  const msg = e instanceof Error ? e.message : String(e);
  if (/abort|cancel|not allowed|timed out/i.test(msg)) {
    return "Passkey prompt was dismissed. Try again when you're ready.";
  }
  if (/invalid|incorrect|expired/i.test(msg)) {
    return "That code didn't match or has expired. Request a new one.";
  }
  return "We couldn't sign you in. Please try again.";
}

const inputCls =
  "w-full rounded-lg border border-[#dedede] bg-white px-4 py-3 text-sm text-[#171717] outline-none transition placeholder:text-[#9a9a9a] focus:border-[#2b5cff] focus:ring-2 focus:ring-[#2b5cff]/15 disabled:opacity-60";
const primaryCls =
  "inline-flex w-full items-center justify-center gap-2 rounded-full bg-[#171717] px-6 py-3 text-sm font-medium text-white transition hover:bg-black disabled:cursor-not-allowed disabled:opacity-50";
const secondaryCls =
  "inline-flex w-full items-center justify-center gap-2 rounded-full border border-[#dedede] bg-white px-6 py-3 text-sm font-medium text-[#171717] transition hover:border-[#171717] disabled:cursor-not-allowed disabled:opacity-50";
const linkCls =
  "text-xs text-[#5c5c5c] underline decoration-[#dedede] underline-offset-4 transition hover:text-[#171717] hover:decoration-[#171717]";

export function OffbankSignIn({ defaultEmail }: { defaultEmail?: string }) {
  const signer = useTurnkeySigner();
  // A remembered browser wallet would otherwise auto-reconnect on the
  // dashboard and take precedence over the signer the user just chose.
  const { disconnect: disconnectAdapter } = useWallet();

  const [email, setEmail] = useState(defaultEmail ?? "");
  const [challenge, setChallenge] = useState<EmailCodeChallenge | null>(null);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState<null | "send" | "verify" | "passkey">(null);
  const [error, setError] = useState<string | null>(null);

  if (!signer.enabled) return null;

  const clearAdapter = async () => {
    try {
      await disconnectAdapter();
    } catch {
      /* not connected */
    }
  };

  const send = async (e?: FormEvent) => {
    e?.preventDefault();
    if (!EMAIL_RE.test(email.trim())) {
      setError("Enter a valid work email address.");
      return;
    }
    setBusy("send");
    setError(null);
    try {
      setChallenge(await signer.sendEmailCode(email));
      setCode("");
    } catch (err) {
      console.error("[offbank-sign-in] send code failed:", err);
      setError("We couldn't send a code to that address. Please try again.");
    } finally {
      setBusy(null);
    }
  };

  const verify = async (e: FormEvent) => {
    e.preventDefault();
    if (!challenge) return;
    setBusy("verify");
    setError(null);
    try {
      await signer.verifyEmailCode(challenge, code);
      await clearAdapter();
    } catch (err) {
      console.error("[offbank-sign-in] verify failed:", err);
      setError(friendly(err));
    } finally {
      setBusy(null);
    }
  };

  const passkey = async (mode: "login" | "signup") => {
    setBusy("passkey");
    setError(null);
    try {
      if (mode === "login") await signer.loginWithPasskey();
      else await signer.signUpWithPasskey();
      await clearAdapter();
    } catch (err) {
      console.error("[offbank-sign-in] passkey failed:", err);
      setError(friendly(err));
    } finally {
      setBusy(null);
    }
  };

  const disabled = busy !== null || !signer.ready;

  return (
    <div className="space-y-4 text-left">
      {challenge ? (
        <form onSubmit={verify} className="space-y-3">
          <label
            htmlFor="offbank-code"
            className="block text-xs font-medium text-[#5c5c5c]"
          >
            Enter the code we sent to{" "}
            <span className="text-[#171717]">{challenge.email}</span>
          </label>
          <input
            id="offbank-code"
            inputMode="numeric"
            autoComplete="one-time-code"
            autoFocus
            value={code}
            onChange={(e) => setCode(e.target.value)}
            placeholder="6-digit code"
            disabled={disabled}
            className={`${inputCls} tracking-[0.3em]`}
          />
          <button
            type="submit"
            disabled={disabled || code.trim().length < 4}
            className={primaryCls}
          >
            {busy === "verify" && <Loader2 className="h-4 w-4 animate-spin" />}
            Verify and continue
          </button>
          <div className="flex items-center justify-between">
            <button
              type="button"
              className={linkCls}
              disabled={disabled}
              onClick={() => {
                setChallenge(null);
                setError(null);
              }}
            >
              Use a different email
            </button>
            <button
              type="button"
              className={linkCls}
              disabled={disabled}
              onClick={() => send()}
            >
              {busy === "send" ? "Sending…" : "Resend code"}
            </button>
          </div>
        </form>
      ) : (
        <>
          <form onSubmit={send} className="space-y-3">
            <label
              htmlFor="offbank-email"
              className="block text-xs font-medium text-[#5c5c5c]"
            >
              Work email
            </label>
            <input
              id="offbank-email"
              type="email"
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@company.com"
              disabled={disabled}
              className={inputCls}
            />
            <button type="submit" disabled={disabled} className={primaryCls}>
              {(busy === "send" || !signer.ready) && (
                <Loader2 className="h-4 w-4 animate-spin" />
              )}
              {signer.ready ? "Email me a sign-in code" : "Loading…"}
            </button>
          </form>

          <button
            type="button"
            disabled={disabled}
            onClick={() => passkey("login")}
            className={secondaryCls}
          >
            {busy === "passkey" ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Fingerprint className="h-4 w-4" />
            )}
            Sign in with a passkey
          </button>
          <p className="text-center">
            <button
              type="button"
              disabled={disabled}
              onClick={() => passkey("signup")}
              className={linkCls}
            >
              New here? Create an account with a passkey
            </button>
          </p>
        </>
      )}

      {error && (
        <p
          role="alert"
          className="rounded-lg border border-[#f1c4c0] bg-[#fdf3f2] px-3 py-2 text-xs text-[#a3261c]"
        >
          {error}
        </p>
      )}
    </div>
  );
}
