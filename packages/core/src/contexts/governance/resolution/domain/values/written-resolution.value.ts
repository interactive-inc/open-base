import { z } from "zod"
import { resolutionFieldsRules } from "@open-base/core/governance/resolution/lib/resolution-fields-rules"
import { meetingContentRules } from "@open-base/core/governance/resolution/lib/meeting-content-rules"
import { writtenResolutionContentRules } from "@open-base/core/governance/resolution/lib/written-resolution-content-rules"

export type WrittenTarget =
  | { id: string; kind: "director"; officer_id: string }
  | { id: string; kind: "shareholder"; shareholder_id: string }

type Props = Readonly<{
  id: string
  expected_revision: number
  body: "shareholders" | "board"
  proposed_on: string
  proposer:
    | { kind: "director"; officer_id: string }
    | { kind: "shareholder"; shareholder_id: string }
  subject: string
  content: string
  targets: WrittenTarget[]
  auditors: { id: string; officer_id: string }[]
  status: "withdrawn" | "proposed"
  reason: string
}>

const targetSchema = z.discriminatedUnion("kind", [
  z.strictObject({
    id: resolutionFieldsRules.id,
    kind: z.literal("director"),
    officer_id: resolutionFieldsRules.companyId,
  }),
  z.strictObject({
    id: resolutionFieldsRules.id,
    kind: z.literal("shareholder"),
    shareholder_id: resolutionFieldsRules.id,
  }),
])

const schema = z
  .strictObject({
    id: resolutionFieldsRules.id,
    expected_revision: resolutionFieldsRules.revision,
    /** 決議を省略できる会議体（会社法319条、370条）。監査役会の決議は省略できないので含めない。 */
    body: z.enum(["shareholders", "board"]),
    proposed_on: resolutionFieldsRules.date,
    /** 提案した人。取締役はCompanyの取締役の任期、株主は株主名簿の記載を指す。 */
    proposer: z.discriminatedUnion("kind", [
      z.strictObject({ kind: z.literal("director"), officer_id: resolutionFieldsRules.companyId }),
      z.strictObject({ kind: z.literal("shareholder"), shareholder_id: resolutionFieldsRules.id }),
    ]),
    subject: resolutionFieldsRules.text(300),
    /** 提案の内容。 */
    content: resolutionFieldsRules.text(20000),
    /** 同意を求める対象者。取締役会では議決に加われる取締役、株主総会では議決権を持つ株主。1000人まで。 */
    targets: z.array(targetSchema).min(1).max(1000),
    /** 取締役会の提案について異議を述べうる監査役（会社法370条）。Companyの監査役の任期を指す。 */
    auditors: z
      .array(
        z.strictObject({
          id: resolutionFieldsRules.id,
          officer_id: resolutionFieldsRules.companyId,
        }),
      )
      .max(meetingContentRules.MAX_MEETING_OFFICERS),
    /** 決議の省略の提案の状態。提案中と取り下げ。 */
    status: z.enum(["proposed", "withdrawn"]),
    reason: resolutionFieldsRules.text(1000),
  })
  .superRefine(writtenResolutionContentRules.check)

/**
 * 決議の省略の提案の版。会議を開かずに、対象者の全員が書面か電磁的記録で同意したときに決議があったとみなす（会社法319条、
 * 370条）。提案の内容、提案した人、対象者を持ち、対象者と提案した人は提案した日の版を固定する。同意が一つでも記録された
 * 提案は取り下げのほかに版を足さない。取締役会の提案は、提案した日に有効な定款の定めを求める。
 */
export class WrittenResolutionValue {
  readonly id
  readonly expected_revision
  readonly body
  readonly proposed_on
  readonly proposer
  readonly subject
  readonly content
  readonly targets
  readonly auditors
  readonly status
  readonly reason

  constructor(props: Props) {
    const value = schema.parse(props)

    this.id = value.id
    this.expected_revision = value.expected_revision
    this.body = value.body
    this.proposed_on = value.proposed_on
    this.proposer = value.proposer
    this.subject = value.subject
    this.content = value.content
    this.targets = value.targets
    this.auditors = value.auditors
    this.status = value.status
    this.reason = value.reason
    Object.freeze(this)
  }
}
