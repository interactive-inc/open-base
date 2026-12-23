import type { ShareholderMovementValue } from "@open-base/core/governance/shareholder/domain/values/shareholder-movement.value"

type Props = Readonly<{
  /** 利用者が送った異動。 */
  version: ShareholderMovementValue
}>

/**
 * 名簿に記録した株式の異動。版を足さず、誤りは逆の異動で直す。持株と種類の合計は名簿の全体で確かめるので、記録は
 * `ShareholderRegisterEntity.record` が作る。譲渡の承認や名義書換の可否は判定せず、決めたことの記録だけを持つ。
 */
export class ShareholderMovementEntity {
  readonly version

  constructor(props: Props) {
    this.version = props.version
    Object.freeze(this)
  }

  get id() {
    return this.version.id
  }

  get revision() {
    return this.version.revision
  }
}
