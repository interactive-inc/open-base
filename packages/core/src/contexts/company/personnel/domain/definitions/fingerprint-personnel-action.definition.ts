import type { PersonnelActionInput } from "@open-base/core/company/personnel/domain/definitions/lifecycle-types.definition"
import type { EmployeeId } from "@open-base/core/company/kernel/domain/definitions/workforce-id.definition"
import { lifecycleSha256 } from "@open-base/core/company/workforce/domain/definitions/lifecycle-sha256.definition"
import { stableLifecycleJson } from "@open-base/core/company/personnel/domain/definitions/stable-lifecycle-json.definition"

/**
 * 人事発令入力のフィンガープリント。冪等性判定で申請内容の同一性を照合する純粋関数
 */
export function fingerprintPersonnelAction(
  employeeId: EmployeeId | `prospective:${string}`,
  input: PersonnelActionInput,
  expectedCompanyRevision?: number,
): Promise<string> {
  return lifecycleSha256(
    stableLifecycleJson({
      employeeId,
      input,
      ...(expectedCompanyRevision === undefined ? {} : { expectedCompanyRevision }),
    }),
  )
}
