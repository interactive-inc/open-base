import { z } from "zod"

type Props = Readonly<{ candidate_id: string; basis: "retention_expired" | "candidate_request" }>

export class ErasureChangeValue {
  readonly candidate_id
  readonly basis

  constructor(props: Props) {
    const value = ErasureChangeValue.schema.parse(props)

    this.candidate_id = value.candidate_id
    this.basis = value.basis
    Object.freeze(this)
  }

  /**
   * 候補者の消去の依頼。`retention_expired` は求人ごとに定めた期限を過ぎた候補者、
   * `candidate_request` は本人の求めで期限の前に消す候補者。理由は自由記述にせず、この区分で残す。
   */
  static readonly schema = z.strictObject({
    candidate_id: z.uuid().lowercase(),
    basis: z.enum(["retention_expired", "candidate_request"]),
  })
}
