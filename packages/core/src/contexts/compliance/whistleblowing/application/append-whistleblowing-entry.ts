import {
  ApplicationError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
} from "@open-base/core/lib/errors"
import type { WhistleblowingReportRevisionRepository } from "@open-base/core/compliance/whistleblowing/infrastructure/repositories/whistleblowing-report-revision.repository"
import type { WhistleblowingEntryRepository } from "@open-base/core/compliance/whistleblowing/infrastructure/repositories/whistleblowing-entry.repository"
import { omitKeys, sameJson } from "@open-base/core/lib/utils"
import type { JsonSealer } from "@open-base/core/lib/crypto/json-sealer"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { WhistleblowingEntryEntity } from "@open-base/core/compliance/whistleblowing/domain/entities/whistleblowing-entry.entity"

type Deps = Readonly<{
  contents: JsonSealer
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
  /** 担当者の判定（`requireWhistleblowingHandler`）が返した従業員、受け持つ種類、会社の今日。 */
  handler: Readonly<{ employeeId: string; kinds: ReadonlyArray<string>; today: string }>
  decidedByHuman: boolean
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
    const command = omitKeys(props, ["key", "handler", "decidedByHuman"])
    const access = { ...props.handler, contents: this.deps.contents }

    if (!props.decidedByHuman) {
      return new ForbiddenError("whistleblowing_human_handler_required")
    }

    const loaded = await this.deps.entriesRepository.load(props.id, props.key, access)

    if (loaded instanceof ApplicationError) {
      return loaded
    }

    const replay = loaded.replay
    const existing = loaded.existing

    if (replay) {
      return sameJson(replay.snapshot, command)
        ? { id: props.id, revision: replay.revision }
        : new ConflictError("idempotency_key_reused")
    }

    if (existing) {
      return new ConflictError("whistleblowing_entry_exists")
    }

    const state = await this.deps.reportsRepository.readState(props.report_id, access)

    if (state instanceof ApplicationError) {
      return state
    }

    if (!state) {
      return new NotFoundError("whistleblowing_report_not_found")
    }

    const correction =
      props.corrects_id === null
        ? { corrected: null, alreadyCorrected: false }
        : await this.deps.entriesRepository.readCorrected(props.corrects_id, access)

    if (correction instanceof ApplicationError) {
      return correction
    }

    const entry = WhistleblowingEntryEntity.append(command, {
      today: props.handler.today,
      ...correction,
    })

    if (entry instanceof ApplicationError) {
      return entry
    }

    return this.deps.entriesRepository.save(entry, props.key, access)
  }
}
