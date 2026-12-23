import { ConflictError } from "@open-base/core/lib/errors"
import type { OfferingChangeValue } from "@open-base/core/catalog/offering/domain/values/offering-change.value"

type Props = Readonly<{ version: OfferingChangeValue }>

/** 商品・サービスの版。物品かサービスかの種別は最初の版から変えない。 */
export class OfferingEntity {
  readonly version

  constructor(props: Props) {
    this.version = props.version
    Object.freeze(this)
  }

  /** 最初の版。 */
  static open(command: OfferingChangeValue) {
    if (command.expected_revision !== 0) {
      return new ConflictError("invalid_offering_transition")
    }

    return new OfferingEntity({ version: command })
  }

  get id() {
    return this.version.id
  }

  get revision() {
    return this.version.revision
  }

  /** 次の版。 */
  change(command: OfferingChangeValue) {
    if (
      command.id !== this.id ||
      command.expected_revision !== this.revision ||
      command.type !== this.version.type
    ) {
      return new ConflictError("invalid_offering_transition")
    }

    return new OfferingEntity({ version: command })
  }
}
