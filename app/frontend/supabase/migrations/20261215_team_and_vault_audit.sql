-- Team members and the vault approvals audit trail.
--
-- Access model (see 20261214_lock_down_rls.sql): the app only ever talks to
-- Supabase from server routes using SUPABASE_SERVICE_ROLE_KEY, which bypasses
-- RLS. So both tables get RLS ON with NO policies, and no privileges for
-- `anon` / `authenticated`. Do not add "USING (true)" policies here.
--
-- Safe to run more than once.

BEGIN;

-- ── Team members ──────────────────────────────────────────────────────────
-- One row per invited person. `signer_wallet` is filled in when they accept
-- the invite by signing in; it is the address that gets added to the
-- merchant's Squads multisig. Squads remains the source of truth for who can
-- actually move funds: this table only records who was invited and why.
CREATE TABLE IF NOT EXISTS merchant_team_members (
    id                 TEXT PRIMARY KEY,
    merchant_id        UUID NOT NULL REFERENCES merchants(id) ON DELETE CASCADE,
    email              TEXT NOT NULL,
    role               TEXT NOT NULL CHECK (role IN ('admin', 'accountant', 'viewer')),
    status             TEXT NOT NULL DEFAULT 'invited'
                           CHECK (status IN ('invited', 'active', 'revoked')),
    -- SHA-256 of the invite token. The token itself is only ever shown to the
    -- inviting admin (once) and emailed to the invitee.
    invite_token_hash  TEXT,
    invite_expires_at  TIMESTAMPTZ,
    signer_wallet      VARCHAR(44),
    invited_by         VARCHAR(44),
    invited_at         TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    activated_at       TIMESTAMPTZ,
    revoked_at         TIMESTAMPTZ
);

-- One live seat per email per merchant (a revoked seat can be re-invited).
CREATE UNIQUE INDEX IF NOT EXISTS idx_team_members_merchant_email_live
    ON merchant_team_members (merchant_id, lower(email))
    WHERE status <> 'revoked';

CREATE INDEX IF NOT EXISTS idx_team_members_merchant
    ON merchant_team_members (merchant_id);
CREATE INDEX IF NOT EXISTS idx_team_members_signer_wallet
    ON merchant_team_members (signer_wallet)
    WHERE signer_wallet IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS idx_team_members_invite_token_hash
    ON merchant_team_members (invite_token_hash)
    WHERE invite_token_hash IS NOT NULL;

-- ── Vault audit events ────────────────────────────────────────────────────
-- Who proposed, approved, rejected and executed each vault proposal, with the
-- Solana transaction that did it. Rows are only written after the server has
-- checked the transaction on-chain, and are never updated or deleted by the
-- app (append-only).
CREATE TABLE IF NOT EXISTS vault_audit_events (
    id                 BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    merchant_id        UUID NOT NULL REFERENCES merchants(id) ON DELETE CASCADE,
    multisig_pda       VARCHAR(44) NOT NULL,
    transaction_index  BIGINT NOT NULL,
    action             TEXT NOT NULL
                           CHECK (action IN ('proposed', 'approved', 'rejected', 'executed')),
    kind               TEXT NOT NULL CHECK (kind IN ('payment', 'config', 'other')),
    actor_wallet       VARCHAR(44) NOT NULL,
    tx_signature       TEXT NOT NULL,
    details            JSONB,
    created_at         TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (multisig_pda, transaction_index, action, actor_wallet)
);

CREATE INDEX IF NOT EXISTS idx_vault_audit_merchant
    ON vault_audit_events (merchant_id, created_at DESC);

-- ── Lock down ─────────────────────────────────────────────────────────────
ALTER TABLE merchant_team_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE vault_audit_events    ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON merchant_team_members FROM anon, authenticated;
REVOKE ALL ON vault_audit_events    FROM anon, authenticated;
REVOKE ALL ON SEQUENCE vault_audit_events_id_seq FROM anon, authenticated;

COMMIT;

-- Check: both queries should return zero rows.
--   SELECT tablename, policyname FROM pg_policies
--    WHERE tablename IN ('merchant_team_members', 'vault_audit_events');
--   SELECT tablename FROM pg_tables
--    WHERE tablename IN ('merchant_team_members', 'vault_audit_events') AND NOT rowsecurity;
