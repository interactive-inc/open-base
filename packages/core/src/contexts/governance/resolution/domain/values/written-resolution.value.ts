import { z } from "zod"
import type { FrozenReferencesValue } from "@open-base/core/governance/resolution/domain/values/frozen-references.value"
import { ResolutionReferencesValue } from "@open-base/core/governance/resolution/domain/values/resolution-references.value"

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

/** 一つの版の中で成り立つ規則を確かめるときに見る内容。 */
type Content = Readonly<{
  body: string
  proposer:
    | Readonly<{ kind: "director"; officer_id: string }>
    | Readonly<{ kind: "shareholder"; shareholder_id: string }>
  targets: ReadonlyArray<
    | Readonly<{ id: string; kind: "director"; officer_id: string }>
    | Readonly<{ id: string; kind: "shareholder"; shareholder_id: string }>
  >
  auditors: ReadonlyArray<Readonly<{ id: string; officer_id: string }>>
}>

/**
 * 決議の省略の提案の版。会議を開かずに、対象者の全員が書面か電磁的記録で同意したときに決議があったとみなす（会社法319条、
 * 370条）。提案の内容、提案した人、対象者を持ち、対象者と提案した人は提案した日の版を固定する。同意が一つでも記録された
 * 提案は取り下げのほかに版を足さない。取締役会の提案は、提案した日に有効な定款の定めを求める。
 */
export class WrittenResolutionValue {
  /** 一つの提案で任期を指せる役員等の上限。提案した人も数える。Companyの役員等の任期は一度に100件まで読む。 */
  private static readonly MAX_OFFICERS = 100

  /** 固定した版の中で、提案した人を指す識別子。対象者と監査役には使わせない。 */
  private static readonly PROPOSER_REFERENCE_ID = "00000000-0000-4000-8000-000000000000"

  private static readonly dateSchema = z.iso
    .date()
    .refine((value) => value >= "1900-01-01", "date out of range")

  /** Companyの役員等の任期の識別子。 */
  private static readonly officerIdSchema = z.string().regex(/^\S{1,255}$/u)

  private static readonly targetSchema = z.discriminatedUnion("kind", [
    z.strictObject({
      id: z.uuid().lowercase(),
      kind: z.literal("director"),
      officer_id: WrittenResolutionValue.officerIdSchema,
    }),
    z.strictObject({
      id: z.uuid().lowercase(),
      kind: z.literal("shareholder"),
      shareholder_id: z.uuid().lowercase(),
    }),
  ])

  private static readonly schema = z
    .strictObject({
      id: z.uuid().lowercase(),
      expected_revision: z.number().int().min(0).max(2147483646),
      /** 決議を省略できる会議体（会社法319条、370条）。監査役会の決議は省略できないので含めない。 */
      body: z.enum(["shareholders", "board"]),
      proposed_on: WrittenResolutionValue.dateSchema,
      /** 提案した人。取締役はCompanyの取締役の任期、株主は株主名簿の記載を指す。 */
      proposer: z.discriminatedUnion("kind", [
        z.strictObject({
          kind: z.literal("director"),
          officer_id: WrittenResolutionValue.officerIdSchema,
        }),
        z.strictObject({ kind: z.literal("shareholder"), shareholder_id: z.uuid().lowercase() }),
      ]),
      subject: z.string().trim().min(1).max(300),
      /** 提案の内容。 */
      content: z.string().trim().min(1).max(20000),
      /** 同意を求める対象者。取締役会では議決に加われる取締役、株主総会では議決権を持つ株主。1000人まで。 */
      targets: z.array(WrittenResolutionValue.targetSchema).min(1).max(1000),
      /** 取締役会の提案について異議を述べうる監査役（会社法370条）。Companyの監査役の任期を指す。 */
      auditors: z
        .array(
          z.strictObject({
            id: z.uuid().lowercase(),
            officer_id: WrittenResolutionValue.officerIdSchema,
          }),
        )
        .max(WrittenResolutionValue.MAX_OFFICERS),
      /** 決議の省略の提案の状態。提案中と取り下げ。 */
      status: z.enum(["proposed", "withdrawn"]),
      reason: z.string().trim().min(1).max(1000),
    })
    .superRefine((value, context) => {
      for (const message of WrittenResolutionValue.problemsOf(value)) {
        context.addIssue({ code: "custom", message })
      }
    })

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

  /** 一つの版の中で成り立つ規則に反する点。版をまたぐ規則は `WrittenResolutionEntity` が持つ。入口も同じ規則で断る。 */
  static problemsOf(this: void, props: Content) {
    const hasDuplicate = (values: readonly string[]) => new Set(values).size !== values.length
    const ids = [...props.targets, ...props.auditors].map((asked) => asked.id)

    const references = [
      ...props.targets.map((target) =>
        target.kind === "director"
          ? `officer:${target.officer_id}`
          : `shareholder:${target.shareholder_id}`,
      ),
      ...props.auditors.map((auditor) => `officer:${auditor.officer_id}`),
    ]

    const problems: string[] = []

    if (hasDuplicate(ids)) {
      problems.push("duplicate target")
    }

    if (ids.includes(WrittenResolutionValue.PROPOSER_REFERENCE_ID)) {
      problems.push("reserved target id")
    }

    if (hasDuplicate(references)) {
      problems.push("duplicate target reference")
    }

    if (props.body === "board") {
      if (props.targets.some((target) => target.kind !== "director")) {
        problems.push("a board proposal asks directors")
      }

      if (props.proposer.kind !== "director") {
        problems.push("a director proposes to the board")
      }

      const officerIds = [...props.targets, ...props.auditors, props.proposer].flatMap((person) =>
        "officer_id" in person ? [person.officer_id] : [],
      )

      if (new Set(officerIds).size > WrittenResolutionValue.MAX_OFFICERS) {
        problems.push("too many officers")
      }

      return problems
    }

    if (props.targets.some((target) => target.kind !== "shareholder")) {
      problems.push("a shareholders proposal asks shareholders")
    }

    if (props.auditors.length > 0) {
      problems.push("auditors object only to a board proposal")
    }

    return problems
  }

  get revision() {
    return this.expected_revision + 1
  }

  /** 提案した日の版を固定する相手。対象者、監査役、提案した人。 */
  get references() {
    const proposer = { attendee_id: WrittenResolutionValue.PROPOSER_REFERENCE_ID }

    return new ResolutionReferencesValue({
      officers: [
        ...this.targets.flatMap((target) =>
          target.kind === "director"
            ? [{ attendee_id: target.id, officer_id: target.officer_id, kind: "director" as const }]
            : [],
        ),
        ...this.auditors.map((auditor) => ({
          attendee_id: auditor.id,
          officer_id: auditor.officer_id,
          kind: "auditor" as const,
        })),
        ...(this.proposer.kind === "director"
          ? [{ ...proposer, officer_id: this.proposer.officer_id, kind: "director" as const }]
          : []),
      ],
      shareholders: [
        ...this.targets.flatMap((target) =>
          target.kind === "shareholder"
            ? [{ attendee_id: target.id, shareholder_id: target.shareholder_id }]
            : [],
        ),
        ...(this.proposer.kind === "shareholder"
          ? [{ ...proposer, shareholder_id: this.proposer.shareholder_id }]
          : []),
      ],
    })
  }

  /** 対象者と監査役の中で、同じ人を二度数えるか。提案した人は対象者を兼ねてよいので数えない。 */
  asksHolderTwice(frozen: FrozenReferencesValue) {
    return frozen.hasDuplicateHolder([WrittenResolutionValue.PROPOSER_REFERENCE_ID])
  }

  /** その意思表示を求めた相手か。対象者は同意を、監査役は異議を述べる。 */
  asks(targetId: string, kind: "consent" | "objection") {
    return (kind === "consent" ? this.targets : this.auditors).some(
      (asked) => asked.id === targetId,
    )
  }

  /** 状態と理由のほかが同じか。意思表示が記録された提案は、内容を変えずに取り下げることだけを許す。 */
  hasSameContent(other: WrittenResolutionValue) {
    return JSON.stringify(this.proposal) === JSON.stringify(other.proposal)
  }

  private get proposal() {
    return [
      this.proposed_on,
      this.proposer,
      this.subject,
      this.content,
      this.targets,
      this.auditors,
    ]
  }
}
