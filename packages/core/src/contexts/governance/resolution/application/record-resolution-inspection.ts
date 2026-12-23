import { ApplicationError, ConflictError, NotFoundError } from "@open-base/core/lib/errors"
import type { ResolutionInspectionRepository } from "@open-base/core/governance/resolution/infrastructure/repositories/resolution-inspection.repository"
import { sameJson } from "@open-base/core/lib/utils"
import { ResolutionInspectionValue } from "@open-base/core/governance/resolution/domain/values/resolution-inspection.value"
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
    const command = new ResolutionInspectionValue({
      id: props.id,
      expected_revision: props.expected_revision,
      target: props.target,
      requester: props.requester,
      kinds: props.kinds,
      stated_reason: props.stated_reason,
      received_on: props.received_on,
      court_permission: props.court_permission,
      status: props.status,
      responded_on: props.responded_on,
      refusal_reason: props.refusal_reason,
      note: props.note,
    })

    const loaded = await this.deps.inspectionsRepository.load(props.id, props.key)

    if (loaded.replay) {
      return sameJson(loaded.replay.version, command)
        ? { id: loaded.replay.id, revision: loaded.replay.revision }
        : new ConflictError("idempotency_key_reused")
    }

    const context = { today: props.today, decidedByHuman: props.decidedByHuman }

    const inspection = loaded.latest
      ? loaded.latest.change(command, context)
      : ResolutionInspectionEntity.open(command, context)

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
