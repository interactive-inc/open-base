import { z } from "zod"
import { sameJson } from "@open-base/core/lib/utils"

type Props = Readonly<{
  id: string
  expected_revision: number
  name: string
  outcome: "open" | "won" | "lost"
  probability: number
  position: number
  status: "active" | "inactive"
  reason?: string | undefined
}>

const schema = z
  .strictObject({
    id: z.uuid().lowercase(),
    expected_revision: z.number().int().min(0).max(2147483646),
    /** 段階の名前。一覧と見通しの一行に並べて読むため、200字までにする。 */
    name: z.string().trim().min(1).max(200),
    /** 終わりの種類。`open` は進行中、`won` は受注、`lost` は失注。 */
    outcome: z.enum(["open", "won", "lost"]),
    /** 受注に至ると見込む割合。整数の百分率。 */
    probability: z.number().int().min(0).max(100),
    /** 並び順。小さい順に並べ、同じ数なら識別子の順にする。入れ替えるときに空きの番号を使わずに済む。 */
    position: z.number().int().nonnegative(),
    /** `inactive` は、新しく商談を移せない段階。 */
    status: z.enum(["active", "inactive"]),
    /** 理由。省ける。版の履歴に並べて読むため、1000字までにする。 */
    reason: z.string().trim().min(1).max(1000).optional(),
  })
  .refine(
    (item) => item.outcome !== "won" || item.probability === 100,
    "a won stage has a probability of 100",
  )
  .refine(
    (item) => item.outcome !== "lost" || item.probability === 0,
    "a lost stage has a probability of 0",
  )

/** 会社が決める商談の段階の一つの版。受注の段階の確度は100、失注の段階の確度は0になる。 */
export class OpportunityStageChangeValue {
  readonly id
  readonly expected_revision
  readonly name
  readonly outcome
  readonly probability
  readonly position
  readonly status
  readonly reason

  constructor(props: Props) {
    const value = schema.parse(props)

    this.id = value.id
    this.expected_revision = value.expected_revision
    this.name = value.name
    this.outcome = value.outcome
    this.probability = value.probability
    this.position = value.position
    this.status = value.status
    this.reason = value.reason
    Object.freeze(this)
  }

  /** この版を足した後の版の番号。 */
  get revision() {
    return this.expected_revision + 1
  }

  /** 項目が全て同じか。同じ依頼の再送を見分ける。 */
  equals(other: OpportunityStageChangeValue) {
    return sameJson(this, other)
  }
}
