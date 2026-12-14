/**
 * Team member + vault audit storage (server only).
 *
 * Backed by the `merchant_team_members` and `vault_audit_events` tables (see
 * supabase/migrations/20261215_team_and_vault_audit.sql), reached through the
 * service-role client. Falls back to in-memory maps when Supabase isn't
 * configured (tests, local dev without keys) — same convention as lib/db.ts.
 */

import crypto from "crypto";
import { logger } from "@/lib/logger";
import { supabase, isSupabaseConfigured } from "@/lib/supabase";
import type { TeamRole, TeamStatus } from "@/lib/team-roles";

const INVITE_TTL_MS = 7 * 24 * 60 * 60 * 1000;

export interface TeamMember {
    id: string;
    merchantId: string;
    email: string;
    role: TeamRole;
    status: TeamStatus;
    signerWallet: string | null;
    invitedBy: string | null;
    invitedAt: string;
    inviteExpiresAt: string | null;
    activatedAt: string | null;
    revokedAt: string | null;
}

/** Raised when the tables haven't been created yet (migration not applied). */
export class TeamStorageUnavailableError extends Error {
    constructor() {
        super("Team storage is not set up yet");
        this.name = "TeamStorageUnavailableError";
    }
}

interface Row {
    id: string;
    merchant_id: string;
    email: string;
    role: TeamRole;
    status: TeamStatus;
    invite_token_hash: string | null;
    invite_expires_at: string | null;
    signer_wallet: string | null;
    invited_by: string | null;
    invited_at: string;
    activated_at: string | null;
    revoked_at: string | null;
}

const memoryTeam: Map<string, Row> = new Map();

function toMember(r: Row): TeamMember {
    return {
        id: r.id,
        merchantId: r.merchant_id,
        email: r.email,
        role: r.role,
        status: r.status,
        signerWallet: r.signer_wallet,
        invitedBy: r.invited_by,
        invitedAt: r.invited_at,
        inviteExpiresAt: r.invite_expires_at,
        activatedAt: r.activated_at,
        revokedAt: r.revoked_at,
    };
}

export function hashInviteToken(token: string): string {
    return crypto.createHash("sha256").update(token).digest("hex");
}

// PostgREST: 42P01 = undefined table, PGRST205 = table not in schema cache.
function isMissingTable(error: { code?: string } | null): boolean {
    return error?.code === "42P01" || error?.code === "PGRST205";
}

function fail(context: string, error: { code?: string; message?: string }): never {
    if (isMissingTable(error)) throw new TeamStorageUnavailableError();
    logger.error(`[team] ${context}:`, error);
    throw new Error(`Team storage error (${context})`);
}

export async function listTeamMembers(merchantId: string): Promise<TeamMember[]> {
    if (!isSupabaseConfigured()) {
        return [...memoryTeam.values()]
            .filter((r) => r.merchant_id === merchantId)
            .sort((a, b) => a.invited_at.localeCompare(b.invited_at))
            .map(toMember);
    }
    const { data, error } = await supabase
        .from("merchant_team_members")
        .select("*")
        .eq("merchant_id", merchantId)
        .order("invited_at", { ascending: true });
    if (error) fail("list", error);
    return ((data ?? []) as Row[]).map(toMember);
}

/**
 * Create an invite. Returns the member and the one-time token (only the hash
 * is stored). Throws `Error("already_invited")` if a live seat exists.
 */
export async function createTeamInvite(args: {
    merchantId: string;
    email: string;
    role: TeamRole;
    invitedBy: string;
}): Promise<{ member: TeamMember; inviteToken: string }> {
    const email = args.email.trim().toLowerCase();
    const inviteToken = crypto.randomBytes(32).toString("base64url");
    const row: Row = {
        id: `tm_${crypto.randomBytes(12).toString("hex")}`,
        merchant_id: args.merchantId,
        email,
        role: args.role,
        status: "invited",
        invite_token_hash: hashInviteToken(inviteToken),
        invite_expires_at: new Date(Date.now() + INVITE_TTL_MS).toISOString(),
        signer_wallet: null,
        invited_by: args.invitedBy,
        invited_at: new Date().toISOString(),
        activated_at: null,
        revoked_at: null,
    };

    if (!isSupabaseConfigured()) {
        const dup = [...memoryTeam.values()].some(
            (r) =>
                r.merchant_id === args.merchantId &&
                r.email === email &&
                r.status !== "revoked",
        );
        if (dup) throw new Error("already_invited");
        memoryTeam.set(row.id, row);
        return { member: toMember(row), inviteToken };
    }

    const { error } = await supabase.from("merchant_team_members").insert(row);
    if (error) {
        if (error.code === "23505") throw new Error("already_invited");
        fail("invite", error);
    }
    return { member: toMember(row), inviteToken };
}

/** Revoke a seat. Scoped to the merchant so one merchant can't revoke another's. */
export async function revokeTeamMember(
    merchantId: string,
    memberId: string,
): Promise<TeamMember | null> {
    const patch = {
        status: "revoked" as const,
        revoked_at: new Date().toISOString(),
        invite_token_hash: null,
    };
    if (!isSupabaseConfigured()) {
        const r = memoryTeam.get(memberId);
        if (!r || r.merchant_id !== merchantId) return null;
        Object.assign(r, patch);
        return toMember(r);
    }
    const { data, error } = await supabase
        .from("merchant_team_members")
        .update(patch)
        .eq("id", memberId)
        .eq("merchant_id", merchantId)
        .select("*")
        .maybeSingle();
    if (error) fail("revoke", error);
    return data ? toMember(data as Row) : null;
}

/** Look up a pending invite by its token (for the accept page). */
export async function getInviteByToken(token: string): Promise<TeamMember | null> {
    const hash = hashInviteToken(token);
    let row: Row | null = null;
    if (!isSupabaseConfigured()) {
        row = [...memoryTeam.values()].find((r) => r.invite_token_hash === hash) ?? null;
    } else {
        const { data, error } = await supabase
            .from("merchant_team_members")
            .select("*")
            .eq("invite_token_hash", hash)
            .maybeSingle();
        if (error) fail("get invite", error);
        row = (data as Row | null) ?? null;
    }
    if (!row || row.status !== "invited") return null;
    if (row.invite_expires_at && Date.parse(row.invite_expires_at) < Date.now()) return null;
    return toMember(row);
}

/**
 * Accept an invite: bind the caller's verified signer wallet to the seat and
 * burn the token. Returns null if the token is unknown, used or expired.
 */
export async function acceptTeamInvite(
    token: string,
    signerWallet: string,
): Promise<TeamMember | null> {
    const invite = await getInviteByToken(token);
    if (!invite) return null;
    const patch = {
        status: "active" as const,
        signer_wallet: signerWallet,
        activated_at: new Date().toISOString(),
        invite_token_hash: null,
    };
    if (!isSupabaseConfigured()) {
        const r = memoryTeam.get(invite.id)!;
        Object.assign(r, patch);
        return toMember(r);
    }
    // `status = invited` in the filter makes the claim single-use under races.
    const { data, error } = await supabase
        .from("merchant_team_members")
        .update(patch)
        .eq("id", invite.id)
        .eq("status", "invited")
        .select("*")
        .maybeSingle();
    if (error) fail("accept", error);
    return data ? toMember(data as Row) : null;
}

/** Active seats bound to a signer wallet (a person may sit on several teams). */
export async function getActiveSeatsByWallet(wallet: string): Promise<TeamMember[]> {
    if (!isSupabaseConfigured()) {
        return [...memoryTeam.values()]
            .filter((r) => r.signer_wallet === wallet && r.status === "active")
            .map(toMember);
    }
    const { data, error } = await supabase
        .from("merchant_team_members")
        .select("*")
        .eq("signer_wallet", wallet)
        .eq("status", "active");
    if (error) {
        // Membership checks run on every vault request; a missing table just
        // means "nobody has been invited yet".
        if (isMissingTable(error)) return [];
        fail("seats by wallet", error);
    }
    return ((data ?? []) as Row[]).map(toMember);
}

// ─── Vault audit events ────────────────────────────────────────────────────

export type AuditAction = "proposed" | "approved" | "rejected" | "executed";
export type AuditKind = "payment" | "config" | "other";

export interface VaultAuditEvent {
    transactionIndex: number;
    action: AuditAction;
    kind: AuditKind;
    actorWallet: string;
    txSignature: string;
    details: Record<string, unknown> | null;
    createdAt: string;
}

interface AuditRow {
    merchant_id: string;
    multisig_pda: string;
    transaction_index: number;
    action: AuditAction;
    kind: AuditKind;
    actor_wallet: string;
    tx_signature: string;
    details: Record<string, unknown> | null;
    created_at: string;
}

const memoryAudit: AuditRow[] = [];

function toEvent(r: AuditRow): VaultAuditEvent {
    return {
        transactionIndex: Number(r.transaction_index),
        action: r.action,
        kind: r.kind,
        actorWallet: r.actor_wallet,
        txSignature: r.tx_signature,
        details: r.details,
        createdAt: r.created_at,
    };
}

/** Append an audit event. Idempotent per (vault, proposal, action, actor). */
export async function recordVaultAuditEvent(args: {
    merchantId: string;
    multisigPda: string;
    transactionIndex: number;
    action: AuditAction;
    kind: AuditKind;
    actorWallet: string;
    txSignature: string;
    details?: Record<string, unknown> | null;
}): Promise<void> {
    const row: AuditRow = {
        merchant_id: args.merchantId,
        multisig_pda: args.multisigPda,
        transaction_index: args.transactionIndex,
        action: args.action,
        kind: args.kind,
        actor_wallet: args.actorWallet,
        tx_signature: args.txSignature,
        details: args.details ?? null,
        created_at: new Date().toISOString(),
    };
    if (!isSupabaseConfigured()) {
        const dup = memoryAudit.some(
            (r) =>
                r.multisig_pda === row.multisig_pda &&
                r.transaction_index === row.transaction_index &&
                r.action === row.action &&
                r.actor_wallet === row.actor_wallet,
        );
        if (!dup) memoryAudit.push(row);
        return;
    }
    const { error } = await supabase.from("vault_audit_events").insert(row);
    if (error && error.code !== "23505") fail("record audit", error);
}

/**
 * Audit events for a vault, newest first. `available: false` means the table
 * doesn't exist yet; callers fall back to the on-chain record alone.
 */
export async function listVaultAuditEvents(
    merchantId: string,
    multisigPda: string,
    limit = 200,
): Promise<{ available: boolean; events: VaultAuditEvent[] }> {
    if (!isSupabaseConfigured()) {
        const events = memoryAudit
            .filter((r) => r.merchant_id === merchantId && r.multisig_pda === multisigPda)
            .sort((a, b) => b.created_at.localeCompare(a.created_at))
            .slice(0, limit)
            .map(toEvent);
        return { available: true, events };
    }
    const { data, error } = await supabase
        .from("vault_audit_events")
        .select("*")
        .eq("merchant_id", merchantId)
        .eq("multisig_pda", multisigPda)
        .order("created_at", { ascending: false })
        .limit(limit);
    if (error) {
        if (isMissingTable(error)) return { available: false, events: [] };
        fail("list audit", error);
    }
    return { available: true, events: ((data ?? []) as AuditRow[]).map(toEvent) };
}
