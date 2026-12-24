import type { EmployeeId } from "@open-base/core/company/kernel/domain/values/employee-id.value"
import { toSha256Hex } from "@open-base/core/lib/crypto/to-sha256-hex"
import { PersonnelActionInputValue } from "@open-base/core/company/personnel/domain/values/personnel-action-input.value"
import { PersonnelRecordJsonValue } from "@open-base/core/company/personnel/domain/values/personnel-record-json.value"

type Props = Readonly<{
  /** 対象の従業員。入社の発令は、まだ従業員がいないので社員番号で表す。 */
  employee: EmployeeId | `prospective:${string}`
  action: PersonnelActionInputValue["action"]
  /** 発令した人が確かめた、会社、従業員、組織の版。 */
  expected: Readonly<{ company?: number; employee: number; organization: number | null }>
}>

/** 確定した人事発令の指紋。同じ冪等キーの要求が、同じ発令の再送かを見分ける。 */
export class FingerprintPersonnelActionService {
  fingerprint(props: Props): Promise<string> {
    return toSha256Hex(
      new PersonnelRecordJsonValue({
        record: {
          employee: props.employee,
          action: new PersonnelActionInputValue({ action: props.action }).declared,
          expected: props.expected,
        },
      }).text,
    )
  }
}
