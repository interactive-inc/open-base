import type { Context } from "@open-base/core/lib/database/execution-context"
import { ListUsableApplicationPermissions } from "@open-base/core/access/authorization/interface/queries/list-usable-application-permissions"
import {
  SystemIAMUnavailableError,
  SystemPermissionUnregisteredError,
} from "@/api/http/system/errors"

/** ロールに新しく入れるアプリの権限が、登録してあり、廃止していないことを確かめる。業務の権限は確かめない。 */
export async function requireRegisteredPermissions(
  context: Context,
  permissionKeys: ReadonlyArray<string>,
): Promise<void> {
  const requested = permissionKeys.filter((key) => key.startsWith("app:"))
  if (requested.length === 0) {
    return
  }
  const permissions = await new ListUsableApplicationPermissions(context).execute()
  if (permissions instanceof Error) {
    throw new SystemIAMUnavailableError()
  }
  const usable = new Set(permissions.map((permission) => permission.key))
  const unregistered = requested.filter((key) => !usable.has(key))
  if (unregistered.length > 0) {
    throw new SystemPermissionUnregisteredError(unregistered)
  }
}
