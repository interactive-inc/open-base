import { ApplicationError, ConflictError, NotFoundError } from "@open-base/core/lib/errors"
import type { WhistleblowingReportRevisionRepository } from "@open-base/core/compliance/whistleblowing/infrastructure/repositories/whistleblowing-report-revision.repository"
import type { WhistleblowingContentContext } from "@open-base/core/compliance/whistleblowing/interface/ports/whistleblowing-content-sealer"
import { omitKeys, sameJson } from "@open-base/core/lib/utils"
import type { Context } from "@open-base/core/lib/database/execution-context"
import type { WriteEffect } from "@open-base/core/lib/database/write-effect"
import { WhistleblowingReportRevisionEntity } from "@open-base/core/compliance/whistleblowing/domain/entities/whistleblowing-report-revision.entity"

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
}>

type Props = Readonly<{
  id: string
  expected_revision: number
  status: "investigating" | "closed"
  outcome: "other" | "corrected" | "no_violation_found" | "not_investigated" | null
  reason: string
  key: string
  context: Readonly<{ decidedByHuman: boolean }>
}>

/**
 * 担当者が通報の版を一つ足す。同じ冪等キーの再送は保存済みの版を返し、内容が違えば拒否する。受け持たない種類の通報と
 * 無い通報は同じく見つからないとし、読んだ版が保存の時にも最新であることを同じバッチで確かめる。暗号化した理由を
 * 開けないか暗号化できなければ、書かずに `whistleblowing_content_unavailable` を返す。
 */
export class ChangeWhistleblowingReport {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const replay = await this.deps.reportsRepository.load(props.id, props.key, this.deps.access)

    if (replay instanceof ApplicationError) {
      return replay
    }

    if (replay) {
      return sameJson(replay.snapshot, omitKeys(props, ["key", "context"]))
        ? { id: props.id, revision: replay.revision }
        : new ConflictError("idempotency_key_reused")
    }

    const state = await this.deps.reportsRepository.readState(props.id, this.deps.access)

    if (state instanceof ApplicationError) {
      return state
    }

    if (!state) {
      return new NotFoundError("whistleblowing_report_not_found")
    }

    if (state.revision !== props.expected_revision) {
      return new ConflictError("catalog_write_conflict")
    }

    const revision = WhistleblowingReportRevisionEntity.change(
      state.status,
      omitKeys(props, ["key", "context"]),
      props.context,
    )

    if (revision instanceof ApplicationError) {
      return revision
    }

    return this.deps.reportsRepository.save(
      revision,
      props.key,
      [this.deps.reportsRepository.requireRevision(props.id, state.revision)],
      this.deps.access,
    )
  }
}
