import { ApplicationError, ConflictError, NotFoundError } from "@open-base/core/lib/errors"
import type { WhistleblowingDesignationReadAdapter } from "@open-base/core/compliance/whistleblowing/infrastructure/adapters/whistleblowing-designation-read.adapter"
import type { WhistleblowingReportRevisionRepository } from "@open-base/core/compliance/whistleblowing/infrastructure/repositories/whistleblowing-report-revision.repository"
import type { WhistleblowingExclusionRepository } from "@open-base/core/compliance/whistleblowing/infrastructure/repositories/whistleblowing-exclusion.repository"
import type { WhistleblowingContentContext } from "@open-base/core/compliance/whistleblowing/interface/ports/whistleblowing-content-sealer"
import { omitKeys, sameJson } from "@open-base/core/lib/utils"
import type { Context } from "@open-base/core/lib/database/execution-context"
import type { WriteEffect } from "@open-base/core/lib/database/write-effect"
import { WhistleblowingExclusionEntity } from "@open-base/core/compliance/whistleblowing/domain/entities/whistleblowing-exclusion.entity"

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
  actorEmployeeId: string
  decidedByHuman: boolean
  /** 外す従業員が、取り下げも解除もしていない指定（案を含む）を持つか。 */
  designationReadAdapter: WhistleblowingDesignationReadAdapter
  reportsRepository: WhistleblowingReportRevisionRepository
  exclusionsRepository: WhistleblowingExclusionRepository
}>

type Props = Readonly<{
  id: string
  expected_revision: number
  report_id: string
  employee_id: string
  basis: "recorded" | "self_declared"
  status: "excluded" | "lifted"
  reason: string
  key: string
}>

/**
 * 担当者が通報から担当者を外すか、外したことを取り消す。記録する担当者は受け持つ種類の通報から外されていない人で、
 * 受け持たない種類の通報、外された通報、無い通報は同じく見つからないとする。同じ冪等キーの再送は保存済みの版を
 * 返し、内容が違えば拒否する。読んだ版と、同じ通報で同じ従業員を外したままの記録が無いことは保存と同じバッチの
 * 文とtriggerで確かめる。暗号化した理由を開けないか暗号化できなければ、書かずに
 * `whistleblowing_content_unavailable` を返す。
 */
export class RecordWhistleblowingExclusion {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const loaded = await this.deps.exclusionsRepository.load(props.id, props.key, this.deps.access)

    if (loaded instanceof ApplicationError) {
      return loaded
    }

    const replay = loaded.replay
    const current = loaded.current

    if (replay) {
      return sameJson(replay.snapshot, omitKeys(props, ["key"]))
        ? { id: props.id, revision: replay.revision }
        : new ConflictError("idempotency_key_reused")
    }

    const state = await this.deps.reportsRepository.readState(props.report_id, this.deps.access)

    if (state instanceof ApplicationError) {
      return state
    }

    if (!state) {
      return new NotFoundError("whistleblowing_report_not_found")
    }

    // 記録の通報は、要求の通報（合成側が外されていないことを確かめた通報）と同じでなければならない。
    if (current && current.snapshot.report_id !== props.report_id) {
      return new ConflictError("whistleblowing_exclusion_content_fixed")
    }

    if ((current?.revision ?? 0) !== props.expected_revision) {
      return new ConflictError("catalog_write_conflict")
    }

    const fresh = current === null

    const exclusion = WhistleblowingExclusionEntity.change(
      current?.snapshot ?? null,
      omitKeys(props, ["key"]),
      {
        actorEmployeeId: this.deps.actorEmployeeId,
        decidedByHuman: this.deps.decidedByHuman,
        targetDesignated:
          fresh && props.employee_id !== this.deps.actorEmployeeId
            ? (await this.deps.designationReadAdapter.latestFor(props.employee_id)).some(
                (item) =>
                  item.status === "proposed" ||
                  item.status === "designated" ||
                  item.status === "release_proposed",
              )
            : false,
        openExists: fresh
          ? await this.deps.exclusionsRepository.hasOpen(
              props.report_id,
              props.employee_id,
              this.deps.access,
            )
          : false,
      },
    )

    if (exclusion instanceof ApplicationError) {
      return exclusion
    }

    return this.deps.exclusionsRepository.save(
      exclusion,
      props.key,
      [this.deps.exclusionsRepository.requireRevision(props.id, props.expected_revision)],
      this.deps.access,
    )
  }
}
