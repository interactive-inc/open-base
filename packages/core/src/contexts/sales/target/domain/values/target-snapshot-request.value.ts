import { sameJson } from "@open-base/core/lib/utils"
import { z } from "zod"

type Props = Readonly<{
  id: string
  target_id: string
  target_revision: number
  reason?: string | undefined
}>

const id = z.uuid().lowercase()

const schema = z.strictObject({
  id,
  target_id: id,
  target_revision: z.number().int().min(1).max(2147483647),
  /** 理由。省ける。書いたときは版に残す。 */
  reason: z.string().trim().min(1).max(1000).optional(),
})

/** 見込みの写しを取る指示。写す目標の最新の版を指定し、古い版を前提にした写しは競合として拒否する。 */
export class TargetSnapshotRequestValue {
  readonly id
  readonly target_id
  readonly target_revision
  readonly reason

  constructor(props: Props) {
    const value = schema.parse(props)

    this.id = value.id
    this.target_id = value.target_id
    this.target_revision = value.target_revision
    this.reason = value.reason
    Object.freeze(this)
  }

  /** 項目が全て同じか。同じ指示の再送を見分ける。 */
  equals(other: TargetSnapshotRequestValue) {
    return sameJson(this, other)
  }
}
