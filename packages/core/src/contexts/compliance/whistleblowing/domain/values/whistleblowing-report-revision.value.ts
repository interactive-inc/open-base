import { z } from "zod"
import { whistleblowingFieldsRules } from "@open-base/core/compliance/whistleblowing/lib/whistleblowing-fields-rules"

/** 通報者から見える状態。受付、調査中、終了。 */
const WHISTLEBLOWING_STATUSES = ["received", "investigating", "closed"] as const

/**
 * 終えた事情。是正した、違反が見つからなかった、調査しなかった、その他。担当者が決めたことを記録し、
 * 調査の結論や違反の有無を判定しない。
 */
const WHISTLEBLOWING_OUTCOMES = [
  "corrected",
  "no_violation_found",
  "not_investigated",
  "other",
] as const

/**
 * 担当者が足す通報の版。記録の識別子は通報の識別子。受け付けた直後は版が無く状態は受付で、版は調査中か終了を
 * 記録する。終了には終えた事情が要り、それ以外では持たない。どの版にも理由が要る。
 */
const schema = z
  .strictObject({
    id: whistleblowingFieldsRules.id,
    expected_revision: whistleblowingFieldsRules.revision,
    status: z.enum(["investigating", "closed"]),
    outcome: z.enum(WHISTLEBLOWING_OUTCOMES).nullable(),
    reason: whistleblowingFieldsRules.text(3000),
  })
  .refine((value) => (value.status === "closed") === (value.outcome !== null), {
    message: "outcome only when closed",
    path: ["outcome"],
  })

export type WhistleblowingStatus =
  (typeof WhistleblowingReportRevisionValue.WHISTLEBLOWING_STATUSES)[number]

type Props = Readonly<{
  id: string
  expected_revision: number
  status: "investigating" | "closed"
  outcome: "other" | "corrected" | "no_violation_found" | "not_investigated" | null
  reason: string
}>

export class WhistleblowingReportRevisionValue {
  static readonly WHISTLEBLOWING_STATUSES = WHISTLEBLOWING_STATUSES
  readonly id
  readonly expected_revision
  readonly status
  readonly outcome
  readonly reason

  constructor(props: Props) {
    const value = schema.parse(props)

    this.id = value.id
    this.expected_revision = value.expected_revision
    this.status = value.status
    this.outcome = value.outcome
    this.reason = value.reason
    Object.freeze(this)
  }
}
