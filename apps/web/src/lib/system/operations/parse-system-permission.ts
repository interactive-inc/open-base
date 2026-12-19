import { PermissionValue } from "@/contexts/system/authorization/domain/values/iam/permission.value"

export function parseSystemPermission(key: string) {
  return PermissionValue.from(key)
}
