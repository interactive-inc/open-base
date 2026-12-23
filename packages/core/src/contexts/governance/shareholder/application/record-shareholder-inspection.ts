import { ApplicationError, ConflictError } from "@open-base/core/lib/errors"
import type { ShareholderInspectionRepository } from "@open-base/core/governance/shareholder/infrastructure/repositories/shareholder-inspection.repository"
import { sameJson } from "@open-base/core/lib/utils"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { ShareholderInspectionValue } from "@open-base/core/governance/shareholder/domain/values/shareholder-inspection.value"
import { ShareholderInspectionEntity } from "@open-base/core/governance/shareholder/domain/entities/shareholder-inspection.entity"

type Deps = Readonly<{
  inspectionsRepository: ShareholderInspectionRepository
}>

type Props = Readonly<{
  id: string
  expected_revision: number
  requester: { type: "other" | "shareholder" | "creditor"; name: string }
  kinds: ("inspection" | "copy")[]
  stated_reason: string
  received_on: string
  status: "received" | "refused" | "complied"
  responded_on: string | null
  refusal_reason:
    | "purpose_other_than_rights"
    | "obstruction_or_common_interest"
    | "selling_information"
    | "sold_information_within_two_years"
    | null
  note: string | null
  key: string
  today: string
  /** 要求が人の本人から来たか。 */
  decidedByHuman: boolean
}>

/**
 * 閲覧と謄写の請求の版を一つ足す。同じ冪等キーの再送は保存済みの版を返し、内容が違えば拒否する。拒んだ記録は人の本人
 * だけが残せる。版の競合は保存の側で後の方を取り消す。
 */
export class RecordShareholderInspection {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const command = new ShareholderInspectionValue({
      id: props.id,
      expected_revision: props.expected_revision,
      requester: props.requester,
      kinds: props.kinds,
      stated_reason: props.stated_reason,
      received_on: props.received_on,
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
      : ShareholderInspectionEntity.open(command, context)

    if (inspection instanceof ApplicationError) {
      return inspection
    }

    return this.deps.inspectionsRepository.save(inspection, props.key)
  }
}
