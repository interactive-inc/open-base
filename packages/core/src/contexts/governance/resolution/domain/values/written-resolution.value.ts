import { z } from "zod"
import { resolutionFieldsRules } from "@open-base/core/governance/resolution/lib/resolution-fields-rules"
import { meetingBodyRules } from "@open-base/core/governance/resolution/lib/meeting-body-rules"
import { MeetingChangeValue } from "@open-base/core/governance/resolution/domain/values/meeting-change.value"
import { frozenReferencesRules } from "@open-base/core/governance/resolution/lib/frozen-references-rules"

export type WrittenTarget = z.infer<typeof WrittenResolutionValue.writtenTargetSchema>

type WrittenFields = z.infer<z.ZodObject<typeof WrittenResolutionValue.writtenFields>>

export type WrittenResolutionCommand = Props

export type StoredWrittenResolutionCommand = z.infer<
  typeof WrittenResolutionValue.storedWrittenResolutionSchema
>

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
  targets: (
    | { id: string; kind: "director"; officer_id: string }
    | { id: string; kind: "shareholder"; shareholder_id: string }
  )[]
  auditors: { id: string; officer_id: string }[]
  status: "withdrawn" | "proposed"
  reason: string
}>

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
    const value = WrittenResolutionValue.schema.parse(props)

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

  /** 決議の省略の提案の状態。提案中と取り下げ。 */
  static readonly WRITTEN_RESOLUTION_STATUSES = ["proposed", "withdrawn"] as const

  /** 一つの提案に書ける対象者の上限。 */
  static readonly MAX_WRITTEN_TARGETS = 1000

  static readonly writtenTargetSchema = z.discriminatedUnion("kind", [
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

  static readonly writtenFields = {
    id: resolutionFieldsRules.id,
    expected_revision: resolutionFieldsRules.revision,
    body: z.enum(meetingBodyRules.WRITTEN_RESOLUTION_BODIES),
    proposed_on: resolutionFieldsRules.date,
    /** 提案した人。取締役はCompanyの取締役の任期、株主は株主名簿の記載を指す。 */
    proposer: z.discriminatedUnion("kind", [
      z.strictObject({ kind: z.literal("director"), officer_id: resolutionFieldsRules.companyId }),
      z.strictObject({ kind: z.literal("shareholder"), shareholder_id: resolutionFieldsRules.id }),
    ]),
    subject: resolutionFieldsRules.text(300),
    /** 提案の内容。 */
    content: resolutionFieldsRules.text(20000),
    /** 同意を求める対象者。取締役会では議決に加われる取締役、株主総会では議決権を持つ株主。 */
    targets: z
      .array(WrittenResolutionValue.writtenTargetSchema)
      .min(1)
      .max(WrittenResolutionValue.MAX_WRITTEN_TARGETS),
    /** 取締役会の提案について異議を述べうる監査役（会社法370条）。Companyの監査役の任期を指す。 */
    auditors: z
      .array(
        z.strictObject({
          id: resolutionFieldsRules.id,
          officer_id: resolutionFieldsRules.companyId,
        }),
      )
      .max(MeetingChangeValue.MAX_MEETING_OFFICERS),
    status: z.enum(WrittenResolutionValue.WRITTEN_RESOLUTION_STATUSES),
    reason: resolutionFieldsRules.text(1000),
  }

  /** 固定した版の中で、提案した人を指す識別子。対象者と監査役には使わせない。 */
  static readonly PROPOSER_REFERENCE_ID = "00000000-0000-4000-8000-000000000000"

  private static checkWritten(this: void, value: WrittenFields, context: z.RefinementCtx) {
    const issue = (message: string) => context.addIssue({ code: "custom", message })
    const ids = [...value.targets.map((target) => target.id), ...value.auditors.map((a) => a.id)]

    if (!resolutionFieldsRules.unique(ids, (item) => item)) {
      issue("duplicate target")
    }

    if (ids.includes(WrittenResolutionValue.PROPOSER_REFERENCE_ID)) {
      issue("reserved target id")
    }

    const references = [
      ...value.targets.map((target) =>
        target.kind === "director"
          ? `officer:${target.officer_id}`
          : `shareholder:${target.shareholder_id}`,
      ),
      ...value.auditors.map((auditor) => `officer:${auditor.officer_id}`),
    ]

    if (!resolutionFieldsRules.unique(references, (item) => item)) {
      issue("duplicate target reference")
    }

    if (value.body === "board") {
      if (value.targets.some((target) => target.kind !== "director")) {
        issue("a board proposal asks directors")
      }

      if (value.proposer.kind !== "director") {
        issue("a director proposes to the board")
      }

      if (value.targets.length + value.auditors.length > MeetingChangeValue.MAX_MEETING_OFFICERS) {
        issue("too many officers")
      }
    } else {
      if (value.targets.some((target) => target.kind !== "shareholder")) {
        issue("a shareholders proposal asks shareholders")
      }

      if (value.auditors.length > 0) {
        issue("auditors object only to a board proposal")
      }
    }
  }

  /**
   * 決議の省略の提案の版。会議を開かずに、対象者の全員が書面か電磁的記録で同意したときに決議があったとみなす（会社法319条、
   * 370条）。提案の内容、提案した人、対象者を持ち、対象者と提案した人は提案した日の版を固定する。同意が一つでも記録された
   * 提案は取り下げのほかに版を足さない。取締役会の提案は、提案した日に有効な定款の定めを求める。
   */
  static readonly schema = z
    .strictObject(WrittenResolutionValue.writtenFields)
    .superRefine(WrittenResolutionValue.checkWritten)

  /** 保存した提案の版。対象者、監査役、提案した人の版と、取締役会では定款の定めの版を固定する。 */
  static readonly storedWrittenResolutionSchema = z
    .strictObject({
      ...WrittenResolutionValue.writtenFields,
      frozen: frozenReferencesRules.schema,
      articles_revision: z.number().int().min(1).nullable(),
    })
    .superRefine(WrittenResolutionValue.checkWritten)
}
