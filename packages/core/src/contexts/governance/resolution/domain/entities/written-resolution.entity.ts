import { writtenResolutionContentRules } from "@open-base/core/governance/resolution/lib/written-resolution-content-rules"
import { type ApplicationError, ConflictError } from "@open-base/core/lib/errors"
import {
  WrittenResolutionValue,
  type WrittenTarget,
} from "@open-base/core/governance/resolution/domain/values/written-resolution.value"
import {
  storedWrittenResolutionRules,
  type StoredWrittenResolutionCommand,
} from "@open-base/core/governance/resolution/lib/stored-written-resolution-rules"
import {
  frozenReferencesRules,
  type FrozenReferences,
} from "@open-base/core/governance/resolution/lib/frozen-references-rules"
import { omitKeys } from "@open-base/core/lib/utils"
import { ResolutionReferencesService } from "@open-base/core/governance/resolution/domain/services/resolution-references.service"
import {
  writtenResolutionStateRules,
  type StoredWrittenConsent,
} from "@open-base/core/governance/resolution/lib/written-resolution-state-rules"

const resolutionReferencesService = new ResolutionReferencesService()

/** 記録した提案の版。 */
export type WrittenResolutionVersion = Readonly<{
  revision: number
  snapshot: StoredWrittenResolutionCommand
}>

/** 提案の版を足すときに読む、会社の今日、固定した版、提案した日に有効な定款の定め、記録した意思表示。 */
type WrittenResolutionContext = Readonly<{
  today: string
  frozen: FrozenReferences
  /** 提案した日に有効な定款の定めの版。取締役会の提案だけが使う。 */
  articles: Readonly<{ revision: number; board_written_resolution: boolean }> | null
  consents: ReadonlyArray<StoredWrittenConsent>
}>

/** 取り下げのほかは前の版と同じであることを確かめる内容。 */
const content = (value: WrittenResolutionValue | StoredWrittenResolutionCommand) =>
  JSON.stringify([
    value.proposed_on,
    value.proposer,
    value.subject,
    value.content,
    value.targets,
    value.auditors,
  ])

type Props = Readonly<{
  frozen: FrozenReferences
  articlesRevision: number | null
  id: string
  baseRevision: number
  body: "shareholders" | "board"
  proposedOn: string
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

/**
 * 決議の省略の提案の版。会議体は最初の版から変えず、取り下げた提案と、決議があったとみなされた提案には版を足さない。
 * 同意か異議が一つでも記録された提案は、内容を変えずに取り下げることだけを許す。提案した日は今日より後にしない。取締役会
 * の提案は、提案した日に有効な定款の定めが取締役会の決議の省略を定めていることを求め、その版を固定する。対象者と監査役は
 * 一人を一度だけ数え、再任の日に前と後の任期で同じ人を重ねると拒む。提案した人は対象者を兼ねてよい。
 */
export class WrittenResolutionEntity {
  readonly frozen
  readonly articlesRevision
  readonly id
  readonly baseRevision
  readonly body
  readonly proposedOn
  readonly proposer
  readonly subject
  readonly content
  readonly targets
  readonly auditors
  readonly status
  readonly reason

  private constructor(props: Props) {
    this.frozen = props.frozen
    this.articlesRevision = props.articlesRevision
    this.id = props.id
    this.baseRevision = props.baseRevision
    this.body = props.body
    this.proposedOn = props.proposedOn
    this.proposer = props.proposer
    this.subject = props.subject
    this.content = props.content
    this.targets = props.targets
    this.auditors = props.auditors
    this.status = props.status
    this.reason = props.reason
    Object.freeze(this)
  }

  /** 保存した版から、受け取った内容だけを取り出す。 */
  static commandOf(stored: StoredWrittenResolutionCommand): WrittenResolutionValue {
    const command = omitKeys(stored, ["frozen", "articles_revision"])

    return command
  }

  static change(
    previous: WrittenResolutionVersion | null,
    input: WrittenResolutionValue,
    context: WrittenResolutionContext,
  ): WrittenResolutionEntity | ApplicationError {
    const command = new WrittenResolutionValue(input)

    if ((previous?.revision ?? 0) !== command.expected_revision) {
      return new ConflictError("resolution_written_revision_conflict")
    }

    if (previous) {
      if (previous.snapshot.body !== command.body) {
        return new ConflictError("resolution_written_body_fixed")
      }

      if (previous.snapshot.status === "withdrawn") {
        return new ConflictError("resolution_written_closed")
      }

      const state = writtenResolutionStateRules.writtenResolutionState(
        previous.snapshot,
        context.consents,
        (at) => at.slice(0, 10),
      )

      if (state.status === "resolved") {
        return new ConflictError("resolution_written_resolved")
      }

      if (
        context.consents.length > 0 &&
        (command.status !== "withdrawn" || content(previous.snapshot) !== content(command))
      ) {
        return new ConflictError("resolution_written_declared")
      }
    }

    if (command.proposed_on > context.today) {
      return new ConflictError("resolution_written_proposed_in_future")
    }

    let articlesRevision: number | null = null

    if (command.body === "board") {
      if (!context.articles?.board_written_resolution) {
        return new ConflictError("resolution_articles_not_provided")
      }

      articlesRevision = context.articles.revision
    }

    if (
      !resolutionReferencesService.frozenMatchesReferences(
        resolutionReferencesService.writtenReferences(command),
        context.frozen,
      )
    ) {
      throw new Error("frozen references do not match the targets")
    }

    if (
      frozenReferencesRules.duplicateOfficerHolders(context.frozen.officers, [
        writtenResolutionContentRules.PROPOSER_REFERENCE_ID,
      ]).length > 0
    ) {
      return new ConflictError("resolution_officer_holder_duplicate")
    }

    const next = storedWrittenResolutionRules.schema.parse({
      id: command.id,
      expected_revision: command.expected_revision,
      body: command.body,
      proposed_on: command.proposed_on,
      proposer: command.proposer,
      subject: command.subject,
      content: command.content,
      targets: command.targets,
      auditors: command.auditors,
      status: command.status,
      reason: command.reason,
      frozen: context.frozen,
      articles_revision: articlesRevision,
    })

    return new WrittenResolutionEntity({
      frozen: next.frozen,
      articlesRevision: next.articles_revision,
      id: next.id,
      baseRevision: next.expected_revision,
      body: next.body,
      proposedOn: next.proposed_on,
      proposer: next.proposer,
      subject: next.subject,
      content: next.content,
      targets: next.targets,
      auditors: next.auditors,
      status: next.status,
      reason: next.reason,
    })
  }
}
