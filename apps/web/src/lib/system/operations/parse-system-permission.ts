import { PermissionValue } from "@open-base/core/system/authorization/domain/values/iam/permission.value"

export function parseSystemPermission(key: string) {
  return PermissionValue.from(key)
}
