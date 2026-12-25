import { ConflictError } from "@open-base/core/lib/errors"
import type { BankAccountChangeValue } from "@open-base/core/external/bank-account/domain/values/bank-account-change.value"

type Props = Readonly<{ version: BankAccountChangeValue }>

/** 取引先の口座の版。持ち主の取引先は最初の版から変えない。使わない口座は、誤って閉じたときに使用中へ戻せる。 */
export class BankAccountEntity {
  readonly version

  constructor(props: Props) {
    this.version = props.version
    Object.freeze(this)
  }

  /** 最初の版。 */
  static open(command: BankAccountChangeValue) {
    return command.expected_revision === 0
      ? new BankAccountEntity({ version: command.carriedFrom(null) })
      : new ConflictError("bank_account_revision_conflict")
  }

  get id() {
    return this.version.id
  }

  get revision() {
    return this.version.revision
  }

  /** 次の版。 */
  change(command: BankAccountChangeValue) {
    if (command.expected_revision !== this.revision) {
      return new ConflictError("bank_account_revision_conflict")
    }

    if (command.counterparty_id !== this.version.counterparty_id) {
      return new ConflictError("bank_account_counterparty_fixed")
    }

    return new BankAccountEntity({ version: command.carriedFrom(this.version) })
  }

  /** この版を足した依頼の再送か。省いた名義の読みは、この版が引き継いだ読みと比べる。 */
  isRecordOf(command: BankAccountChangeValue) {
    return this.version.equals(command.carriedFrom(this.version))
  }
}
