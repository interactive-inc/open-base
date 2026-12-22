import { z } from "zod"
import { whistleblowingFieldsRules } from "@open-base/core/compliance/whistleblowing/lib/whistleblowing-fields-rules"

export type WhistleblowingEntry = Props

type Props = Readonly<{
  id: string
  expected_revision: 0
  report_id: string
  kind: "investigation" | "corrective_measure" | "reporter_notice"
  occurred_on: string
  body: string
  corrects_id: string | null
}>

export class WhistleblowingEntryValue {
  readonly id
  readonly expected_revision
  readonly report_id
  readonly kind
  readonly occurred_on
  readonly body
  readonly corrects_id

  constructor(props: Props) {
    const value = WhistleblowingEntryValue.schema.parse(props)

    this.id = value.id
    this.expected_revision = value.expected_revision
    this.report_id = value.report_id
    this.kind = value.kind
    this.occurred_on = value.occurred_on
    this.body = value.body
    this.corrects_id = value.corrects_id
    Object.freeze(this)
  }

  /**
   * 担当者が追記する記録の種類。調査の経過、是正の措置、通報者への通知。通報者への通知だけが確認の番号で通報者に
   * 見え、それ以外は担当者だけが読む。
   */
  static readonly WHISTLEBLOWING_ENTRY_KINDS = [
    "investigation",
    "corrective_measure",
    "reporter_notice",
  ] as const

  /** 担当者の記録の一件。追記だけで、訂正は同じ通報の同じ種類の記録を一度だけ指す新しい記録。 */
  static readonly schema = z.strictObject({
    id: whistleblowingFieldsRules.id,
    expected_revision: z.literal(0),
    report_id: whistleblowingFieldsRules.id,
    kind: z.enum(WhistleblowingEntryValue.WHISTLEBLOWING_ENTRY_KINDS),
    occurred_on: whistleblowingFieldsRules.date,
    body: whistleblowingFieldsRules.asGiven(10000),
    corrects_id: whistleblowingFieldsRules.id.nullable(),
  })
}
