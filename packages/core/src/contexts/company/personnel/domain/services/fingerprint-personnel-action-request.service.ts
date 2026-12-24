import type { EmployeeId } from "@open-base/core/company/kernel/domain/values/employee-id.value"
import { toSha256Hex } from "@open-base/core/lib/crypto/to-sha256-hex"
import type { PersonnelActionInputValue } from "@open-base/core/company/personnel/domain/values/personnel-action-input.value"
import { PersonnelRecordJsonValue } from "@open-base/core/company/personnel/domain/values/personnel-record-json.value"

type Props = Readonly<{
  /** 対象の従業員。入社の申請は、まだ従業員がいないので社員番号で表す。 */
  employeeId: EmployeeId | `prospective:${string}`
  action: PersonnelActionInputValue["action"]
  expectedCompanyRevision: number | null
}>

/** 人事変更の申請の指紋。申請の行に残した値と照らすので、式を変えると承認を待つ申請を実行できなくなる。 */
export class FingerprintPersonnelActionRequestService {
  fingerprint(props: Props): Promise<string> {
    return toSha256Hex(
      new PersonnelRecordJsonValue({
        record: {
          employeeId: props.employeeId,
          input: props.action,
          ...(props.expectedCompanyRevision === null
            ? {}
            : { expectedCompanyRevision: props.expectedCompanyRevision }),
        },
      }).text,
    )
  }
}
