import { ApplicationError, ConflictError, type NotFoundError } from "@open-base/core/lib/errors"
import type { AccidentRepository } from "@open-base/core/safety/accident/infrastructure/repositories/accident.repository"
import { omitKeys } from "@open-base/core/lib/object/omit-keys"
import { sameJson } from "@open-base/core/lib/object/same-json"
import type { Context } from "@open-base/core/lib/database/execution-context"
import type { WriteEffect } from "@open-base/core/lib/database/write-effect"
import { AccidentEntity } from "@open-base/core/safety/accident/domain/entities/accident.entity"

type Deps = Readonly<{
  accidentsRepository: AccidentRepository

  /** 合成側がCompanyの名簿から用意する。 */

  today: string
  /**
   * 被災した従業員がCompanyの名簿にいることを確かめ、保存と同じバッチで同じ条件を確かめる文を返す。退職した人の記録も
   * 残すので、在籍は求めない。
   */
  checkEmployee: (employeeId: string) => Promise<readonly WriteEffect[] | NotFoundError>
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
}>

/**
 * 労働災害の記録の版を一つ足す。同じ冪等キーの再送は保存済みの版を返し、内容が違えば拒否する。最初の版で従業員を確かめ、
 * 読んだ版が保存の時にも最新であることを同じバッチで確かめる。
 */
export class RecordAccident {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const loaded = await this.deps.accidentsRepository.load(props.id, props.key)
    const replay = loaded.replay
    const state = loaded.state
    if (replay)
      return sameJson(replay.snapshot, omitKeys(props, ["key"]))
        ? { id: props.id, revision: replay.revision }
        : new ConflictError("idempotency_key_reused")
    if ((state?.revision ?? 0) !== props.expected_revision)
      return new ConflictError("catalog_write_conflict")
    const accident = AccidentEntity.change(state?.accident ?? null, omitKeys(props, ["key"]), {
      today: this.deps.today,
    })
    if (accident instanceof ApplicationError) return accident
    const references: WriteEffect[] = []
    if (state)
      references.push(this.deps.accidentsRepository.requireRevision(props.id, state.revision))
    else {
      const employee = await this.deps.checkEmployee(props.employee_id)
      if (employee instanceof ApplicationError) return employee
      references.push(...employee)
    }
    return this.deps.accidentsRepository.save(accident, props.key, references)
  }
}
