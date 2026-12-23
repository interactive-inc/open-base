import { ConflictError, type ApplicationError } from "@open-base/core/lib/errors"
import type { AlcoholDetectorChangeValue } from "@open-base/core/safety/driving/domain/values/alcohol-detector-change.value"
import { sameJson } from "@open-base/core/lib/utils"

type Props = Readonly<{
  id: string
  baseRevision: number
  label: string
  homeBase: string
  status: "in_use" | "retired"
  reason: string | null
}>

/** アルコール検知器の版。最初の版は使用中で理由を持たず、二つ目からの版は理由を持つ。使わなくなった検知器に版を足さない。 */
export class AlcoholDetectorEntity {
  readonly id
  readonly baseRevision
  readonly label
  readonly homeBase
  readonly status
  readonly reason

  private constructor(props: Props) {
    this.id = props.id
    this.baseRevision = props.baseRevision
    this.label = props.label
    this.homeBase = props.homeBase
    this.status = props.status
    this.reason = props.reason
    Object.freeze(this)
  }

  /** 確かめ終えた内容をそのまま持つ版。保存した版を読み戻すときにも使う。 */
  static from(command: AlcoholDetectorChangeValue): AlcoholDetectorEntity {
    return new AlcoholDetectorEntity({
      id: command.id,
      baseRevision: command.expected_revision,
      label: command.label,
      homeBase: command.home_base,
      status: command.status,
      reason: command.reason,
    })
  }

  /** 最初の版を記録する。 */
  static open(command: AlcoholDetectorChangeValue): AlcoholDetectorEntity | ApplicationError {
    return AlcoholDetectorEntity.advance(null, command)
  }

  /** この版の次の版を記録する。 */
  change(command: AlcoholDetectorChangeValue): AlcoholDetectorEntity | ApplicationError {
    return AlcoholDetectorEntity.advance(this, command)
  }

  /** この版の番号。 */
  get revision() {
    return this.baseRevision + 1
  }

  /** 同じ内容の要求か。冪等キーの再送を見分けるために使う。 */
  isSameAs(command: AlcoholDetectorChangeValue) {
    return sameJson(this, AlcoholDetectorEntity.from(command))
  }

  private static advance(
    previous: AlcoholDetectorEntity | null,
    command: AlcoholDetectorChangeValue,
  ): AlcoholDetectorEntity | ApplicationError {
    if (!previous && (command.status !== "in_use" || command.reason !== null)) {
      return new ConflictError("alcohol_detector_first_revision_invalid")
    }

    if (previous && command.reason === null) {
      return new ConflictError("alcohol_detector_reason_required")
    }

    if (previous?.status === "retired") {
      return new ConflictError("alcohol_detector_retired")
    }

    return AlcoholDetectorEntity.from(command)
  }
}
