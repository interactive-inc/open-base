import { ConflictError } from "@open-base/core/lib/errors"
import type { PriceListChangeValue } from "@open-base/core/catalog/offering/domain/values/price-list-change.value"

type Props = Readonly<{ version: PriceListChangeValue }>

/** 価格表の版。名前と、使うかどうかを直せる。 */
export class PriceListEntity {
  readonly version

  constructor(props: Props) {
    this.version = props.version
    Object.freeze(this)
  }

  /** 最初の版。 */
  static open(command: PriceListChangeValue) {
    if (command.expected_revision !== 0) {
      return new ConflictError("price_list_revision_conflict")
    }

    return new PriceListEntity({ version: command })
  }

  get id() {
    return this.version.id
  }

  get revision() {
    return this.version.revision
  }

  /** 次の版。 */
  change(command: PriceListChangeValue) {
    if (command.id !== this.id || command.expected_revision !== this.revision) {
      return new ConflictError("price_list_revision_conflict")
    }

    return new PriceListEntity({ version: command })
  }
}
