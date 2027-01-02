import { ConflictError } from "@open-base/core/lib/errors"
import type { LaborRateChangeValue } from "@open-base/core/profitability/profitability/domain/values/labor-rate-change.value"

type Props = Readonly<{ version: LaborRateChangeValue }>

/** 標準の時間単価。案件は最初の版から変えず、取り消した単価には版を足さない。 */
export class LaborRateEntity {
  readonly version

  constructor(props: Props) {
    this.version = props.version
    Object.freeze(this)
  }

  static open(command: LaborRateChangeValue) {
    return command.status === "active"
      ? new LaborRateEntity({ version: command })
      : new ConflictError("invalid_labor_rate_transition")
  }

  get id() {
    return this.version.id
  }

  get revision() {
    return this.version.revision
  }

  /** 次の版。 */
  change(command: LaborRateChangeValue) {
    return this.version.status === "withdrawn" || command.project_id !== this.version.project_id
      ? new ConflictError("invalid_labor_rate_transition")
      : new LaborRateEntity({ version: command })
  }
}
