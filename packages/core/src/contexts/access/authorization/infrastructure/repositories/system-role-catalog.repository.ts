import type { IamRoleIdValue } from "@open-base/core/access/authorization/domain/values/iam-role-id.value"
import type { AccountIdValue } from "@open-base/core/access/identity/domain/values/account-id.value"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import { abortUnless } from "@open-base/core/lib/database/abort-unless"
import { isAbortedByGuard } from "@open-base/core/lib/database/is-aborted-by-guard"
import { accountChanges } from "@open-base/core/database/statements/access/identity"
import { SystemActorRoleGuardAdapter } from "@open-base/core/access/authorization/infrastructure/adapters/system-actor-role-guard.adapter"
import { SystemLastRootGuardAdapter } from "@open-base/core/access/authorization/infrastructure/adapters/system-last-root-guard.adapter"
import { IamRoleEntity } from "@open-base/core/access/authorization/domain/entities/iam-role.entity"

type RoleRow = Readonly<{
  id: unknown
  key: unknown
  kind: unknown
  resource_type: unknown
  name: unknown
  description: unknown
  permission_key: unknown
  created_at: unknown
  updated_at: unknown
}>

type RoleParts = Readonly<{
  row: RoleRow
  permissionKeys: Set<string>
}>

type SystemRoleMutation =
  | "created"
  | "updated"
  | "deleted"
  | "not_found"
  | "conflict"
  | "forbidden"
  | "managed_role"
  | "role_in_use"
  | "role_grants_roles"

/** namespaced permissionを束ねるSystem Roleを、割当と同じ正本へ保存する。 */
export class SystemRoleCatalogRepository {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async findMany(): Promise<ReadonlyArray<IamRoleEntity> | Error> {
    try {
      const rows = await toD1Statement(
        this.c.env.DB,
        sql`SELECT role.id, role.key, role.kind, role.resource_type, role.name, role.description,
                role.created_at, role.updated_at, permission.permission_key
         FROM system_iam_roles role
         LEFT JOIN system_iam_role_permissions permission ON permission.role_id = role.id
         ORDER BY role.key, role.id, permission.permission_key`,
      ).all<RoleRow>()

      if (!rows.success) {
        return new Error("failed to list System IAM roles")
      }

      return this.toRoles(rows.results)
    } catch (caught) {
      return caught instanceof Error ? caught : new Error("failed to list System IAM roles")
    }
  }

  async find(roleId: IamRoleIdValue["value"]): Promise<IamRoleEntity | null | Error> {
    try {
      const rows = await toD1Statement(
        this.c.env.DB,
        sql`SELECT role.id, role.key, role.kind, role.resource_type, role.name, role.description,
                role.created_at, role.updated_at, permission.permission_key
         FROM system_iam_roles role
         LEFT JOIN system_iam_role_permissions permission ON permission.role_id = role.id
         WHERE role.id = ${roleId}
         ORDER BY permission.permission_key`,
      ).all<RoleRow>()

      if (!rows.success) {
        return new Error("failed to read System IAM role")
      }

      if (rows.results.length === 0) {
        return null
      }

      const roles = this.toRoles(rows.results)

      if (roles instanceof Error) {
        return roles
      }

      return roles[0] ?? null
    } catch (caught) {
      return caught instanceof Error ? caught : new Error("failed to read System IAM role")
    }
  }

  async create(
    actorAccountId: AccountIdValue["value"],
    role: IamRoleEntity,
    auditStatements: ReadonlyArray<D1PreparedStatement>,
    guard?: D1PreparedStatement,
  ): Promise<SystemRoleMutation | Error> {
    try {
      const statements = [
        ...(guard ? [guard] : []),
        new SystemActorRoleGuardAdapter(this.c).prepare({
          actorAccountId,
          permissionKeys: role.permissionKeys,
        }),
        toD1Statement(
          this.c.env.DB,
          sql`INSERT INTO system_iam_roles
             (id, key, kind, resource_type, name, description, created_at, updated_at)
           VALUES (${role.id}, ${role.key}, 'custom', ${role.resourceType}, ${role.name}, ${role.description}, ${role.createdAt.getTime()}, ${role.createdAt.getTime()})`,
        ),
        ...role.permissionKeys.map((permissionKey) =>
          toD1Statement(
            this.c.env.DB,
            sql`INSERT INTO system_iam_role_permissions (role_id, permission_key)
             VALUES (${role.id}, ${permissionKey})`,
          ),
        ),
        ...auditStatements,
        ...(guard ? [guard] : []),
      ]

      const executions = await this.c.env.DB.batch(statements)

      if (executions.length !== statements.length || executions.some((entry) => !entry.success)) {
        return new Error("System IAM role creation batch did not succeed")
      }

      return "created"
    } catch (caught) {
      if (isAbortedByGuard(caught, "system_read_authorization_changed", "causes")) {
        return "forbidden"
      }

      if (caught instanceof Error && caught.message.includes("integer overflow")) {
        return "forbidden"
      }

      if (caught instanceof Error && caught.message.toLowerCase().includes("unique")) {
        return "conflict"
      }

      return caught instanceof Error ? caught : new Error("failed to create System IAM role")
    }
  }

  async update(
    actorAccountId: AccountIdValue["value"],
    previous: IamRoleEntity,
    next: IamRoleEntity,
    auditStatements: ReadonlyArray<D1PreparedStatement>,
    guard?: D1PreparedStatement,
    afterGuard: D1PreparedStatement | undefined = guard,
  ): Promise<SystemRoleMutation | Error> {
    if (previous.kind === "managed") {
      return "managed_role"
    }

    try {
      const statements = [
        ...(guard ? [guard] : []),
        // 付与と剥奪の両方を、actorが持つpermissionの範囲に限る。読取時の旧permissionに加え、
        // 保存の時点で格納されているpermissionも照合する。
        new SystemActorRoleGuardAdapter(this.c).prepare({
          actorAccountId,
          permissionKeys: [...new Set([...previous.permissionKeys, ...next.permissionKeys])],
          storedRoleId: previous.id,
        }),
        ...(next.canGrantRoles ? [this.prepareNoGroupGuard(previous.id)] : []),
        toD1Statement(
          this.c.env.DB,
          sql`UPDATE system_iam_roles
           SET name = ${next.name}, description = ${next.description}, updated_at = ${next.updatedAt.getTime()}
           WHERE id = ${previous.id} AND kind = 'custom' AND updated_at = ${previous.updatedAt.getTime()}`,
        ),
        toD1Statement(
          this.c.env.DB,
          sql`SELECT CASE WHEN changes() = 1 THEN 1 ELSE abs(-9223372036854775808) END AS ok`,
        ),
        toD1Statement(
          this.c.env.DB,
          sql`DELETE FROM system_iam_role_permissions WHERE role_id = ${previous.id}`,
        ),
        ...next.permissionKeys.map((permissionKey) =>
          toD1Statement(
            this.c.env.DB,
            sql`INSERT INTO system_iam_role_permissions (role_id, permission_key)
             VALUES (${previous.id}, ${permissionKey})`,
          ),
        ),
        toD1Statement(
          this.c.env.DB,
          accountChanges.invalidateRoleSessions({
            roleId: previous.id,
            at: next.updatedAt.getTime(),
          }),
        ),
        this.prepareAssignedAccountTokenGuard(previous.id),
        this.prepareLastRootGuard(),
        ...auditStatements,
        ...(afterGuard ? [afterGuard] : []),
      ]

      const executions = await this.c.env.DB.batch(statements)

      if (executions.length !== statements.length || executions.some((entry) => !entry.success)) {
        return new Error("System IAM role update batch did not succeed")
      }

      return "updated"
    } catch (caught) {
      if (isAbortedByGuard(caught, "system_read_authorization_changed", "causes")) {
        return "forbidden"
      }

      if (caught instanceof Error && caught.message.includes("integer overflow")) {
        return "forbidden"
      }

      if (isAbortedByGuard(caught)) {
        return "conflict"
      }

      if (isAbortedByGuard(caught, "role_grants_roles")) {
        return "role_grants_roles"
      }

      return caught instanceof Error ? caught : new Error("failed to update System IAM role")
    }
  }

  async delete(
    actorAccountId: AccountIdValue["value"],
    role: IamRoleEntity,
    auditStatements: ReadonlyArray<D1PreparedStatement>,
    guard?: D1PreparedStatement,
  ): Promise<SystemRoleMutation | Error> {
    if (role.kind === "managed") {
      return "managed_role"
    }

    try {
      const statements = [
        ...(guard ? [guard] : []),
        new SystemActorRoleGuardAdapter(this.c).prepare({
          actorAccountId,
          permissionKeys: role.permissionKeys,
          storedRoleId: role.id,
        }),
        toD1Statement(
          this.c.env.DB,
          sql`SELECT CASE WHEN EXISTS (
             SELECT 1 FROM system_role_bindings WHERE role_id = ${role.id}
           ) OR EXISTS (
             SELECT 1 FROM system_group_role_bindings WHERE role_id = ${role.id}
           ) THEN json_extract('', '$') ELSE 1 END AS ok`,
        ),
        toD1Statement(
          this.c.env.DB,
          sql`DELETE FROM system_iam_role_permissions WHERE role_id = ${role.id}`,
        ),
        toD1Statement(
          this.c.env.DB,
          sql`DELETE FROM system_iam_roles WHERE id = ${role.id} AND kind = 'custom'`,
        ),
        toD1Statement(
          this.c.env.DB,
          sql`SELECT CASE WHEN changes() = 1 THEN 1 ELSE abs(-9223372036854775808) END AS ok`,
        ),
        ...auditStatements,
        ...(guard ? [guard] : []),
      ]

      const executions = await this.c.env.DB.batch(statements)

      if (executions.length !== statements.length || executions.some((entry) => !entry.success)) {
        return new Error("System IAM role deletion batch did not succeed")
      }

      return "deleted"
    } catch (caught) {
      if (isAbortedByGuard(caught, "system_read_authorization_changed", "causes")) {
        return "forbidden"
      }

      if (caught instanceof Error && caught.message.includes("integer overflow")) {
        return "forbidden"
      }

      if (isAbortedByGuard(caught)) {
        return "role_in_use"
      }

      return caught instanceof Error ? caught : new Error("failed to delete System IAM role")
    }
  }

  private prepareAssignedAccountTokenGuard(roleId: IamRoleIdValue["value"]): D1PreparedStatement {
    return toD1Statement(
      this.c.env.DB,
      sql`SELECT CASE WHEN NOT EXISTS (
         SELECT 1
         FROM system_role_bindings binding
         INNER JOIN system_accounts account ON account.id = binding.account_id
         WHERE binding.role_id = ${roleId}
           AND binding.revoked_at IS NULL
           AND account.token_version >= 9007199254740991
       ) THEN 1 ELSE abs(-9223372036854775808) END AS ok`,
    )
  }

  /** ほかの人にロールを割り当てる権限を足す前に、どのグループにも付いていないことを確かめる。 */
  private prepareNoGroupGuard(roleId: IamRoleIdValue["value"]): D1PreparedStatement {
    return toD1Statement(
      this.c.env.DB,
      abortUnless({
        database: this.c.var.database,
        condition: sql`NOT EXISTS (SELECT 1 FROM system_group_role_bindings
          WHERE role_id = ${roleId} AND revoked_at IS NULL)`,
        reason: "role_grants_roles",
      }),
    )
  }

  private prepareLastRootGuard(): D1PreparedStatement {
    return new SystemLastRootGuardAdapter(this.c).prepare({})
  }

  private toRoles(rows: ReadonlyArray<RoleRow>): ReadonlyArray<IamRoleEntity> | Error {
    const partsById = new Map<string, RoleParts>()

    for (const row of rows) {
      if (typeof row.id !== "string") {
        return new Error("System IAM role identifier is invalid")
      }

      const existing = partsById.get(row.id)
      const parts = existing ?? { row, permissionKeys: new Set<string>() }

      if (typeof row.permission_key === "string") {
        parts.permissionKeys.add(row.permission_key)
      }

      partsById.set(row.id, parts)
    }

    const roles: Array<IamRoleEntity> = []

    for (const parts of partsById.values()) {
      const role = IamRoleEntity.create({
        id: parts.row.id,
        key: parts.row.key,
        kind: parts.row.kind,
        resourceType: parts.row.resource_type,
        name: parts.row.name,
        description: parts.row.description,
        permissionKeys: [...parts.permissionKeys].sort(),
        createdAt:
          typeof parts.row.created_at === "number"
            ? new Date(parts.row.created_at)
            : parts.row.created_at,
        updatedAt:
          typeof parts.row.updated_at === "number"
            ? new Date(parts.row.updated_at)
            : parts.row.updated_at,
      })

      if (role instanceof Error) {
        return role
      }

      roles.push(role)
    }

    return Object.freeze(roles)
  }
}
