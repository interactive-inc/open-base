import { ApplicationError, ConflictError, NotFoundError } from "@open-base/core/lib/errors"
import type { LeadRepository } from "@open-base/core/marketing/lead/infrastructure/repositories/lead.repository"
import type { Context } from "@open-base/core/lib/database/execution-context"

type Deps = Readonly<{
  leadRepository: LeadRepository
}>

type Props = Readonly<{
  id: string
  expected_revision: number
  /** 取引の相手の組織と人物。入口が、記録したか、記録されていることを確かめて渡す。 */
  organization_id: string | null
  person_id: string | null
  /** 取引を始めた日。会社の今日。 */
  converted_on: string
  key: string
}>

/**
 * リードを、取引を始めた状態にする。相手の組織と人物、取引先、商談を全て記録した後に、最後に呼ぶ。先に閉じると、途中で
 * 止まったときに、記録の足りない相手が取引を始めたことになる。同じ冪等キーの再送は保存済みの版を返し、内容が違えば拒否する。
 */
export class ConvertLead {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const loaded = await this.deps.leadRepository.load(props.id, props.key)

    if (loaded.replay) {
      return loaded.replay.isConversionOf(props)
        ? { id: loaded.replay.id, revision: loaded.replay.revision }
        : new ConflictError("idempotency_key_reused")
    }

    if (loaded.latest === null) {
      return new NotFoundError("lead_not_found")
    }

    const lead = loaded.latest.convert(props)

    if (lead instanceof ApplicationError) {
      return lead
    }

    return this.deps.leadRepository.save(lead, props.key)
  }
}
