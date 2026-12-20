import {
  PROPOSER_REFERENCE_ID,
  storedWrittenResolutionSchema,
  writtenResolutionCommandSchema,
  type FrozenReferences,
  type StoredWrittenResolutionCommand,
  type WrittenResolutionCommand,
} from "@open-base/core/governance/resolution/domain/resolution-command"
import {
  writtenResolutionState,
  type StoredWrittenConsent,
} from "@open-base/core/governance/resolution/domain/values/written-resolution-state.value"

export type WrittenResolutionFailure =
  | "resolution_written_revision_conflict"
  | "resolution_written_body_fixed"
  | "resolution_written_closed"
  | "resolution_written_resolved"
  | "resolution_written_declared"
  | "resolution_written_proposed_in_future"
  | "resolution_articles_not_provided"

/** 記録した提案の版。 */
export type WrittenResolutionVersion = Readonly<{
  revision: number
  snapshot: StoredWrittenResolutionCommand
}>

/** 提案の版を足すときに読む、会社の今日、固定した版、提案した日に有効な定款の定め、記録した意思表示。 */
export type WrittenResolutionContext = Readonly<{
  today: string
  frozen: FrozenReferences
  /** 提案した日に有効な定款の定めの版。取締役会の提案だけが使う。 */
  articles: Readonly<{ revision: number; board_written_resolution: boolean }> | null
  consents: ReadonlyArray<StoredWrittenConsent>
}>

/** 取り下げのほかは前の版と同じであることを確かめる内容。 */
const content = (value: WrittenResolutionCommand | StoredWrittenResolutionCommand) =>
  JSON.stringify([
    value.proposed_on,
    value.proposer,
    value.subject,
    value.content,
    value.targets,
    value.auditors,
  ])

/**
 * 決議の省略の提案の版。会議体は最初の版から変えず、取り下げた提案と、決議があったとみなされた提案には版を足さない。
 * 同意か異議が一つでも記録された提案は、内容を変えずに取り下げることだけを許す。提案した日は今日より後にしない。取締役会
 * の提案は、提案した日に有効な定款の定めが取締役会の決議の省略を定めていることを求め、その版を固定する。
 */
export class WrittenResolutionEntity {
  private constructor(readonly snapshot: Readonly<StoredWrittenResolutionCommand>) {
    Object.freeze(this)
  }

  static change(
    previous: WrittenResolutionVersion | null,
    input: WrittenResolutionCommand,
    context: WrittenResolutionContext,
  ): WrittenResolutionEntity | WrittenResolutionFailure {
    const command = writtenResolutionCommandSchema.parse(input)
    if ((previous?.revision ?? 0) !== command.expected_revision)
      return "resolution_written_revision_conflict"
    if (previous) {
      if (previous.snapshot.body !== command.body) return "resolution_written_body_fixed"
      if (previous.snapshot.status === "withdrawn") return "resolution_written_closed"
      const state = writtenResolutionState(previous.snapshot, context.consents, (at) =>
        at.slice(0, 10),
      )
      if (state.status === "resolved") return "resolution_written_resolved"
      if (
        context.consents.length > 0 &&
        (command.status !== "withdrawn" || content(previous.snapshot) !== content(command))
      )
        return "resolution_written_declared"
    }
    if (command.proposed_on > context.today) return "resolution_written_proposed_in_future"
    let articlesRevision: number | null = null
    if (command.body === "board") {
      if (!context.articles?.board_written_resolution) return "resolution_articles_not_provided"
      articlesRevision = context.articles.revision
    }
    const next = storedWrittenResolutionSchema.parse({
      ...command,
      frozen: context.frozen,
      articles_revision: articlesRevision,
    })
    if (!frozenMatches(next)) throw new Error("frozen references do not match the targets")
    return new WrittenResolutionEntity(Object.freeze(next))
  }
}

/** 固定した版が、提案した人、対象者、監査役とそれぞれ一つずつ対応するか。提案した人は識別子 `proposer` で持つ。 */
function frozenMatches(proposal: StoredWrittenResolutionCommand) {
  const officers = [
    ...proposal.targets.flatMap((target) =>
      target.kind === "director" ? [`${target.id}:${target.office_assignment_id}`] : [],
    ),
    ...proposal.auditors.map((auditor) => `${auditor.id}:${auditor.office_assignment_id}`),
    ...(proposal.proposer.kind === "director"
      ? [`${PROPOSER_REFERENCE_ID}:${proposal.proposer.office_assignment_id}`]
      : []),
  ]
  const shareholders = [
    ...proposal.targets.flatMap((target) =>
      target.kind === "shareholder" ? [`${target.id}:${target.shareholder_id}`] : [],
    ),
    ...(proposal.proposer.kind === "shareholder"
      ? [`${PROPOSER_REFERENCE_ID}:${proposal.proposer.shareholder_id}`]
      : []),
  ]
  const same = (left: string[], right: string[]) =>
    JSON.stringify([...left].sort()) === JSON.stringify([...right].sort())
  return (
    same(
      officers,
      proposal.frozen.officers.map((item) => `${item.attendee_id}:${item.office_assignment_id}`),
    ) &&
    same(
      shareholders,
      proposal.frozen.shareholders.map((item) => `${item.attendee_id}:${item.shareholder_id}`),
    )
  )
}

/** 保存した版から、受け取った内容だけを取り出す。 */
export function writtenResolutionCommandOf(
  stored: StoredWrittenResolutionCommand,
): WrittenResolutionCommand {
  const { frozen: _, articles_revision: _articles, ...command } = stored
  return command
}
