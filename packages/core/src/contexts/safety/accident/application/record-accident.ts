import { ApplicationError, ConflictError, NotFoundError } from "@open-base/core/lib/errors"
import type { AccidentRepository } from "@open-base/core/safety/accident/infrastructure/repositories/accident.repository"
import { omitKeys, sameJson } from "@open-base/core/lib/utils"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { AccidentEntity } from "@open-base/core/safety/accident/domain/entities/accident.entity"

type Deps = Readonly<{
  accidentsRepository: AccidentRepository
}>

type Props = Readonly<{
  id: string
  expected_revision: number
  employee_id: string
  occurred_at: string
  place: string
  circumstances: string
  outcome: "death" | "absence" | "no_absence"
  absence_days: number | null
  document: { attachment_id: string; sha256: string } | null
  recorded_on: string
  status: "voided" | "recorded"
  reason: string | null
  key: string
  /** 被災した従業員がCompanyの名簿にいるか。退職した人の記録も残すので、在籍は求めない。入口が読んで渡す。 */
  isEmployeeRegistered: boolean
  today: string
}>

/**
 * 労働災害の記録の版を一つ足す。同じ冪等キーの再送は保存済みの版を返し、内容が違えば拒否する。最初の版で従業員が
 * 名簿にいることを確かめる。
 */
export class RecordAccident {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const change = omitKeys(props, ["key", "isEmployeeRegistered", "today"])
    const loaded = await this.deps.accidentsRepository.load(props.id, props.key)
    const replay = loaded.replay
    const state = loaded.state

    if (replay) {
      return sameJson(replay.snapshot, change)
        ? { id: props.id, revision: replay.revision }
        : new ConflictError("idempotency_key_reused")
    }

    if ((state?.revision ?? 0) !== props.expected_revision) {
      return new ConflictError("catalog_write_conflict")
    }

    const accident = AccidentEntity.change(state?.accident ?? null, change, {
      today: props.today,
    })

    if (accident instanceof ApplicationError) {
      return accident
    }

    if (!state && !props.isEmployeeRegistered) {
      return new NotFoundError("employee_not_found")
    }

    return this.deps.accidentsRepository.save(accident, props.key)
  }
}
