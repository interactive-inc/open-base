import { SystemPermission } from "@open-base/core/system/authorization/lib/access/system-permission"

/** System機能の認可とRole作成に使う権限語彙を読む。 */
export function readSystemPermissionCatalog() {
  return SystemPermission
}
