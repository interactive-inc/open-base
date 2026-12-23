import type { EmployeeId } from "@open-base/core/company/kernel/domain/values/employee-id.value"
import { toSha256Hex } from "@open-base/core/lib/crypto/to-sha256-hex"
import type { PersonnelActionInputValue } from "@open-base/core/company/personnel/domain/values/personnel-action-input.value"
import { PersonnelRecordJsonValue } from "@open-base/core/company/personnel/domain/values/personnel-record-json.value"

export class FingerprintPersonnelActionService {
  /**
   * 人事発令入力のフィンガープリント。冪等性判定で申請内容の同一性を照合する純粋関数
   */
  fingerprint(
    employeeId: EmployeeId | `prospective:${string}`,
    input: PersonnelActionInputValue["action"],
    expectedCompanyRevision?: number,
  ): Promise<string> {
    return toSha256Hex(
      new PersonnelRecordJsonValue({
        record: {
          employeeId,
          input,
          ...(expectedCompanyRevision === undefined ? {} : { expectedCompanyRevision }),
        },
      }).text,
    )
  }
}
