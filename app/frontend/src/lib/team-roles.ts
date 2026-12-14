/**
 * Team roles and how they map to Squads v4 member permissions.
 *
 * Pure data, no server imports — safe to use in client components.
 *
 * Squads permission bits: Initiate = 1 (create proposals), Vote = 2
 * (approve / reject), Execute = 4 (execute an approved proposal).
 *
 *   admin       → Initiate | Vote | Execute   (a full signer)
 *   accountant  → Initiate                    (prepares payments; cannot
 *                                              approve or execute them)
 *   viewer      → not a multisig member at all (dashboard access only)
 */

export type TeamRole = "admin" | "accountant" | "viewer";
export type TeamStatus = "invited" | "active" | "revoked";

export const SQUADS_PERMISSION = {
    Initiate: 1,
    Vote: 2,
    Execute: 4,
} as const;

export const SQUADS_ALL_PERMISSIONS =
    SQUADS_PERMISSION.Initiate | SQUADS_PERMISSION.Vote | SQUADS_PERMISSION.Execute;

/** Squads permission mask for a role, or null when the role is off-chain only. */
export function rolePermissionMask(role: TeamRole): number | null {
    switch (role) {
        case "admin":
            return SQUADS_ALL_PERMISSIONS;
        case "accountant":
            return SQUADS_PERMISSION.Initiate;
        case "viewer":
            return null;
    }
}

export const ROLE_LABEL: Record<TeamRole, string> = {
    admin: "Admin",
    accountant: "Accountant",
    viewer: "Viewer",
};

export const ROLE_DESCRIPTION: Record<TeamRole, string> = {
    admin: "Proposes, approves and executes payments",
    accountant: "Prepares payments for an admin to approve",
    viewer: "Read-only; cannot propose or approve",
};

export function isTeamRole(r: unknown): r is TeamRole {
    return r === "admin" || r === "accountant" || r === "viewer";
}

/** Human label for an on-chain permission mask. */
export function permissionMaskLabel(mask: number): string {
    if ((mask & SQUADS_ALL_PERMISSIONS) === SQUADS_ALL_PERMISSIONS) return "Full signer";
    const parts: string[] = [];
    if (mask & SQUADS_PERMISSION.Initiate) parts.push("Propose");
    if (mask & SQUADS_PERMISSION.Vote) parts.push("Approve");
    if (mask & SQUADS_PERMISSION.Execute) parts.push("Execute");
    return parts.length ? parts.join(" · ") : "No permissions";
}
