import { ConflictError } from "@open-base/core/lib/errors"
import type { CashAccountChangeValue } from "@open-base/core/accounting/cash/domain/values/cash-account-change.value"

type Props = Readonly<{ version: CashAccountChangeValue }>

/** 自社がお金を置く所。種類と通貨は、記録した残高と入出金の意味を変えるので、最初の版から変えない。 */
export class CashAccountEntity {
  readonly version

  constructor(props: Props) {
    this.version = props.version
    Object.freeze(this)
  }

  static open(command: CashAccountChangeValue) {
    return command.status === "active"
      ? new CashAccountEntity({ version: command })
      : new ConflictError("invalid_cash_account_transition")
  }

  get id() {
    return this.version.id
  }

  get revision() {
    return this.version.revision
  }

  /** 残高と入出金を新しく書けるか。 */
  get isOpen() {
    return this.version.status === "active"
  }

  /** 次の版。閉じた口座を、誤りだったとして使用中に戻せる。 */
  change(command: CashAccountChangeValue) {
    return command.kind === this.version.kind && command.currency === this.version.currency
      ? new CashAccountEntity({ version: command })
      : new ConflictError("invalid_cash_account_transition")
  }
}
