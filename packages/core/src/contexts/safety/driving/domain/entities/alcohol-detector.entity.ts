import {
  alcoholDetectorSchema,
  type AlcoholDetector,
} from "@open-base/core/safety/driving/domain/driving-command"

export type AlcoholDetectorFailure =
  | "alcohol_detector_first_revision_invalid"
  | "alcohol_detector_reason_required"
  | "alcohol_detector_retired"

/** アルコール検知器の版。最初の版は使用中で理由を持たず、二つ目からの版は理由を持つ。使わなくなった検知器に版を足さない。 */
export class AlcoholDetectorEntity {
  private constructor(readonly snapshot: Readonly<AlcoholDetector>) {
    Object.freeze(this)
  }

  static change(
    previous: AlcoholDetector | null,
    input: AlcoholDetector,
  ): AlcoholDetectorEntity | AlcoholDetectorFailure {
    const next = Object.freeze(alcoholDetectorSchema.parse(input))
    if (!previous && (next.status !== "in_use" || next.reason !== null))
      return "alcohol_detector_first_revision_invalid"
    if (previous && next.reason === null) return "alcohol_detector_reason_required"
    if (previous?.status === "retired") return "alcohol_detector_retired"
    return new AlcoholDetectorEntity(next)
  }
}
