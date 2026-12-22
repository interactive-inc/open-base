import { CompanyPermission } from "@open-base/core/company/workforce/lib/iam/company-permission"
import { PermissionValue } from "@open-base/core/system/authorization/domain/values/iam/permission.value"
import { SystemPermission } from "@open-base/core/system/authorization/lib/access/system-permission"

export class EmployeeAttributeWriteService {
  /** SystemとCompanyの権限を横断し、機微な労務属性を書き込めるか判定する。 */
  canWriteEmployeeAttributes(permissions: ReadonlySet<string>): boolean {
    return PermissionValue.hasAny(
      permissions,
      SystemPermission.SYSTEM_ADMIN,
      CompanyPermission.EMPLOYEE_WRITE,
      CompanyPermission.EMPLOYEE_WRITE_ATTRIBUTES,
    )
  }
}
