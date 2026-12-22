import { ApplicationError, ConflictError, NotFoundError } from "@open-base/core/lib/errors"
import type { ResolutionInspectionRepository } from "@open-base/core/governance/resolution/infrastructure/repositories/resolution-inspection.repository"
import { omitKeys, sameJson } from "@open-base/core/lib/utils"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { ResolutionInspectionEntity } from "@open-base/core/governance/resolution/domain/entities/resolution-inspection.entity"

type Deps = Readonly<{
  inspectionsRepository: ResolutionInspectionRepository
}>

type Props = Readonly<{
  id: string
  expected_revision: number
  target:
    | { type: "minutes"; meeting_id: string }
    | { type: "written_resolution"; written_resolution_id: string }
  requester: {
    type: "other" | "shareholder" | "creditor" | "parent_company_member"
    name: string
  }
  kinds: ("inspection" | "copy")[]
  stated_reason: string
  received_on: string
  court_permission: string | null
  status: "received" | "refused" | "complied"
  responded_on: string | null
  refusal_reason: string | null
  note: string | null
  key: string
  today: string
  /** 要求が人の本人から来たか。 */
  decidedByHuman: boolean
}>

/**
 * 議事録か決議の省略の書面の閲覧と謄写の請求の版を一つ足す。同じ冪等キーの再送は保存済みの版を返し、内容が違えば拒否する。
 * 請求の対象が記録されていなければ記録しない。拒んだ記録は人の本人だけが残せる。版の競合は保存の側で後の方を取り消す。
 */
export class RecordResolutionInspection {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const command = omitKeys(props, ["key", "today", "decidedByHuman"])
    const loaded = await this.deps.inspectionsRepository.load(props.id, props.key)
    const replay = loaded.replay
    const latest = loaded.latest

    if (replay) {
      return sameJson(replay.snapshot, command)
        ? { id: props.id, revision: replay.revision }
        : new ConflictError("idempotency_key_reused")
    }

    const inspection = ResolutionInspectionEntity.change(latest, command, {
      today: props.today,
      decidedByHuman: props.decidedByHuman,
    })

    if (inspection instanceof ApplicationError) {
      return inspection
    }

    if (!(await this.deps.inspectionsRepository.isKnownTarget(props.target))) {
      return props.target.type === "minutes"
        ? new NotFoundError("resolution_minutes_not_found")
        : new NotFoundError("resolution_written_not_found")
    }

    return this.deps.inspectionsRepository.save(inspection, props.key)
  }
}
