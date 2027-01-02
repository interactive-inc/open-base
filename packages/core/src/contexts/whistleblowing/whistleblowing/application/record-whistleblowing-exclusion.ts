import { ApplicationError, ConflictError, NotFoundError } from "@open-base/core/lib/errors"
import type { WhistleblowingDesignationReadAdapter } from "@open-base/core/whistleblowing/whistleblowing/infrastructure/adapters/whistleblowing-designation-read.adapter"
import type { WhistleblowingReportRevisionRepository } from "@open-base/core/whistleblowing/whistleblowing/infrastructure/repositories/whistleblowing-report-revision.repository"
import type { WhistleblowingExclusionRepository } from "@open-base/core/whistleblowing/whistleblowing/infrastructure/repositories/whistleblowing-exclusion.repository"
import { omitKeys } from "@open-base/core/lib/utils"
import type { JsonSealer } from "@open-base/core/lib/crypto/json-sealer"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { WhistleblowingExclusionEntity } from "@open-base/core/whistleblowing/whistleblowing/domain/entities/whistleblowing-exclusion.entity"
import { WhistleblowingExclusionValue } from "@open-base/core/whistleblowing/whistleblowing/domain/values/whistleblowing-exclusion.value"

type Deps = Readonly<{
  contents: JsonSealer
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
  /** 担当者の判定（`requireWhistleblowingHandler`）が返した従業員、受け持つ種類、会社の今日。 */
  handler: Readonly<{ employeeId: string; kinds: ReadonlyArray<string>; today: string }>
  decidedByHuman: boolean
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
    const command = new WhistleblowingExclusionValue(
      omitKeys(props, ["key", "handler", "decidedByHuman"]),
    )

    const access = { ...props.handler, contents: this.deps.contents }

    const loaded = await this.deps.exclusionsRepository.load(props.id, props.key, access)

    if (loaded instanceof ApplicationError) {
      return loaded
    }

    if (loaded.replay) {
      return loaded.replay.isSameAs(command)
        ? { id: props.id, revision: loaded.replay.revision }
        : new ConflictError("idempotency_key_reused")
    }

    const state = await this.deps.reportsRepository.readState(props.report_id, access)

    if (state instanceof ApplicationError) {
      return state
    }

    if (!state) {
      return new NotFoundError("whistleblowing_report_not_found")
    }

    // 記録の通報は、要求の通報（合成側が外されていないことを確かめた通報）と同じでなければならない。
    if (loaded.current && loaded.current.reportId !== props.report_id) {
      return new ConflictError("whistleblowing_exclusion_content_fixed")
    }

    if ((loaded.current?.revision ?? 0) !== props.expected_revision) {
      return new ConflictError("catalog_write_conflict")
    }

    const recorder = {
      actorEmployeeId: props.handler.employeeId,
      decidedByHuman: props.decidedByHuman,
    }

    const exclusion = loaded.current
      ? loaded.current.change(command, recorder)
      : WhistleblowingExclusionEntity.open(command, {
          ...recorder,
          targetDesignated:
            props.employee_id !== props.handler.employeeId &&
            (await this.deps.designationReadAdapter.latestFor(props.employee_id)).some(
              (designation) => designation.isOpen,
            ),
          openExists: await this.deps.exclusionsRepository.hasOpen(
            props.report_id,
            props.employee_id,
          ),
        })

    if (exclusion instanceof ApplicationError) {
      return exclusion
    }

    return this.deps.exclusionsRepository.save(exclusion, props.key, access)
  }
}
