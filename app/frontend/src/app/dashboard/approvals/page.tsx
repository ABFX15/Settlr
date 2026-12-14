"use client";

/**
 * /dashboard/approvals — the vault's approval policy, its signers, payments
 * waiting for approval, and the audit trail of who proposed, approved and
 * executed each one.
 *
 * Policy is enforced by the Squads program on-chain, not by this page: the
 * threshold shown here is the number of signer approvals Solana itself
 * requires before funds can leave the vault.
 */

import { Suspense, useCallback, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import { ArrowUpRight, Check, Loader2, ShieldCheck, X } from "lucide-react";
import { useActiveWallet } from "@/hooks/useActiveWallet";
import { useWalletSession } from "@/hooks/useWalletSession";
import { useVaultActions, type VaultOp } from "@/hooks/useVaultActions";
import { explorerUrl } from "@/lib/constants";
import {
  permissionMaskLabel,
  ROLE_DESCRIPTION,
  SQUADS_PERMISSION,
} from "@/lib/team-roles";

type Action =
  | { type: "payment"; destinationTokenAccount: string; mint: string; symbol?: string; amountRaw: string; decimals: number }
  | { type: "add-member"; member: string; permissions: number }
  | { type: "remove-member"; member: string }
  | { type: "change-threshold"; threshold: number }
  | { type: "other"; label: string };

interface Proposal {
  transactionIndex: number;
  kind: "payment" | "config" | "other";
  status: string;
  statusAt: number | null;
  stale: boolean;
  proposer: string | null;
  approvers: string[];
  rejectors: string[];
  actions: Action[];
  sponsorable: boolean;
}

interface AuditEvent {
  transactionIndex: number;
  action: "proposed" | "approved" | "rejected" | "executed";
  actorWallet: string;
  txSignature: string;
  createdAt: string;
}

interface VaultData {
  merchantName: string;
  relation: string;
  you: { wallet: string; permissions: number; isMember: boolean };
  vault: {
    multisigPda: string;
    vaultPda: string;
    threshold: number;
    usdcBalance: number | null;
    balances?: { symbol: string; amount: number }[];
    members: { address: string; permissions: number; label: string | null }[];
  };
  proposals: Proposal[];
  recipients: Record<string, string>;
  labels: Record<string, string>;
  audit: { available: boolean; events: AuditEvent[] };
  sponsored: boolean;
}

const short = (a: string) => `${a.slice(0, 4)}…${a.slice(-4)}`;
const usd = (n: number) =>
  n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

const card = "rounded-2xl border border-[#dedede] bg-white";
const h2 = "text-lg font-normal tracking-tight text-[#171717]";
const eyebrow = "text-[11px] uppercase tracking-[0.12em] text-[#8a8a8a]";
const input =
  "w-full rounded-lg border border-[#dedede] bg-white px-3.5 py-2.5 text-sm text-[#171717] outline-none transition placeholder:text-[#9a9a9a] focus:border-[#2b5cff] focus:ring-2 focus:ring-[#2b5cff]/15 disabled:opacity-60";
const btnInk =
  "inline-flex items-center justify-center gap-2 rounded-full bg-[#171717] px-5 py-2.5 text-sm font-medium text-white transition hover:bg-black disabled:cursor-not-allowed disabled:opacity-40";
const btnGhost =
  "inline-flex items-center justify-center gap-2 rounded-full border border-[#dedede] bg-white px-4 py-2 text-sm font-medium text-[#171717] transition hover:border-[#171717] disabled:cursor-not-allowed disabled:opacity-40";
const link =
  "text-[#2b5cff] underline decoration-[#2b5cff]/30 underline-offset-4 hover:decoration-[#2b5cff]";

export default function ApprovalsPage() {
  return (
    <Suspense fallback={null}>
      <ApprovalsInner />
    </Suspense>
  );
}

function ApprovalsInner() {
  const { publicKey } = useActiveWallet();
  // Authenticated by the wallet-session cookie: wait for sign-in to finish.
  const { status: sessionStatus } = useWalletSession();
  const { run, busy, canSign } = useVaultActions();
  const params = useSearchParams();

  const [data, setData] = useState<VaultData | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState<{ kind: "ok" | "err"; text: string } | null>(null);

  // Payment form
  const [recipient, setRecipient] = useState("");
  const [amount, setAmount] = useState("");
  const [currency, setCurrency] = useState("USDC");
  const [memo, setMemo] = useState("");

  // Signer form (prefilled from the Team page's "Add to vault" link)
  const [newSigner, setNewSigner] = useState(params.get("add") ?? "");
  const [newRole, setNewRole] = useState<"admin" | "accountant">(
    params.get("role") === "accountant" ? "accountant" : "admin",
  );
  const [newThreshold, setNewThreshold] = useState<number | null>(null);

  const refresh = useCallback(async () => {
    if (!publicKey) {
      setLoading(false);
      return;
    }
    if (sessionStatus !== "ready") return;
    try {
      const res = await fetch("/api/vault", { credentials: "include" });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        setData(null);
        setLoadError(
          body.code === "no_vault"
            ? "No vault is linked to this sign-in yet. Finish onboarding, or accept your team invite, then come back."
            : body.error || "Could not load the vault.",
        );
      } else {
        setData(body as VaultData);
        setLoadError(null);
      }
    } catch {
      setLoadError("Could not load the vault.");
    } finally {
      setLoading(false);
    }
  }, [publicKey, sessionStatus]);

  useEffect(() => {
    refresh();
  }, [refresh]);

  const act = async (body: VaultOp, key: string, done: (executed: boolean) => string) => {
    setNotice(null);
    try {
      const result = await run(body, key);
      setNotice({ kind: "ok", text: done(result.executed) });
      await refresh();
      return true;
    } catch (e) {
      setNotice({
        kind: "err",
        text: e instanceof Error ? e.message : "Something went wrong.",
      });
      await refresh();
      return false;
    }
  };

  const name = useCallback(
    (address: string) => {
      if (data?.you.wallet === address) return "You";
      return data?.labels[address] ?? short(address);
    },
    [data],
  );

  const describe = useCallback(
    (a: Action): string => {
      switch (a.type) {
        case "payment": {
          const owner = data?.recipients[a.destinationTokenAccount];
          const amt = Number(a.amountRaw) / 10 ** a.decimals;
          return `Pay ${usd(amt)} ${a.symbol ?? `of token ${short(a.mint)}`} to ${owner ? short(owner) : `token account ${short(a.destinationTokenAccount)}`}`;
        }
        case "add-member":
          return `Add signer ${name(a.member)} (${permissionMaskLabel(a.permissions)})`;
        case "remove-member":
          return `Remove signer ${name(a.member)}`;
        case "change-threshold":
          return `Require ${a.threshold} approval${a.threshold === 1 ? "" : "s"}`;
        default:
          return a.label;
      }
    },
    [data, name],
  );

  const eventsByIndex = useMemo(() => {
    const m = new Map<number, AuditEvent[]>();
    for (const e of data?.audit.events ?? []) {
      m.set(e.transactionIndex, [...(m.get(e.transactionIndex) ?? []), e]);
    }
    return m;
  }, [data]);

  if (loading || (publicKey && sessionStatus !== "ready" && !data && !loadError)) {
    return (
      <div className="flex items-center justify-center py-32">
        <Loader2 className="h-6 w-6 animate-spin text-[#171717]" />
      </div>
    );
  }

  if (!data) {
    return (
      <div className="space-y-6">
        <h1 className="text-3xl font-light tracking-tight text-[#171717]">Approvals</h1>
        <div className={`${card} p-8 text-sm text-[#5c5c5c]`}>
          {loadError ?? "Sign in to see your vault's approvals."}
        </div>
      </div>
    );
  }

  const { vault, you } = data;
  const can = (perm: number) => (you.permissions & perm) !== 0;
  const canPropose = can(SQUADS_PERMISSION.Initiate) && canSign;
  const canVote = can(SQUADS_PERMISSION.Vote) && canSign;
  const canExecute = can(SQUADS_PERMISSION.Execute) && canSign;
  const voters = vault.members.filter((m) => m.permissions & SQUADS_PERMISSION.Vote).length;
  const pending = data.proposals.filter(
    (p) => (p.status === "active" || p.status === "approved") && !p.stale,
  );
  const votersAfterAdd = voters + (newRole === "admin" ? 1 : 0);
  const thresholdForAdd = Math.min(
    newThreshold ?? Math.max(vault.threshold, Math.min(2, votersAfterAdd)),
    votersAfterAdd,
  );

  const submitPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    const ok = await act(
      { op: "propose-payment", recipient: recipient.trim(), amount: Number(amount), currency, memo },
      "payment",
      (executed) =>
        executed
          ? "Payment sent from the vault."
          : `Payment proposed. It needs ${vault.threshold} approvals before it can be sent.`,
    );
    if (ok) {
      setRecipient("");
      setAmount("");
      setMemo("");
    }
  };

  const submitSigner = async (e: React.FormEvent) => {
    e.preventDefault();
    const ok = await act(
      {
        op: "propose-add-member",
        member: newSigner.trim(),
        role: newRole,
        newThreshold: thresholdForAdd,
      },
      "signer",
      (executed) =>
        executed
          ? `Signer added. The vault now requires ${thresholdForAdd} approval${thresholdForAdd === 1 ? "" : "s"}.`
          : "Signer change proposed. It needs the other signers' approval.",
    );
    if (ok) setNewSigner("");
  };

  return (
    <div className="space-y-8 text-[#171717]">
      <div>
        <h1 className="text-3xl font-light tracking-tight">Approvals</h1>
        <p className="mt-1 max-w-2xl text-sm text-[#5c5c5c]">
          Payments leave the {data.merchantName} vault only after enough signers
          approve. The rule is enforced on Solana by Squads, not by Offbank.
        </p>
      </div>

      {notice && (
        <div
          role={notice.kind === "err" ? "alert" : "status"}
          className={`rounded-xl border px-4 py-3 text-sm ${
            notice.kind === "ok"
              ? "border-[#cfe0d2] bg-[#f3f8f4] text-[#1f5c2e]"
              : "border-[#f1c4c0] bg-[#fdf3f2] text-[#a3261c]"
          }`}
        >
          {notice.text}
        </div>
      )}

      {!you.isMember && (
        <div className={`${card} p-5 text-sm text-[#5c5c5c]`}>
          Your sign-in ({short(you.wallet)}) has been invited but isn&apos;t a signer on
          this vault yet. An admin needs to add it below before you can propose
          or approve.
        </div>
      )}

      {/* Policy summary */}
      <div className="grid gap-4 md:grid-cols-3">
        <div className={`${card} p-5`}>
          <p className={eyebrow}>Approval policy</p>
          <p className="mt-2 text-3xl font-light tracking-tight">
            {vault.threshold} <span className="text-[#8a8a8a]">of</span> {voters}
          </p>
          <p className="mt-1 text-xs text-[#5c5c5c]">
            {vault.threshold === 1
              ? "Any one signer can send a payment alone."
              : "signer approvals required for every payment."}
          </p>
        </div>
        <div className={`${card} p-5`}>
          <p className={eyebrow}>Vault balance</p>
          <div className="mt-2 space-y-1">
            {(vault.balances ?? [{ symbol: "USDC", amount: vault.usdcBalance ?? 0 }]).map((b, i) => (
              <p
                key={b.symbol}
                className={i === 0 ? "text-3xl font-light tracking-tight" : "text-base font-light"}
              >
                {usd(b.amount)}
                <span className="ml-1.5 text-sm text-[#8a8a8a]">{b.symbol}</span>
              </p>
            ))}
          </div>
          <p className="mt-1 font-mono text-xs text-[#8a8a8a]">{short(vault.vaultPda)}</p>
        </div>
        <div className={`${card} p-5`}>
          <p className={eyebrow}>Waiting for approval</p>
          <p className="mt-2 text-3xl font-light tracking-tight">{pending.length}</p>
          <p className="mt-1 text-xs text-[#5c5c5c]">
            {data.sponsored
              ? "Network fees are covered by Offbank."
              : "Signers pay their own network fees."}
          </p>
        </div>
      </div>

      {vault.threshold === 1 && voters === 1 && (
        <div className="flex items-start gap-3 rounded-2xl border border-[#2b5cff]/25 bg-[#2b5cff]/[0.04] p-5">
          <ShieldCheck className="mt-0.5 h-5 w-5 flex-shrink-0 text-[#2b5cff]" />
          <p className="text-sm text-[#171717]">
            This vault has a single signer. Add a second signer below to require
            two approvals on every payment.
          </p>
        </div>
      )}

      {/* Pending approvals */}
      <section className="space-y-3">
        <h2 className={h2}>Waiting for approval</h2>
        {pending.length === 0 ? (
          <div className={`${card} p-6 text-sm text-[#8a8a8a]`}>Nothing is waiting.</div>
        ) : (
          <ul className="space-y-3">
            {pending.map((p) => {
              const approved = p.approvers.includes(you.wallet);
              const rejected = p.rejectors.includes(you.wallet);
              const ready = p.status === "approved";
              return (
                <li key={p.transactionIndex} className={`${card} p-5`}>
                  <div className="flex flex-wrap items-start justify-between gap-4">
                    <div className="min-w-0">
                      <p className={eyebrow}>
                        #{p.transactionIndex} · {p.kind === "payment" ? "Payment" : p.kind === "config" ? "Signer change" : "Other"}
                      </p>
                      {p.actions.map((a, i) => (
                        <p key={i} className="mt-1 text-base">{describe(a)}</p>
                      ))}
                      <p className="mt-2 text-xs text-[#5c5c5c]">
                        Proposed by {p.proposer ? name(p.proposer) : "unknown"} ·{" "}
                        {p.approvers.length} of {vault.threshold} approvals
                        {p.approvers.length > 0 && ` (${p.approvers.map(name).join(", ")})`}
                      </p>
                      {!p.sponsorable && (
                        <p className="mt-1 text-xs text-[#a3261c]">
                          Created outside Offbank. Review it in Squads before approving;
                          the executor pays the network fee.
                        </p>
                      )}
                    </div>
                    <div className="flex items-center gap-2">
                      {ready ? (
                        <button
                          className={btnInk}
                          disabled={!canExecute || busy !== null}
                          onClick={() =>
                            act(
                              { op: "execute", transactionIndex: p.transactionIndex },
                              `execute-${p.transactionIndex}`,
                              () => (p.kind === "payment" ? "Payment sent from the vault." : "Change applied."),
                            )
                          }
                        >
                          {busy === `execute-${p.transactionIndex}` && (
                            <Loader2 className="h-4 w-4 animate-spin" />
                          )}
                          {p.kind === "payment" ? "Send payment" : "Apply change"}
                        </button>
                      ) : (
                        <>
                          <button
                            className={btnGhost}
                            disabled={!canVote || rejected || busy !== null}
                            onClick={() =>
                              act(
                                { op: "reject", transactionIndex: p.transactionIndex },
                                `reject-${p.transactionIndex}`,
                                () => "Rejection recorded.",
                              )
                            }
                          >
                            {busy === `reject-${p.transactionIndex}` ? (
                              <Loader2 className="h-4 w-4 animate-spin" />
                            ) : (
                              <X className="h-4 w-4" />
                            )}
                            Reject
                          </button>
                          <button
                            className={btnInk}
                            disabled={!canVote || approved || busy !== null}
                            onClick={() =>
                              act(
                                { op: "approve", transactionIndex: p.transactionIndex },
                                `approve-${p.transactionIndex}`,
                                () => "Approval recorded.",
                              )
                            }
                          >
                            {busy === `approve-${p.transactionIndex}` ? (
                              <Loader2 className="h-4 w-4 animate-spin" />
                            ) : (
                              <Check className="h-4 w-4" />
                            )}
                            {approved ? "Approved" : "Approve"}
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <div className="grid gap-6 lg:grid-cols-2">
        {/* New payment */}
        <section className={`${card} p-6`}>
          <h2 className={h2}>Pay from the vault</h2>
          <p className="mt-1 text-sm text-[#5c5c5c]">
            {vault.threshold === 1
              ? "Sent as soon as you confirm."
              : `Creates a proposal. ${vault.threshold} signers must approve before it is sent.`}
          </p>
          <form onSubmit={submitPayment} className="mt-5 space-y-3">
            <div>
              <label htmlFor="pay-to" className="mb-1.5 block text-xs text-[#5c5c5c]">
                Recipient Solana address
              </label>
              <input
                id="pay-to"
                className={`${input} font-mono`}
                value={recipient}
                onChange={(e) => setRecipient(e.target.value)}
                placeholder="Recipient wallet address"
                disabled={!canPropose || busy !== null}
                required
              />
            </div>
            <div>
              <label htmlFor="pay-currency" className="mb-1.5 block text-xs text-[#5c5c5c]">
                Stablecoin
              </label>
              <select
                id="pay-currency"
                className={input}
                value={currency}
                onChange={(e) => setCurrency(e.target.value)}
                disabled={!canPropose || busy !== null}
              >
                {(vault.balances ?? [{ symbol: "USDC", amount: 0 }]).map((b) => (
                  <option key={b.symbol} value={b.symbol}>
                    {b.symbol} (vault holds {usd(b.amount)})
                  </option>
                ))}
              </select>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="pay-amount" className="mb-1.5 block text-xs text-[#5c5c5c]">
                  Amount ({currency})
                </label>
                <input
                  id="pay-amount"
                  className={input}
                  inputMode="decimal"
                  value={amount}
                  onChange={(e) => setAmount(e.target.value.replace(/[^0-9.]/g, ""))}
                  placeholder="0.00"
                  disabled={!canPropose || busy !== null}
                  required
                />
              </div>
              <div>
                <label htmlFor="pay-memo" className="mb-1.5 block text-xs text-[#5c5c5c]">
                  Reference (optional)
                </label>
                <input
                  id="pay-memo"
                  className={input}
                  value={memo}
                  maxLength={80}
                  onChange={(e) => setMemo(e.target.value)}
                  placeholder="Invoice 1042"
                  disabled={!canPropose || busy !== null}
                />
              </div>
            </div>
            <button
              type="submit"
              className={btnInk}
              disabled={!canPropose || busy !== null || !recipient.trim() || !(Number(amount) > 0)}
            >
              {busy === "payment" && <Loader2 className="h-4 w-4 animate-spin" />}
              {vault.threshold === 1 ? "Send payment" : "Propose payment"}
            </button>
            {!canPropose && you.isMember && (
              <p className="text-xs text-[#8a8a8a]">Your role can&apos;t propose payments.</p>
            )}
          </form>
        </section>

        {/* Signers */}
        <section className={`${card} p-6`}>
          <h2 className={h2}>Signers</h2>
          <ul className="mt-4 divide-y divide-[#ededed]">
            {vault.members.map((m) => (
              <li key={m.address} className="flex items-center justify-between gap-3 py-3">
                <div className="min-w-0">
                  <p className="truncate text-sm">
                    {m.label ?? short(m.address)}
                    {m.address === you.wallet && (
                      <span className="ml-2 rounded-full border border-[#dedede] px-2 py-0.5 text-[10px] uppercase tracking-wider text-[#5c5c5c]">
                        You
                      </span>
                    )}
                  </p>
                  <p className="font-mono text-xs text-[#8a8a8a]">{short(m.address)}</p>
                </div>
                <div className="flex items-center gap-3">
                  <span className="text-xs text-[#5c5c5c]">{permissionMaskLabel(m.permissions)}</span>
                  {canPropose && m.address !== you.wallet && (
                    <button
                      className="text-xs text-[#a3261c] underline decoration-[#a3261c]/30 underline-offset-4 disabled:opacity-40"
                      disabled={busy !== null}
                      onClick={() => {
                        const after =
                          voters - (m.permissions & SQUADS_PERMISSION.Vote ? 1 : 0);
                        if (!confirm(`Propose removing ${m.label ?? short(m.address)} as a signer?`)) return;
                        act(
                          {
                            op: "propose-remove-member",
                            member: m.address,
                            newThreshold: Math.max(1, Math.min(vault.threshold, after)),
                          },
                          `remove-${m.address}`,
                          (executed) => (executed ? "Signer removed." : "Removal proposed."),
                        );
                      }}
                    >
                      Remove
                    </button>
                  )}
                </div>
              </li>
            ))}
          </ul>

          <form onSubmit={submitSigner} className="mt-5 space-y-3 border-t border-[#ededed] pt-5">
            <p className="text-sm">Add a signer</p>
            <input
              aria-label="New signer address"
              className={`${input} font-mono`}
              value={newSigner}
              onChange={(e) => setNewSigner(e.target.value)}
              placeholder="Signer address (from an accepted team invite)"
              disabled={!canPropose || busy !== null}
              required
            />
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="signer-role" className="mb-1.5 block text-xs text-[#5c5c5c]">
                  Role
                </label>
                <select
                  id="signer-role"
                  className={input}
                  value={newRole}
                  onChange={(e) => setNewRole(e.target.value as "admin" | "accountant")}
                  disabled={!canPropose || busy !== null}
                >
                  <option value="admin">Admin</option>
                  <option value="accountant">Accountant</option>
                </select>
              </div>
              <div>
                <label htmlFor="signer-threshold" className="mb-1.5 block text-xs text-[#5c5c5c]">
                  Approvals required after
                </label>
                <select
                  id="signer-threshold"
                  className={input}
                  value={thresholdForAdd}
                  onChange={(e) => setNewThreshold(Number(e.target.value))}
                  disabled={!canPropose || busy !== null}
                >
                  {Array.from({ length: votersAfterAdd }, (_, i) => i + 1).map((n) => (
                    <option key={n} value={n}>
                      {n} of {votersAfterAdd}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <p className="text-xs text-[#8a8a8a]">{ROLE_DESCRIPTION[newRole]}.</p>
            <button
              type="submit"
              className={btnGhost}
              disabled={!canPropose || busy !== null || !newSigner.trim()}
            >
              {busy === "signer" && <Loader2 className="h-4 w-4 animate-spin" />}
              {vault.threshold === 1 ? "Add signer" : "Propose signer"}
            </button>
          </form>
        </section>
      </div>

      {/* Audit trail */}
      <section className="space-y-3">
        <div className="flex items-end justify-between">
          <h2 className={h2}>Audit trail</h2>
          <p className="text-xs text-[#8a8a8a]">Last {data.proposals.length} proposals, read from Solana</p>
        </div>
        {!data.audit.available && (
          <p className="text-xs text-[#8a8a8a]">
            Transaction links are not being recorded yet (audit table not set up).
            Proposers, approvers and outcomes below come directly from the chain.
          </p>
        )}
        {data.proposals.length === 0 ? (
          <div className={`${card} p-6 text-sm text-[#8a8a8a]`}>No proposals yet.</div>
        ) : (
          <div className={`${card} overflow-x-auto`}>
            <table className="w-full min-w-[720px] text-left text-sm">
              <thead>
                <tr className="border-b border-[#dedede]">
                  {["#", "Action", "Proposed by", "Approved by", "Outcome"].map((h) => (
                    <th key={h} className={`px-4 py-3 font-normal ${eyebrow}`}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-[#ededed]">
                {data.proposals.map((p) => {
                  const events = eventsByIndex.get(p.transactionIndex) ?? [];
                  const exec = events.find((e) => e.action === "executed");
                  const sigFor = (action: string, actor: string) =>
                    events.find((e) => e.action === action && e.actorWallet === actor)?.txSignature;
                  const proposedSig = p.proposer ? sigFor("proposed", p.proposer) : undefined;
                  const outcome = p.stale ? "superseded" : p.status;
                  return (
                    <tr key={p.transactionIndex} className="align-top">
                      <td className="px-4 py-3 font-mono text-xs text-[#8a8a8a]">{p.transactionIndex}</td>
                      <td className="px-4 py-3">
                        {p.actions.map((a, i) => (
                          <p key={i}>{describe(a)}</p>
                        ))}
                      </td>
                      <td className="px-4 py-3 text-[#5c5c5c]">
                        {p.proposer ? (
                          proposedSig ? (
                            <a className={link} href={explorerUrl(proposedSig)} target="_blank" rel="noreferrer">
                              {name(p.proposer)}
                            </a>
                          ) : (
                            name(p.proposer)
                          )
                        ) : (
                          "—"
                        )}
                      </td>
                      <td className="px-4 py-3 text-[#5c5c5c]">
                        {p.approvers.length === 0
                          ? "—"
                          : p.approvers.map((a, i) => {
                              const sig = sigFor("approved", a);
                              return (
                                <span key={a}>
                                  {i > 0 && ", "}
                                  {sig ? (
                                    <a className={link} href={explorerUrl(sig)} target="_blank" rel="noreferrer">
                                      {name(a)}
                                    </a>
                                  ) : (
                                    name(a)
                                  )}
                                </span>
                              );
                            })}
                        {p.rejectors.length > 0 && (
                          <span className="block text-xs text-[#a3261c]">
                            Rejected by {p.rejectors.map(name).join(", ")}
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <span className="capitalize">{outcome}</span>
                        {p.statusAt && (
                          <span className="block text-xs text-[#8a8a8a]">
                            {new Date(p.statusAt * 1000).toLocaleString()}
                          </span>
                        )}
                        {exec && (
                          <a
                            className={`${link} mt-0.5 inline-flex items-center gap-1 text-xs`}
                            href={explorerUrl(exec.txSignature)}
                            target="_blank"
                            rel="noreferrer"
                          >
                            Executed by {name(exec.actorWallet)}
                            <ArrowUpRight className="h-3 w-3" />
                          </a>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
