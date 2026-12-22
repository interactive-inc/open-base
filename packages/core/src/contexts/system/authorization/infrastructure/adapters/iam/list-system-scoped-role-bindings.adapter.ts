import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import { RoleBindingEntity } from "@open-base/core/system/authorization/domain/entities/role-binding.entity"

export type SystemScopedRoleBinding = Readonly<{
  id: string
  accountId: string
  roleId: string
  resourceId: string
  createdAt: Date
  permissionKeys: ReadonlyArray<string>
}>

type Row = Readonly<{
  id: unknown
  account_id: unknown
  role_id: unknown
  resource_type: unknown
  resource_id: unknown
  created_at: unknown
  permission_key: unknown
}>

/** Systemのbinding/role表を、他context用の安定した読み取り結果へ変換する。 */
export class ListSystemScopedRoleBindingsAdapter {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async list(
    input: Readonly<{
      resourceType: string
      resourceId: string
      accountId?: string
      at: Date
    }>,
  ): Promise<ReadonlyArray<SystemScopedRoleBinding> | Error> {
    try {
      const result = await toD1Statement(
        this.c.env.DB,
        sql`SELECT binding.id, binding.account_id, binding.role_id,
                binding.resource_type, binding.resource_id, binding.created_at,
                permission.permission_key
         FROM system_role_bindings binding
         LEFT JOIN system_iam_role_permissions permission ON permission.role_id = binding.role_id
         WHERE binding.resource_type = ${input.resourceType} AND binding.resource_id = ${input.resourceId}
           AND binding.revoked_at IS NULL AND binding.created_at <= ${input.at.getTime()}
           AND (${input.accountId ?? null} IS NULL OR binding.account_id = ${input.accountId ?? null})
         ORDER BY binding.created_at, binding.id, permission.permission_key`,
      ).all<Row>()

      if (!result.success) {
        return new Error("failed to list System scoped role bindings")
      }

      const values = new Map<string, { binding: RoleBindingEntity; permissionKeys: Set<string> }>()

      for (const row of result.results) {
        const binding = RoleBindingEntity.create({
          id: row.id,
          accountId: row.account_id,
          roleId: row.role_id,
          resource: { type: row.resource_type, id: row.resource_id },
          createdAt: typeof row.created_at === "number" ? new Date(row.created_at) : row.created_at,
          revokedAt: null,
        })

        if (binding instanceof Error) {
          return binding
        }

        const existing = values.get(binding.id)

        if (
          existing !== undefined &&
          (existing.binding.accountId !== binding.accountId ||
            existing.binding.roleId !== binding.roleId ||
            existing.binding.resource?.type !== binding.resource?.type ||
            existing.binding.resource?.id !== binding.resource?.id)
        ) {
          return new Error("inconsistent System role binding rows")
        }

        const entry = existing ?? { binding, permissionKeys: new Set<string>() }

        if (row.permission_key !== null) {
          if (typeof row.permission_key !== "string") {
            return new Error("invalid System role permission")
          }

          entry.permissionKeys.add(row.permission_key)
        }

        values.set(binding.id, entry)
      }

      return Object.freeze(
        [...values.values()].map((item) =>
          Object.freeze({
            id: item.binding.id,
            accountId: item.binding.accountId,
            roleId: item.binding.roleId,
            resourceId: item.binding.resource?.id ?? input.resourceId,
            createdAt: item.binding.createdAt,
            permissionKeys: Object.freeze([...item.permissionKeys].sort()),
          }),
        ),
      )
    } catch (caught) {
      return caught instanceof Error
        ? caught
        : new Error("failed to list System scoped role bindings")
    }
  }
}
