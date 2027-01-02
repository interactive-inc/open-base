import { ConflictError, NotFoundError, type ApplicationError } from "@open-base/core/lib/errors"

/** 追記だけの記録のうち、訂正を確かめるのに使う項目。 */
type Correctable = Readonly<{ incidentId: string; kind: string; correctsId: string | null }>

type Correction = Readonly<{
  /** 訂正する記録。訂正でなければ null、見つからなければ undefined。 */
  corrected: Correctable | null | undefined
  /** 訂正する記録を、すでに別の記録が訂正しているか。 */
  alreadyCorrected: boolean
}>

export class CheckIncidentCorrectionService {
  /**
   * 追記だけの記録の訂正。同じ事故の同じ種類の記録を一度だけ指し、元の記録は残す。訂正でなければ何も確かめない。
   */
  checkIncidentCorrection(next: Correctable, correction: Correction): ApplicationError | null {
    if (next.correctsId === null) {
      return null
    }

    if (!correction.corrected || correction.corrected.incidentId !== next.incidentId) {
      return new NotFoundError("incident_correction_not_found")
    }

    if (correction.corrected.kind !== next.kind) {
      return new ConflictError("incident_correction_kind_mismatch")
    }

    if (correction.alreadyCorrected) {
      return new ConflictError("incident_already_corrected")
    }

    return null
  }
}
