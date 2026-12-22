import { createContext } from "@open-base/core/lib/database/execution-context"
import { openSystemRoleCatalog } from "@/lib/system/operations/open-system-role-catalog"

export async function findUnknownCompanyApproverRoles(
  database: D1Database,
  roleKeys: ReadonlyArray<string>,
): Promise<ReadonlyArray<string> | Error> {
  const uniqueRoleKeys = [...new Set(roleKeys)]
  if (uniqueRoleKeys.length === 0) return []

  const roles = await openSystemRoleCatalog(createContext(database)).findMany()
  if (roles instanceof Error) return roles
  const existingKeys = new Set(roles.map((role) => role.key.replace(/^company:/u, "")))

  return uniqueRoleKeys.filter((roleKey) => existingKeys.has(roleKey) === false)
}
