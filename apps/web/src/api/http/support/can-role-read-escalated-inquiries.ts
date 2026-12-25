import type { Context } from "@open-base/core/lib/database/execution-context"
import { UnavailableError } from "@open-base/core/lib/errors"
import { ReadSystemRoles } from "@open-base/core/system/authorization/interface/queries/read-system-roles"

/** 引き上げ先に指定されたロールが、引き上げた事案を読めるか。無いロールは読めない。 */
export async function canRoleReadEscalatedInquiries(c: Context, roleKey: string) {
  const roles = await new ReadSystemRoles(c).execute()
  if (roles instanceof Error) {
    return new UnavailableError("role_directory_unavailable", undefined, { cause: roles })
  }
  return roles.some(
    (role) => role.key === roleKey && role.permissionKeys.includes("inquiry:escalated:read"),
  )
}
