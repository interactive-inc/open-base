import { ApplicationError, ConflictError, NotFoundError } from "@open-base/core/lib/errors"
import type { WhistleblowingReportRevisionRepository } from "@open-base/core/whistleblowing/whistleblowing/infrastructure/repositories/whistleblowing-report-revision.repository"
import { omitKeys } from "@open-base/core/lib/utils"
import type { JsonSealer } from "@open-base/core/lib/crypto/json-sealer"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { WhistleblowingReportRevisionEntity } from "@open-base/core/whistleblowing/whistleblowing/domain/entities/whistleblowing-report-revision.entity"
import { WhistleblowingReportRevisionValue } from "@open-base/core/whistleblowing/whistleblowing/domain/values/whistleblowing-report-revision.value"

type Deps = Readonly<{
  contents: JsonSealer
  reportsRepository: WhistleblowingReportRevisionRepository
}>

type Props = Readonly<{
  id: string
  expected_revision: number
  status: "investigating" | "closed"
  outcome: "other" | "corrected" | "no_violation_found" | "not_investigated" | null
  reason: string
  key: string
  /** 担当者の判定（`requireWhistleblowingHandler`）が返した従業員、受け持つ種類、会社の今日。 */
  handler: Readonly<{ employeeId: string; kinds: ReadonlyArray<string>; today: string }>
  decidedByHuman: boolean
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
    const command = new WhistleblowingReportRevisionValue(
      omitKeys(props, ["key", "handler", "decidedByHuman"]),
    )

    const access = { ...props.handler, contents: this.deps.contents }

    const replay = await this.deps.reportsRepository.load(props.id, props.key, access)

    if (replay instanceof ApplicationError) {
      return replay
    }

    if (replay) {
      return replay.isSameAs(command)
        ? { id: props.id, revision: replay.revision }
        : new ConflictError("idempotency_key_reused")
    }

    const state = await this.deps.reportsRepository.readState(props.id, access)

    if (state instanceof ApplicationError) {
      return state
    }

    if (!state) {
      return new NotFoundError("whistleblowing_report_not_found")
    }

    if (state.revision !== props.expected_revision) {
      return new ConflictError("catalog_write_conflict")
    }

    const revision = WhistleblowingReportRevisionEntity.record(command, {
      current: state.status,
      decidedByHuman: props.decidedByHuman,
    })

    if (revision instanceof ApplicationError) {
      return revision
    }

    return this.deps.reportsRepository.save(revision, props.key, access)
  }
}
