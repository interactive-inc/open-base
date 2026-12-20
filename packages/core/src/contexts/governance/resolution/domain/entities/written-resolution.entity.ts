import {
  duplicateOfficerHolders,
  PROPOSER_REFERENCE_ID,
  storedWrittenResolutionSchema,
  writtenResolutionCommandSchema,
  type FrozenReferences,
  type StoredWrittenResolutionCommand,
  type WrittenResolutionCommand,
} from "@open-base/core/governance/resolution/domain/resolution-command"
import {
  frozenMatchesReferences,
  writtenReferences,
} from "@open-base/core/governance/resolution/domain/resolution-references"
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
  | "resolution_officer_holder_duplicate"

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
 * の提案は、提案した日に有効な定款の定めが取締役会の決議の省略を定めていることを求め、その版を固定する。対象者と監査役は
 * 一人を一度だけ数え、再任の日に前と後の任期で同じ人を重ねると拒む。提案した人は対象者を兼ねてよい。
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
    if (!frozenMatchesReferences(writtenReferences(command), context.frozen))
      throw new Error("frozen references do not match the targets")
    if (duplicateOfficerHolders(context.frozen.officers, [PROPOSER_REFERENCE_ID]).length > 0)
      return "resolution_officer_holder_duplicate"
    const next = storedWrittenResolutionSchema.parse({
      ...command,
      frozen: context.frozen,
      articles_revision: articlesRevision,
    })
    return new WrittenResolutionEntity(Object.freeze(next))
  }
}

/** 保存した版から、受け取った内容だけを取り出す。 */
export function writtenResolutionCommandOf(
  stored: StoredWrittenResolutionCommand,
): WrittenResolutionCommand {
  const { frozen: _, articles_revision: _articles, ...command } = stored
  return command
}
