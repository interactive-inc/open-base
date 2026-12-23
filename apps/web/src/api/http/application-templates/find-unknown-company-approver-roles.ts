import { createContext } from "@open-base/core/lib/database/create-context"
import { ReadSystemRoles } from "@open-base/core/system/authorization/interface/queries/read-system-roles"

export async function findUnknownCompanyApproverRoles(
  database: D1Database,
  roleKeys: ReadonlyArray<string>,
): Promise<ReadonlyArray<string> | Error> {
  const uniqueRoleKeys = [...new Set(roleKeys)]
  if (uniqueRoleKeys.length === 0) {
    return []
  }

  const roles = await new ReadSystemRoles(createContext(database)).execute()
  if (roles instanceof Error) {
    return roles
  }
  const existingKeys = new Set(roles.map((role) => role.key.replace(/^company:/u, "")))

  return uniqueRoleKeys.filter((roleKey) => existingKeys.has(roleKey) === false)
}
