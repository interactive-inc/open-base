import { ConflictError, type ApplicationError } from "@open-base/core/lib/errors"
import { AlcoholDetectorChangeValue } from "@open-base/core/safety/driving/domain/values/alcohol-detector-change.value"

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

  static change(
    previous: AlcoholDetectorChangeValue | null,
    input: AlcoholDetectorChangeValue,
  ): AlcoholDetectorEntity | ApplicationError {
    const next = new AlcoholDetectorChangeValue(input)

    if (!previous && (next.status !== "in_use" || next.reason !== null)) {
      return new ConflictError("alcohol_detector_first_revision_invalid")
    }

    if (previous && next.reason === null) {
      return new ConflictError("alcohol_detector_reason_required")
    }

    if (previous?.status === "retired") {
      return new ConflictError("alcohol_detector_retired")
    }

    return new AlcoholDetectorEntity({
      id: next.id,
      baseRevision: next.expected_revision,
      label: next.label,
      homeBase: next.home_base,
      status: next.status,
      reason: next.reason,
    })
  }
}
