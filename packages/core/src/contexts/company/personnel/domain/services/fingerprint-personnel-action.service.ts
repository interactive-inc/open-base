import type { PersonnelActionInput } from "@open-base/core/company/personnel/lib/lifecycle-types"
import type { EmployeeId } from "@open-base/core/company/kernel/lib/workforce-id"
import { lifecycleSha256 } from "@open-base/core/company/workforce/lib/lifecycle-digest"
import { stableLifecycleJson } from "@open-base/core/company/personnel/lib/lifecycle-json"

export class FingerprintPersonnelActionService {
  /**
   * 人事発令入力のフィンガープリント。冪等性判定で申請内容の同一性を照合する純粋関数
   */
  fingerprint(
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
}
