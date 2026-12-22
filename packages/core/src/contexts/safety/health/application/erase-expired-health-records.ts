import { ApplicationError, ForbiddenError } from "@open-base/core/lib/errors"
import type { HealthErasureRepository } from "@open-base/core/safety/health/infrastructure/repositories/health-erasure.repository"
import type { Context } from "@open-base/core/lib/database/execution-context"
import type { WriteEffect } from "@open-base/core/lib/database/write-effect"
import { HealthRetention } from "@open-base/core/safety/health/lib/retention/health-retention"

type HealthErasureAccess<Effect> = Readonly<{
  guards: ReadonlyArray<Effect>
  accountId: string
  requestId: string
  now: Date
}>

type Deps = Readonly<{
  access: HealthErasureAccess<WriteEffect>
  erasuresRepository: HealthErasureRepository
}>

/**
 * 消去の結果。消した記録の数と、保存の期間の中にあって残した記録の数と、そのうち最も遅い保存の最後の日。期間の定めの
 * 無い記録は従業員を指さないので数えない。記録の識別子と中身は返さない。
 */
type HealthErasureResult = Readonly<{
  erased: number
  retained: number
  retained_until: string | null
}>

type Props = Readonly<{
  employee_id: string
  privacy_action_id: string
  context: Readonly<{ today: string; decidedByHuman: boolean }>
}>

/**
 * 個人情報の請求の対応から引き渡された消去を行う。従業員の健康の記録のうち、保存の最後の日を過ぎた記録だけを消し、
 * 期間の中の記録は残して数と最後の日を返す。人の本人の要求だけを受ける。消去の行はtriggerでも期間を確かめる。
 */
export class EraseExpiredHealthRecords {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }

  async execute(props: Props): Promise<HealthErasureResult | ApplicationError> {
    if (!props.context.decidedByHuman) {
      return new ForbiddenError("health_human_required")
    }

    const candidates = await this.deps.erasuresRepository.readCandidates(
      props.employee_id,
      this.deps.access,
    )

    const expired = []
    const retained: string[] = []

    for (const candidate of candidates) {
      const until = HealthRetention.healthRetainUntil(candidate.type, candidate.lastRecordedOn)

      if (until === null) {
        continue
      }

      if (props.context.today > until) {
        expired.push({ ...candidate, retainUntil: until })
      } else {
        retained.push(until)
      }
    }

    if (expired.length > 0) {
      const erased = await this.deps.erasuresRepository.erase(
        expired,
        {
          employeeId: props.employee_id,
          privacyActionId: props.privacy_action_id,
          today: props.context.today,
        },
        this.deps.access,
      )

      if (erased instanceof ApplicationError) {
        return erased
      }
    }

    return {
      erased: expired.length,
      retained: retained.length,
      retained_until: retained.length ? retained.reduce((a, b) => (a > b ? a : b)) : null,
    }
  }
}
