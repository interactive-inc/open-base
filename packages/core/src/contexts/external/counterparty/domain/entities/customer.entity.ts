import { ConflictError } from "@open-base/core/lib/errors"
import type { CustomerChangeValue } from "@open-base/core/external/counterparty/domain/values/customer-change.value"

type Props = Readonly<{ version: CustomerChangeValue }>

/** 取引先の版。主体と、一度明示した区分は変えず、一度明示した役割を無しに戻さない。 */
export class CustomerEntity {
  readonly version

  constructor(props: Props) {
    this.version = props.version
    Object.freeze(this)
  }

  /** 最初の版。 */
  static open(command: CustomerChangeValue) {
    if (command.expected_revision !== 0) {
      return new ConflictError("invalid_customer_transition")
    }

    return new CustomerEntity({ version: command })
  }

  get id() {
    return this.version.id
  }

  get revision() {
    return this.version.revision
  }

  /** 次の版。 */
  change(command: CustomerChangeValue) {
    if (command.id !== this.id || command.expected_revision !== this.revision) {
      return new ConflictError("invalid_customer_transition")
    }

    if (this.version.party_type && this.version.party_type !== command.party_type) {
      return new ConflictError("invalid_customer_transition")
    }

    if (this.version.relationships && !command.relationships) {
      return new ConflictError("invalid_customer_transition")
    }

    if (
      this.version.subject.type !== command.subject.type ||
      this.version.subject.id !== command.subject.id
    ) {
      return new ConflictError("invalid_customer_transition")
    }

    return new CustomerEntity({ version: command.carriedFrom(this.version) })
  }

  /** この版を足した依頼の再送か。省いた会社の番号と担当は、この版が引き継いだ値と比べる。 */
  isRecordOf(command: CustomerChangeValue) {
    return this.version.equals(command.carriedFrom(this.version))
  }

  /** 担当の従業員を新しく決めたか、替えたか。担当を外す版と、前の版のままの版では false。 */
  changesOwner(previous: CustomerEntity | null) {
    return (
      typeof this.version.owner_employee_id === "string" &&
      this.version.owner_employee_id !== previous?.version.owner_employee_id
    )
  }
}
