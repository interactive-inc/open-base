import { ConflictError } from "@open-base/core/lib/errors"
import { sameJson } from "@open-base/core/lib/utils"
import type { PayrollResultChangeValue } from "@open-base/core/accounting/payroll/domain/values/payroll-result-change.value"

type Props = Readonly<{ version: PayrollResultChangeValue }>

/**
 * 一人の一回の支払の結果。従業員、種類、期間は最初の版から変えない。取り消した結果には版を足さず、取消の版は額を変えない。
 */
export class PayrollResultEntity {
  readonly version

  constructor(props: Props) {
    this.version = props.version
    Object.freeze(this)
  }

  static open(command: PayrollResultChangeValue) {
    return command.status === "recorded"
      ? new PayrollResultEntity({ version: command })
      : new ConflictError("invalid_payroll_result_transition")
  }

  get id() {
    return this.version.id
  }

  get revision() {
    return this.version.revision
  }

  /** 次の版。 */
  change(command: PayrollResultChangeValue) {
    if (this.version.status === "voided") {
      return new ConflictError("payroll_result_voided")
    }

    if (
      command.employee_id !== this.version.employee_id ||
      command.kind !== this.version.kind ||
      !sameJson(command.period, this.version.period) ||
      (command.status === "voided" &&
        !sameJson(
          { ...command, expected_revision: 0, status: "recorded", reason: "" },
          { ...this.version, expected_revision: 0, status: "recorded", reason: "" },
        ))
    ) {
      return new ConflictError("invalid_payroll_result_transition")
    }

    return new PayrollResultEntity({ version: command })
  }
}
