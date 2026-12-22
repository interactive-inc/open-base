import { ApplicationError, ConflictError } from "@open-base/core/lib/errors"
import type { PostingRepository } from "@open-base/core/talent/recruitment/infrastructure/repositories/posting.repository"
import { omitKeys } from "@open-base/core/lib/object/omit-keys"
import { sameJson } from "@open-base/core/lib/object/same-json"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { PostingEntity } from "@open-base/core/talent/recruitment/domain/entities/posting.entity"

type Deps = Readonly<{
  postingRepository: PostingRepository
  employeeId: string
  active: (employeeIds: string[]) => Promise<boolean>
}>

type Props = Readonly<{
  id: string
  expected_revision: number
  name: string
  conditions: {
    employer: string
    duties: string
    duties_scope: string
    work_place: string
    work_place_scope: string
    contract:
      | { type: "indefinite" }
      | {
          type: "fixed"
          term: string
          renewal: string
          renewal_limit: string | null
          conversion: string | null
        }
    part_time: boolean
    dispatch: boolean
    trial_period: string | null
    hours: string
    holidays: string
    wages: string
    insurance: string
    smoking: string
    non_regular: {
      pay_raise: boolean
      retirement_allowance: boolean
      bonus: boolean
      consultation_contact: string
      treatment_explanation: string
    } | null
  }
  stages: string[]
  selectors: string[]
  retention_days: number
  status: "closed" | "open"
  change:
    | { type: "opened" }
    | { type: "revised" }
    | { type: "corrected" }
    | { type: "closed" }
    | { type: "reopened" }
  reason: string
  key: string
}>

/**
 * 求人の版を一つ足す。同じ冪等キーの再送は保存済みの版を返し、内容が違えば拒否する。
 * 選考に関わる人は在籍している従業員に限り、変える人自身がその一人でなければならない。
 */
export class RecordPosting {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const loaded = await this.deps.postingRepository.load(props.id, props.key)
    const replay = loaded.replay
    const latest = loaded.latest
    if (replay)
      return sameJson(replay.snapshot, omitKeys(props, ["key"]))
        ? { id: props.id, revision: replay.revision }
        : new ConflictError("idempotency_key_reused")
    const posting = PostingEntity.change(latest, omitKeys(props, ["key"]), this.deps.employeeId)
    if (posting instanceof ApplicationError) return posting
    if (props.status === "open" && !(await this.deps.active(props.selectors)))
      return new ConflictError("recruitment_selector_unavailable")
    return this.deps.postingRepository.save(posting, props.key)
  }
}
