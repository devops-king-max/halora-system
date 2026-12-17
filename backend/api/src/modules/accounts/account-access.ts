import { AuthService } from '../auth/auth.service';
import { administratorOnlyPermissions, effectivePermissions } from '../auth/access-policy';
import { Database, Row } from '../../core/db';
import { AppError, assert, version } from '../../core/errors';
import { Context } from '../../core/registry';

type Override = { permissionId: string; effect: 'ALLOW' | 'DENY' };
const same = (left: unknown, right: unknown) => JSON.stringify(left) === JSON.stringify(right);
const sortedIds = (ids: unknown) => [...new Set(ids as string[])].sort();
const sortedOverrides = (items: Override[]) => items.map(({ permissionId,effect }) => ({ permissionId,effect })).sort((a,b) => a.permissionId.localeCompare(b.permissionId));

export class AccountAccess {
  constructor(private readonly db: Database, private readonly auth: AuthService) {}

  async read(id: unknown): Promise<Row> {
    return this.db.snapshot(async () => {
      const account = await this.db.one('SELECT * FROM api_accounts WHERE id=$1', [id]);
      assert(account.realm === 'STAFF', 'FORBIDDEN', 'Khách hàng có vai trò cố định; không chỉnh phân quyền khách hàng.', 403);
      const employee = await this.db.one('SELECT * FROM api_employees WHERE account_id=$1', [id]);
      const roles = await this.db.query('SELECT * FROM api_roles WHERE id=ANY($1::uuid[]) ORDER BY code', [account.roleIds]);
      const admin = roles.some(role => role.code === 'ADMIN');
      const inherited = await this.db.query('SELECT DISTINCT permission_id AS id FROM role_permissions WHERE role_id=ANY($1::uuid[]) ORDER BY permission_id', [account.roleIds]);
      const permissions = await effectivePermissions(this.db, id, employee.id, admin);
      const restricted = await this.db.query('SELECT id FROM permissions WHERE code=ANY($1::text[]) ORDER BY id', [administratorOnlyPermissions]);
      return { account, employee, roles,
        permissionOverrides: await this.db.query('SELECT permission_id,effect FROM account_permission_overrides WHERE account_id=$1 ORDER BY permission_id', [id]),
        inheritedPermissionIds: inherited.map(p => p.id), effectivePermissionIds: permissions.map(p => p.id),
        restrictedPermissionIds: restricted.map(p => p.id), version: account.version };
    });
  }

  async save(c: Context, byAccount = true, rolesOnly = false): Promise<Row> {
    return this.db.transaction(async () => {
      await this.auth.guardAdministrator(c.actor);
      await this.db.query("SELECT pg_advisory_xact_lock(hashtextextended('halora-administrators',0))");
      // Recheck after waiting: the acting administrator may have lost access meanwhile.
      await this.auth.guardAdministrator(await this.auth.authenticate(c.req.headers.authorization));
      const initial = byAccount ? null : await this.db.one('SELECT * FROM employees WHERE id=$1', [c.params.id]);
      const accountId = byAccount ? c.params.id : initial!.accountId;
      const account = accountId ? await this.db.one('SELECT * FROM accounts WHERE id=$1 FOR UPDATE', [accountId]) : null;
      if (account) assert(account.realm === 'STAFF', 'FORBIDDEN', 'Khách hàng có vai trò cố định; không gán vai trò nhân viên.', 403);
      const employee = await this.db.one(`SELECT * FROM employees WHERE ${byAccount ? 'account_id' : 'id'}=$1 FOR UPDATE`, [byAccount ? accountId : c.params.id]);
      version(byAccount ? account! : employee, c.body.version);
      const roleIds = sortedIds(c.body.roleIds);
      // Fixed policy: at most one role per staff account; permissions come only from that role.
      assert(roleIds.length <= 1, 'VALIDATION_ERROR', 'Mỗi tài khoản nhân viên chỉ được gán tối đa một vai trò.', 400);
      assert(rolesOnly || !(Array.isArray(c.body.permissionOverrides) && c.body.permissionOverrides.length), 'VALIDATION_ERROR', 'Không hỗ trợ quyền riêng; quyền chỉ theo vai trò cố định.', 400);
      const roles = await this.db.query('SELECT id,code FROM roles WHERE id=ANY($1::uuid[])', [roleIds]);
      if (roles.length !== roleIds.length || roles.some(role => role.code === 'CUSTOMER')) {
        throw new AppError(400, 'VALIDATION_ERROR', 'Chọn vai trò nhân viên hợp lệ.', { roleIds: ['Vai trò không tồn tại hoặc là vai trò Khách hàng.'] });
      }
      const admin = roles.some(role => role.code === 'ADMIN');
      const previousRoles = sortedIds((await this.db.query('SELECT role_id FROM employee_roles WHERE employee_id=$1', [employee.id])).map(row => row.roleId));
      const previousOverrides = account ? await this.db.query<Override>('SELECT permission_id,effect FROM account_permission_overrides WHERE account_id=$1', [account.id]) : [];
      // Legacy per-account overrides are discarded on every save.
      const requested: Override[] = [];
      assert(new Set(requested.map(o => o.permissionId)).size === requested.length, 'VALIDATION_ERROR', 'Mỗi quyền chỉ được cấu hình một lần.', 400);
      const permissionIds = requested.map(o => o.permissionId);
      const permissions = await this.db.query('SELECT id,code FROM permissions WHERE id=ANY($1::uuid[])', [permissionIds]);
      assert(permissions.length === permissionIds.length && permissions.every(p => !administratorOnlyPermissions.includes(p.code as typeof administratorOnlyPermissions[number])),
        'VALIDATION_ERROR', 'Quyền không tồn tại hoặc chỉ dành cho Quản trị viên; không thể đặt quyền riêng.', 400);
      // Selecting ADMIN deliberately discards overrides, including via legacy role endpoints.
      const overrides = admin ? [] : sortedOverrides(requested);
      if (!same(previousRoles, roleIds) || !same(sortedOverrides(previousOverrides), overrides)) {
        await this.db.query('DELETE FROM employee_roles WHERE employee_id=$1', [employee.id]);
        for (const roleId of roleIds) await this.db.insert('employee_roles', { employeeId: employee.id, roleId });
        if (account) {
          await this.db.query('DELETE FROM account_permission_overrides WHERE account_id=$1', [account.id]);
          for (const override of overrides) await this.db.insert('account_permission_overrides', { accountId: account.id, ...override });
          await this.auth.revoke(account.id);
        }
        await this.db.query('UPDATE employees SET full_name=full_name WHERE id=$1', [employee.id]);
        await this.auth.ensureActiveAdministrator();
        await this.db.audit(c.actor, rolesOnly ? 'ASSIGN_ROLES' : 'UPDATE_ACCESS', account ? 'account' : 'employee', account?.id ?? employee.id, c.req.get('x-request-id'));
      }
      if (!rolesOnly) return this.read(account!.id);
      return this.db.one(`SELECT * FROM ${byAccount ? 'api_accounts' : 'api_employees'} WHERE id=$1`, [byAccount ? accountId : employee.id]);
    });
  }
}
