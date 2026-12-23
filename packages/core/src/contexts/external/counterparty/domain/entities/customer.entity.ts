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

    return new CustomerEntity({ version: command })
  }
}
