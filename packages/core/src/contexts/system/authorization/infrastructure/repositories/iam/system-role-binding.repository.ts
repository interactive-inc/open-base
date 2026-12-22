import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import { accountChanges } from "@open-base/core/database/statements/system/identity/account-changes"
import { RoleBindingAssignmentService } from "@open-base/core/system/authorization/domain/services/role-binding-assignment.service"
import { SystemActorRoleGuardAdapter } from "@open-base/core/system/authorization/infrastructure/adapters/iam/system-actor-role-guard.adapter"
import { SystemLastRootGuardAdapter } from "@open-base/core/system/authorization/infrastructure/adapters/iam/system-last-root-guard.adapter"
import type { AccountId } from "@open-base/core/system/identity/lib/authentication/account-id"
import type { IamRoleEntity } from "@open-base/core/system/authorization/domain/entities/iam-role.entity"
import { RoleBindingEntity } from "@open-base/core/system/authorization/domain/entities/role-binding.entity"
import type { RoleBindingId } from "@open-base/core/system/authorization/lib/access/role-binding"

const roleBindingAssignmentService = new RoleBindingAssignmentService()

type BindingRow = Readonly<{
  id: unknown
  account_id: unknown
  role_id: unknown
  resource_type: unknown
  resource_id: unknown
  created_at: unknown
  revoked_at: unknown
}>

type SystemRoleBindingMutation =
  | "created"
  | "revoked"
  | "not_found"
  | "conflict"
  | "forbidden"
  | "last_root"

/** System AccountとRoleのglobalまたはopaque resource bindingを原子的に保存する。 */
export class SystemRoleBindingRepository {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async findMany(accountId: AccountId): Promise<ReadonlyArray<RoleBindingEntity> | Error> {
    try {
      const rows = await toD1Statement(
        this.c.env.DB,
        sql`SELECT id, account_id, role_id, resource_type, resource_id, created_at, revoked_at
         FROM system_role_bindings
         WHERE account_id = ${accountId}
         ORDER BY created_at, id`,
      ).all<BindingRow>()

      if (!rows.success) {
        return new Error("failed to list System role bindings")
      }

      const bindings: Array<RoleBindingEntity> = []

      for (const row of rows.results) {
        const binding = this.toBinding(row)

        if (binding instanceof Error) {
          return binding
        }

        bindings.push(binding)
      }

      return Object.freeze(bindings)
    } catch (caught) {
      return caught instanceof Error ? caught : new Error("failed to list System role bindings")
    }
  }

  async find(bindingId: RoleBindingId): Promise<RoleBindingEntity | null | Error> {
    try {
      const row = await toD1Statement(
        this.c.env.DB,
        sql`SELECT id, account_id, role_id, resource_type, resource_id, created_at, revoked_at
         FROM system_role_bindings
         WHERE id = ${bindingId}
         LIMIT 1`,
      ).first<BindingRow>()

      if (row === null) {
        return null
      }

      return this.toBinding(row)
    } catch (caught) {
      return caught instanceof Error ? caught : new Error("failed to read System role binding")
    }
  }

  async create(
    actorAccountId: AccountId,
    role: IamRoleEntity,
    binding: RoleBindingEntity,
    auditStatements: ReadonlyArray<D1PreparedStatement>,
  ): Promise<SystemRoleBindingMutation | Error> {
    if (roleBindingAssignmentService.isSelfAssignment(actorAccountId, binding.accountId)) {
      return "forbidden"
    }

    if (!role.acceptsBindingResource(binding.resource?.type ?? null)) {
      return "conflict"
    }

    try {
      const statements = [
        new SystemActorRoleGuardAdapter(this.c).prepare({
          actorAccountId,
          storedRoleId: role.id,
        }),
        toD1Statement(
          this.c.env.DB,
          sql`INSERT INTO system_role_bindings
             (id, account_id, role_id, resource_type, resource_id, created_at, revoked_at)
           SELECT ${binding.id}, ${binding.accountId}, ${binding.roleId}, ${binding.resource?.type ?? null}, ${binding.resource?.id ?? null}, ${binding.createdAt.getTime()}, NULL
           WHERE EXISTS (SELECT 1 FROM system_accounts WHERE id = ${binding.accountId})`,
        ),
        toD1Statement(
          this.c.env.DB,
          sql`SELECT CASE WHEN changes() = 1 THEN 1 ELSE json_extract('', '$') END AS ok`,
        ),
        toD1Statement(
          this.c.env.DB,
          accountChanges.incrementTokenVersion({
            accountId: binding.accountId,
            at: binding.createdAt.getTime(),
          }),
        ),
        toD1Statement(
          this.c.env.DB,
          sql`SELECT CASE WHEN changes() = 1 THEN 1 ELSE json_extract('', '$') END AS ok`,
        ),
        ...auditStatements,
      ]

      const executions = await this.c.env.DB.batch(statements)

      if (executions.length !== statements.length || executions.some((entry) => !entry.success)) {
        return new Error("System role binding creation batch did not succeed")
      }

      return "created"
    } catch (caught) {
      if (caught instanceof Error && caught.message.includes("integer overflow")) {
        return "forbidden"
      }

      if (
        caught instanceof Error &&
        (caught.message.includes("malformed JSON") ||
          caught.message.toLowerCase().includes("unique"))
      ) {
        return "conflict"
      }

      return caught instanceof Error ? caught : new Error("failed to create System role binding")
    }
  }

  async revoke(
    actorAccountId: AccountId,
    role: IamRoleEntity,
    binding: RoleBindingEntity,
    now: Date,
    auditStatements: ReadonlyArray<D1PreparedStatement>,
  ): Promise<SystemRoleBindingMutation | Error> {
    if (binding.revokedAt !== null) {
      return "not_found"
    }

    // 自分のbindingのrevokeは常に特権を失う方向なので、root残存数によらず拒否する。
    // createの自己付与拒否およびsetStatusの自己無効化拒否と判定順を揃える。
    if (actorAccountId === binding.accountId) {
      return "forbidden"
    }

    try {
      const statements = [
        new SystemActorRoleGuardAdapter(this.c).prepare({
          actorAccountId,
          storedRoleId: role.id,
        }),
        toD1Statement(
          this.c.env.DB,
          sql`UPDATE system_role_bindings
           SET revoked_at = ${now.getTime()}
           WHERE id = ${binding.id} AND revoked_at IS NULL AND created_at <= ${now.getTime()}`,
        ),
        toD1Statement(
          this.c.env.DB,
          sql`SELECT CASE WHEN changes() = 1 THEN 1 ELSE json_extract('', '$') END AS ok`,
        ),
        toD1Statement(
          this.c.env.DB,
          accountChanges.incrementTokenVersion({ accountId: binding.accountId, at: now.getTime() }),
        ),
        toD1Statement(
          this.c.env.DB,
          sql`SELECT CASE WHEN changes() = 1 THEN 1 ELSE json_extract('', '$') END AS ok`,
        ),
        this.prepareLastRootGuard(),
        ...auditStatements,
      ]

      const executions = await this.c.env.DB.batch(statements)

      if (executions.length !== statements.length || executions.some((entry) => !entry.success)) {
        return new Error("System role binding revocation batch did not succeed")
      }

      return "revoked"
    } catch (caught) {
      if (caught instanceof Error && caught.message.includes("integer overflow")) {
        return "forbidden"
      }

      if (caught instanceof Error && caught.message.includes("malformed JSON")) {
        const current = await this.find(binding.id)

        if (
          current === null ||
          (current instanceof RoleBindingEntity && current.revokedAt !== null)
        ) {
          return "not_found"
        }

        return "last_root"
      }

      return caught instanceof Error ? caught : new Error("failed to revoke System role binding")
    }
  }

  private prepareLastRootGuard(): D1PreparedStatement {
    return new SystemLastRootGuardAdapter(this.c).prepare({})
  }

  private toBinding(row: BindingRow): RoleBindingEntity | Error {
    if (
      (row.resource_type === null) !== (row.resource_id === null) ||
      (row.resource_type !== null && typeof row.resource_type !== "string") ||
      (row.resource_id !== null && typeof row.resource_id !== "string")
    ) {
      return new Error("System role binding resource is invalid")
    }

    return RoleBindingEntity.create({
      id: row.id,
      accountId: row.account_id,
      roleId: row.role_id,
      resource:
        row.resource_type === null || row.resource_id === null
          ? null
          : { type: row.resource_type, id: row.resource_id },
      createdAt: typeof row.created_at === "number" ? new Date(row.created_at) : row.created_at,
      revokedAt:
        row.revoked_at === null
          ? null
          : typeof row.revoked_at === "number"
            ? new Date(row.revoked_at)
            : row.revoked_at,
    })
  }
}
