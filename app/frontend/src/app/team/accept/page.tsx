"use client";

/**
 * /team/accept?token=… — an invited team member claims their seat.
 *
 * They sign in with their own email, passkey or wallet, prove control of
 * that signer by signing a one-time nonce (the normal Offbank session), and
 * the seat is bound to its address. An admin then adds that address to the
 * vault from the Approvals page.
 */

import { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Loader2 } from "lucide-react";
import { useActiveWallet } from "@/hooks/useActiveWallet";
import { signInWithWallet } from "@/hooks/useWalletSession";
import { useWalletModal } from "@/components/WalletModal";
import { OffbankSignIn } from "@/components/OffbankSignIn";
import { useTurnkeySigner } from "@/providers/TurnkeyProvider";
import { ROLE_DESCRIPTION, ROLE_LABEL, type TeamRole } from "@/lib/team-roles";

interface Invite {
  valid: boolean;
  role?: TeamRole;
  email?: string;
  merchantName?: string;
}

const btnInk =
  "inline-flex w-full items-center justify-center gap-2 rounded-full bg-[#171717] px-6 py-3 text-sm font-medium text-white transition hover:bg-black disabled:cursor-not-allowed disabled:opacity-50";

export default function AcceptInvitePage() {
  return (
    <Suspense fallback={null}>
      <AcceptInviteInner />
    </Suspense>
  );
}

function AcceptInviteInner() {
  const token = useSearchParams().get("token") ?? "";
  const { publicKey, connected, signMessage } = useActiveWallet();
  const { enabled: signerEnabled } = useTurnkeySigner();
  const { setVisible } = useWalletModal();

  const [invite, setInvite] = useState<Invite | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  useEffect(() => {
    if (!token) {
      setInvite({ valid: false });
      return;
    }
    fetch(`/api/team/accept?token=${encodeURIComponent(token)}`)
      .then((r) => r.json())
      .then((d: Invite) => setInvite(d))
      .catch(() => setInvite({ valid: false }));
  }, [token]);

  const accept = async () => {
    if (!publicKey || !signMessage) return;
    setBusy(true);
    setError(null);
    try {
      await signInWithWallet(publicKey, signMessage);
      const res = await fetch("/api/team/accept", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ token }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.error || "Could not accept the invite");
      setDone(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not accept the invite");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-[#f6f6f6] p-4 text-[#171717]">
      <div className="w-full max-w-md rounded-2xl border border-[#dedede] bg-white p-8">
        <p className="text-[11px] uppercase tracking-[0.12em] text-[#8a8a8a]">Offbank team invite</p>

        {invite === null ? (
          <div className="flex justify-center py-12">
            <Loader2 className="h-6 w-6 animate-spin" />
          </div>
        ) : !invite.valid ? (
          <>
            <h1 className="mt-3 text-2xl font-light tracking-tight">This invite isn&apos;t valid</h1>
            <p className="mt-2 text-sm text-[#5c5c5c]">
              It may have expired, been used already, or been revoked. Ask the
              person who invited you to send a new one.
            </p>
          </>
        ) : done ? (
          <>
            <h1 className="mt-3 text-2xl font-light tracking-tight">You&apos;re on the team</h1>
            <p className="mt-2 text-sm text-[#5c5c5c]">
              {invite.role === "viewer"
                ? `Your seat at ${invite.merchantName} is active.`
                : `An admin at ${invite.merchantName} now needs to add your signer to the vault. You'll be able to act on payments once they have.`}
            </p>
            <Link href="/dashboard/approvals" className={`${btnInk} mt-6`}>
              Go to approvals
            </Link>
          </>
        ) : (
          <>
            <h1 className="mt-3 text-2xl font-light tracking-tight">
              Join {invite.merchantName}
            </h1>
            <p className="mt-2 text-sm text-[#5c5c5c]">
              Invited as <span className="text-[#171717]">{ROLE_LABEL[invite.role!]}</span> for{" "}
              {invite.email}. {ROLE_DESCRIPTION[invite.role!]}.
            </p>

            <div className="mt-6">
              {connected && publicKey ? (
                <>
                  <p className="mb-3 text-xs text-[#5c5c5c]">
                    Signed in as{" "}
                    <span className="font-mono text-[#171717]">
                      {publicKey.slice(0, 4)}…{publicKey.slice(-4)}
                    </span>
                  </p>
                  <button className={btnInk} disabled={busy || !signMessage} onClick={accept}>
                    {busy && <Loader2 className="h-4 w-4 animate-spin" />}
                    Accept invite
                  </button>
                </>
              ) : (
                <>
                  <OffbankSignIn />
                  <button
                    onClick={() => setVisible(true)}
                    className={
                      signerEnabled
                        ? "mt-5 block w-full text-center text-xs text-[#5c5c5c] underline decoration-[#dedede] underline-offset-4 hover:text-[#171717]"
                        : btnInk
                    }
                  >
                    {signerEnabled
                      ? "Advanced: use an existing Solana wallet"
                      : "Connect a Solana wallet"}
                  </button>
                </>
              )}
            </div>

            {error && (
              <p role="alert" className="mt-4 rounded-lg border border-[#f1c4c0] bg-[#fdf3f2] px-3 py-2 text-xs text-[#a3261c]">
                {error}
              </p>
            )}
          </>
        )}
      </div>
    </div>
  );
}
