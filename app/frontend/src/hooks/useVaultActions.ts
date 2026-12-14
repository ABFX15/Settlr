"use client";

/**
 * useVaultActions — runs one approvals action end to end:
 *
 *   1. ask the server to build the Squads transaction(s) (fee payer co-signed)
 *   2. sign with the active wallet (Offbank signer, Privy, or browser wallet)
 *   3. submit and wait for confirmation
 *   4. report the confirmed signature to the audit log
 *
 * Non-custodial: the server never holds the member's key, and nothing moves
 * until the member's own signature is on the transaction.
 */

import { useCallback, useState } from "react";
import { Connection, Transaction } from "@solana/web3.js";
import { SOLANA_RPC_URL } from "@/lib/constants";
import { useActiveWallet } from "@/hooks/useActiveWallet";

export type VaultOp =
  | { op: "propose-payment"; recipient: string; amount: number; currency?: string; memo?: string }
  | { op: "propose-add-member"; member: string; role: string; newThreshold: number }
  | { op: "propose-remove-member"; member: string; newThreshold: number }
  | { op: "propose-threshold"; newThreshold: number }
  | { op: "approve" | "reject" | "execute"; transactionIndex: number };

type AuditAction = "proposed" | "approved" | "rejected" | "executed";

interface BuiltTx {
  label: string;
  transaction: string;
  blockhash: string;
  lastValidBlockHeight: number;
}

interface BuildResponse {
  transactionIndex: number;
  transactions: BuiltTx[];
  canExecuteImmediately: boolean;
  sponsored: boolean;
  error?: string;
}

export interface VaultActionResult {
  transactionIndex: number;
  /** True if the proposal was also executed (single-approver vaults). */
  executed: boolean;
  signatures: string[];
}

async function build(body: VaultOp): Promise<BuildResponse> {
  const res = await fetch("/api/vault/tx", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    credentials: "include",
    body: JSON.stringify(body),
  });
  const data = (await res.json().catch(() => ({}))) as BuildResponse;
  if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`);
  return data;
}

async function audit(signature: string, transactionIndex: number, action: AuditAction) {
  // Best effort: the on-chain record is complete without it.
  try {
    await fetch("/api/vault/audit", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: JSON.stringify({ signature, transactionIndex, action }),
    });
  } catch {
    /* ignore */
  }
}

export function useVaultActions() {
  const { signTransaction } = useActiveWallet();
  const [busy, setBusy] = useState<string | null>(null);

  const run = useCallback(
    async (body: VaultOp, busyKey: string): Promise<VaultActionResult> => {
      if (!signTransaction) throw new Error("Your sign-in can't sign transactions");
      setBusy(busyKey);
      try {
        const connection = new Connection(SOLANA_RPC_URL, "confirmed");
        const signatures: string[] = [];

        const send = async (t: BuiltTx): Promise<string> => {
          const bytes = Uint8Array.from(atob(t.transaction), (c) => c.charCodeAt(0));
          const signed = await signTransaction(Transaction.from(bytes));
          const sig = await connection.sendRawTransaction(signed.serialize(), {
            skipPreflight: true,
            maxRetries: 5,
          });
          const conf = await connection.confirmTransaction(
            {
              signature: sig,
              blockhash: t.blockhash,
              lastValidBlockHeight: t.lastValidBlockHeight,
            },
            "confirmed",
          );
          if (conf.value.err) {
            throw new Error(`"${t.label}" was rejected on-chain. Nothing was changed by it.`);
          }
          signatures.push(sig);
          return sig;
        };

        const built = await build(body);
        const index = built.transactionIndex;
        let executed = false;

        if (body.op === "approve" || body.op === "reject" || body.op === "execute") {
          const sig = await send(built.transactions[0]);
          const action: AuditAction =
            body.op === "approve" ? "approved" : body.op === "reject" ? "rejected" : "executed";
          await audit(sig, index, action);
          executed = body.op === "execute";
        } else {
          // Proposals: the first transaction creates, opens and self-approves.
          const sig = await send(built.transactions[0]);
          await audit(sig, index, "proposed");
          await audit(sig, index, "approved");

          if (built.canExecuteImmediately) {
            // Single-approver vault: no one else to wait for. The execute
            // step is built fresh (new blockhash) once the proposal is
            // confirmed, rather than reusing one prepared before signing.
            const exec = await build({ op: "execute", transactionIndex: index });
            const execSig = await send(exec.transactions[0]);
            await audit(execSig, index, "executed");
            executed = true;
          }
        }
        return { transactionIndex: index, executed, signatures };
      } finally {
        setBusy(null);
      }
    },
    [signTransaction],
  );

  return { run, busy, canSign: !!signTransaction };
}
