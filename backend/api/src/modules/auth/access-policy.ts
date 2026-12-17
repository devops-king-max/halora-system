import { Database } from '../../core/db';

// These operations also require the ADMIN role in their service handlers.
export const administratorOnlyPermissions = ['employees.assignRoles', 'employees.createAccount', 'accounts.update'] as const;

export async function effectivePermissions(db: Database, accountId: unknown, employeeId: unknown, administrator: boolean) {
  return db.query<{ id: string; code: string }>(`
    SELECT p.id,p.code FROM permissions p
    LEFT JOIN account_permission_overrides o ON o.permission_id=p.id AND o.account_id=$1
    WHERE $3::boolean OR (
      p.code<>ALL($4::text[]) AND COALESCE(o.effect,'INHERIT')<>'DENY'
      AND (o.effect='ALLOW' OR EXISTS (
        SELECT 1 FROM employee_roles er JOIN role_permissions rp ON rp.role_id=er.role_id
        WHERE er.employee_id=$2 AND rp.permission_id=p.id
      ))
    ) ORDER BY p.code`, [accountId, employeeId, administrator, administratorOnlyPermissions]);
}

// Serializes staff/account changes that could leave the system without an active ADMIN.
export async function lockAdministrators(db: Database): Promise<void> {
  await db.query("SELECT pg_advisory_xact_lock(hashtextextended('halora-administrators',0))");
}
