import { ConflictError } from "@open-base/core/lib/errors"
import { sameJson } from "@open-base/core/lib/utils"
import type { CashBalanceChangeValue } from "@open-base/core/accounting/cash/domain/values/cash-balance-change.value"

type Props = Readonly<{ version: CashBalanceChangeValue }>

/** ある口座のある日の残高。口座と日は最初の版から変えない。取り消した残高には版を足さず、取消の版は額を変えない。 */
export class CashBalanceEntity {
  readonly version

  constructor(props: Props) {
    this.version = props.version
    Object.freeze(this)
  }

  static open(command: CashBalanceChangeValue) {
    return command.status === "recorded"
      ? new CashBalanceEntity({ version: command })
      : new ConflictError("invalid_cash_balance_transition")
  }

  get id() {
    return this.version.id
  }

  get revision() {
    return this.version.revision
  }

  /** 次の版。 */
  change(command: CashBalanceChangeValue) {
    if (this.version.status === "voided") {
      return new ConflictError("cash_balance_voided")
    }

    if (
      command.account_id !== this.version.account_id ||
      command.balance_on !== this.version.balance_on ||
      (command.status === "voided" &&
        !(
          command.amount_minor === this.version.amount_minor &&
          sameJson(command.verification, this.version.verification)
        ))
    ) {
      return new ConflictError("invalid_cash_balance_transition")
    }

    return new CashBalanceEntity({ version: command })
  }
}
