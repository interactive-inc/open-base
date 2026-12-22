import { sql } from "drizzle-orm"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import { roleBindingIdSchema } from "@open-base/core/system/authorization/lib/access/role-binding"

/** Role割当が保持するSystem permissionを読む。割当不在時は空集合を返す。 */
export async function readSystemRoleBindingGrants(
  database: D1Database,
  bindingId: string,
): Promise<ReadonlyArray<string> | Error> {
  const parsed = roleBindingIdSchema.safeParse(bindingId)
  if (!parsed.success) {
    return []
  }
  try {
    const rows = await toD1Statement(
      database,
      sql`SELECT grants.permission_key
         FROM system_role_bindings AS binding
         LEFT JOIN system_iam_role_permissions AS grants ON grants.role_id = binding.role_id
         WHERE binding.id = ${parsed.data} ORDER BY grants.permission_key`,
    ).all<{ permission_key: string | null }>()
    const permissionKeys: string[] = []
    for (const row of rows.results) {
      if (row.permission_key === null) {
        continue
      }
      if (row.permission_key.length < 3 || row.permission_key.length > 100) {
        return new Error("Invalid System Role binding permission")
      }
      permissionKeys.push(row.permission_key)
    }
    return permissionKeys
  } catch (cause) {
    return cause instanceof Error ? cause : new Error("System Role binding grants lookup failed")
  }
}
