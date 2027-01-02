import { z } from "zod"
import { sameJson } from "@open-base/core/lib/utils"

type Props = Readonly<{
  id: string
  expected_revision: number
  affiliation_id: string
  role: "drafter" | "approver" | "influencer" | "user"
  evidence: "document" | "meeting" | "other" | "business_card" | "self_reported" | "inferred"
  checked_on: string
  status: "active" | "retracted"
  reason?: string | undefined
}>

const id = z.uuid().lowercase()
const revision = z.number().int().min(0).max(2147483646)
const date = z.iso.date().refine((value) => value >= "1900-01-01", "date out of range")

/** 理由。省ける。書いたときは版に残す。 */
const reason = z.string().trim().min(1).max(3000).optional()

const schema = z.strictObject({
  id,
  expected_revision: revision,
  affiliation_id: id,
  role: z.enum(["drafter", "approver", "influencer", "user"]),
  evidence: z.enum(["business_card", "self_reported", "inferred", "meeting", "document", "other"]),
  checked_on: date,
  status: z.enum(["active", "retracted"]),
  reason,
})

/** 所属に付けた決裁の流れでの役割に足す一つの版。自社が把握した情報として、根拠と確かめた日を持つ。 */
export class AffiliationRoleChangeValue {
  readonly id
  readonly expected_revision
  readonly affiliation_id
  readonly role
  readonly evidence
  readonly checked_on
  readonly status
  readonly reason

  constructor(props: Props) {
    const value = schema.parse(props)

    this.id = value.id
    this.expected_revision = value.expected_revision
    this.affiliation_id = value.affiliation_id
    this.role = value.role
    this.evidence = value.evidence
    this.checked_on = value.checked_on
    this.status = value.status
    this.reason = value.reason
    Object.freeze(this)
  }

  /** この版を足した後の版の番号。 */
  get revision() {
    return this.expected_revision + 1
  }

  /** 項目が全て同じか。同じ依頼の再送を見分ける。 */
  equals(other: AffiliationRoleChangeValue) {
    return sameJson(this, other)
  }
}
