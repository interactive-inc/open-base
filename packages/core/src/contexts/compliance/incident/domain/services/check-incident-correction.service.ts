export type IncidentCorrectionFailure =
  | "incident_correction_not_found"
  | "incident_correction_kind_mismatch"
  | "incident_already_corrected"

/** 訂正する記録を読んだ結果。 */
export type IncidentCorrection<T> = Readonly<{
  /** 訂正する記録。訂正でなければ null、見つからなければ undefined。 */
  corrected: T | null | undefined
  /** 訂正する記録を、すでに別の記録が訂正しているか。 */
  alreadyCorrected: boolean
}>

export class CheckIncidentCorrectionService {
  /**
   * 追記だけの記録の訂正。同じ事故の同じ種類の記録を一度だけ指し、元の記録は残す。訂正でなければ何も確かめない。
   */
  checkIncidentCorrection<T extends { incident_id: string; kind: string }>(
    next: T & { corrects_id: string | null },
    correction: IncidentCorrection<T>,
  ): IncidentCorrectionFailure | null {
    if (next.corrects_id === null) return null
    const corrected = correction.corrected
    if (!corrected || corrected.incident_id !== next.incident_id)
      return "incident_correction_not_found"
    if (corrected.kind !== next.kind) return "incident_correction_kind_mismatch"
    if (correction.alreadyCorrected) return "incident_already_corrected"
    return null
  }
}
