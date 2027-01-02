import { ApplicationError, ConflictError } from "@open-base/core/lib/errors"
import type { LaborRateRepository } from "@open-base/core/profitability/profitability/infrastructure/repositories/labor-rate.repository"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { LaborRateChangeValue } from "@open-base/core/profitability/profitability/domain/values/labor-rate-change.value"
import { LaborRateEntity } from "@open-base/core/profitability/profitability/domain/entities/labor-rate.entity"

type Deps = Readonly<{ laborRateRepository: LaborRateRepository }>

type Props = Readonly<{
  id: string
  expected_revision: number
  project_id: string | null
  hourly_yen: number
  effective_on: string
  status: "active" | "withdrawn"
  reason: string
  key: string
  /** 単価の案件が記録されていて、本人が見られるか。会社に共通の単価では真。 */
  isProjectKnown: boolean
}>

/**
 * 標準の時間単価の版を一つ足す。同じ冪等キーの再送は保存済みの版を返し、内容が違えば断る。会社に共通の単価と、案件ごとの
 * 単価のどちらも、同じ日から効くものは一つだけにする。
 */
export class RecordLaborRate {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const command = new LaborRateChangeValue({
      id: props.id,
      expected_revision: props.expected_revision,
      project_id: props.project_id,
      hourly_yen: props.hourly_yen,
      effective_on: props.effective_on,
      status: props.status,
      reason: props.reason,
    })

    const loaded = await this.deps.laborRateRepository.load(props.id, props.key)

    if (loaded.replay) {
      return loaded.replay.version.equals(command)
        ? { id: loaded.replay.id, revision: loaded.replay.revision }
        : new ConflictError("idempotency_key_reused")
    }

    if ((loaded.latest?.revision ?? 0) !== props.expected_revision) {
      return new ConflictError("labor_rate_revision_conflict")
    }

    if (!props.isProjectKnown) {
      return new ConflictError("labor_rate_project_unavailable")
    }

    const rate = loaded.latest ? loaded.latest.change(command) : LaborRateEntity.open(command)

    if (rate instanceof ApplicationError) {
      return rate
    }

    if (
      command.status === "active" &&
      (await this.deps.laborRateRepository.isEffectiveDateTaken(command))
    ) {
      return new ConflictError("labor_rate_effective_date_taken")
    }

    return this.deps.laborRateRepository.save(rate, props.key)
  }
}
