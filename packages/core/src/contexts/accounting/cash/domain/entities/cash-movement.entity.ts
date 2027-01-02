import { ConflictError } from "@open-base/core/lib/errors"
import type { CashMovementChangeValue } from "@open-base/core/accounting/cash/domain/values/cash-movement-change.value"

type Props = Readonly<{ version: CashMovementChangeValue }>

/** 口座の一回の入金か出金。口座は最初の版から変えない。取り消した入出金には版を足さず、取消の版は中身を変えない。 */
export class CashMovementEntity {
  readonly version

  constructor(props: Props) {
    this.version = props.version
    Object.freeze(this)
  }

  static open(command: CashMovementChangeValue) {
    return command.status === "recorded"
      ? new CashMovementEntity({ version: command })
      : new ConflictError("invalid_cash_movement_transition")
  }

  get id() {
    return this.version.id
  }

  get revision() {
    return this.version.revision
  }

  /** 次の版。 */
  change(command: CashMovementChangeValue) {
    if (this.version.status === "voided") {
      return new ConflictError("cash_movement_voided")
    }

    if (
      command.account_id !== this.version.account_id ||
      (command.status === "voided" &&
        !(
          command.moved_on === this.version.moved_on &&
          command.amount_minor === this.version.amount_minor &&
          command.description === this.version.description &&
          command.payment_request_id === this.version.payment_request_id
        ))
    ) {
      return new ConflictError("invalid_cash_movement_transition")
    }

    return new CashMovementEntity({ version: command })
  }
}
