import {
  ApplicationError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
} from "@open-base/core/lib/errors"
import type { WhistleblowingReportRevisionRepository } from "@open-base/core/compliance/whistleblowing/infrastructure/repositories/whistleblowing-report-revision.repository"
import type { WhistleblowingEntryRepository } from "@open-base/core/compliance/whistleblowing/infrastructure/repositories/whistleblowing-entry.repository"
import type { WhistleblowingContentContext } from "@open-base/core/compliance/whistleblowing/interface/ports/whistleblowing-content-sealer"
import { omitKeys, sameJson } from "@open-base/core/lib/utils"
import type { Context } from "@open-base/core/lib/database/execution-context"
import type { WriteEffect } from "@open-base/core/lib/database/write-effect"
import { WhistleblowingEntryEntity } from "@open-base/core/compliance/whistleblowing/domain/entities/whistleblowing-entry.entity"

type WhistleblowingRecordReference = Readonly<{
  type:
    | "report"
    | "report_revision"
    | "entry"
    | "reporter_message"
    | "access_event"
    | "exclusion"
    | "employee"
  id: string
  revision: number
}>
type WhistleblowingAccessAction =
  | "submitted"
  | "followed_up"
  | "message_added"
  | "listed"
  | "read"
  | "revised"
  | "entry_appended"
  | "audit_read"
  | "excluded"
  | "exclusion_lifted"
  | "exclusions_listed"
  | "summary_read"
  | "resealed"
type WhistleblowingHandlerAction = Exclude<
  WhistleblowingAccessAction,
  "submitted" | "followed_up" | "message_added" | "resealed"
>
type WhistleblowingHandlerAccess<Effect> = Readonly<{
  guards: ReadonlyArray<Effect>
  accountId: string
  employeeId: string
  requestId: string
  now: Date
  kinds: ReadonlyArray<string>
  record: (
    action: WhistleblowingHandlerAction,
    reportId: string | null,
    records: ReadonlyArray<WhistleblowingRecordReference>,
  ) => Effect
}>

type WhistleblowingReportAccess<Effect> = WhistleblowingHandlerAccess<Effect> &
  WhistleblowingContentContext

type Deps = Readonly<{
  access: WhistleblowingReportAccess<WriteEffect>
  reportsRepository: WhistleblowingReportRevisionRepository
  entriesRepository: WhistleblowingEntryRepository
}>

type Props = Readonly<{
  id: string
  expected_revision: 0
  report_id: string
  kind: "investigation" | "corrective_measure" | "reporter_notice"
  occurred_on: string
  body: string
  corrects_id: string | null
  key: string
  context: Readonly<{ today: string; decidedByHuman: boolean }>
}>

/**
 * 担当者が通報に記録を一件足す。同じ冪等キーの再送は記録済みの記録を返し、内容が違えば拒否する。同じ識別子の記録は
 * 足さない。受け持たない種類の通報と無い通報は同じく見つからないとする。訂正は同じ通報の同じ種類の記録を一度だけ
 * 指し、元の記録は残す。暗号化した本文を開けないか暗号化できなければ、書かずに
 * `whistleblowing_content_unavailable` を返す。
 */
export class AppendWhistleblowingEntry {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    if (!props.context.decidedByHuman) {
      return new ForbiddenError("whistleblowing_human_handler_required")
    }

    const loaded = await this.deps.entriesRepository.load(props.id, props.key, this.deps.access)

    if (loaded instanceof ApplicationError) {
      return loaded
    }

    const replay = loaded.replay
    const existing = loaded.existing

    if (replay) {
      return sameJson(replay.snapshot, omitKeys(props, ["key", "context"]))
        ? { id: props.id, revision: replay.revision }
        : new ConflictError("idempotency_key_reused")
    }

    if (existing) {
      return new ConflictError("whistleblowing_entry_exists")
    }

    const state = await this.deps.reportsRepository.readState(props.report_id, this.deps.access)

    if (state instanceof ApplicationError) {
      return state
    }

    if (!state) {
      return new NotFoundError("whistleblowing_report_not_found")
    }

    const correction =
      props.corrects_id === null
        ? { corrected: null, alreadyCorrected: false }
        : await this.deps.entriesRepository.readCorrected(props.corrects_id, this.deps.access)

    if (correction instanceof ApplicationError) {
      return correction
    }

    const entry = WhistleblowingEntryEntity.append(omitKeys(props, ["key", "context"]), {
      today: props.context.today,
      ...correction,
    })

    if (entry instanceof ApplicationError) {
      return entry
    }

    return this.deps.entriesRepository.save(entry, props.key, [], this.deps.access)
  }
}
