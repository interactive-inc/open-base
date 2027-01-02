import { ApplicationError, ForbiddenError } from "@open-base/core/lib/errors"
import type { HealthErasureRepository } from "@open-base/core/safety/health/infrastructure/repositories/health-erasure.repository"
import type { JsonSealer } from "@open-base/core/lib/crypto/json-sealer"
import type { SubmissionEvidence } from "@open-base/core/approval/workflow/domain/values/submission-evidence.value"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { HealthRetentionValue } from "@open-base/core/safety/health/domain/values/health-retention.value"

type Deps = Readonly<{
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
  context: Readonly<{
    today: string
    decidedByHuman: boolean
    request?: Readonly<{
      requestId: string
      preservationReference: string
      contents: JsonSealer
      procedure: string | undefined
      submission: SubmissionEvidence | ApplicationError | null
      applicationNumber: number | null
      preview: boolean
    }>
  }>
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

  async execute(props: Props) {
    if (!props.context.decidedByHuman) {
      return new ForbiddenError("health_human_required")
    }

    const candidates = await this.deps.erasuresRepository.readCandidates(props.employee_id)

    const expired = []
    const retained: string[] = []

    for (const candidate of candidates) {
      const until = new HealthRetentionValue({
        type: candidate.type,
        last_recorded_on: candidate.lastRecordedOn,
      }).retainUntil

      if (until === null) {
        continue
      }

      if (props.context.today > until) {
        expired.push({ ...candidate, retainUntil: until })
      } else {
        retained.push(until)
      }
    }

    const counts: HealthErasureResult = {
      erased: expired.length,
      retained: retained.length,
      retained_until: retained.length ? retained.reduce((a, b) => (a > b ? a : b)) : null,
    }

    if (props.context.request) {
      const result = await this.deps.erasuresRepository.prepareForRequest(expired, candidates, {
        ...props.context.request,
        employeeId: props.employee_id,
        privacyActionId: props.privacy_action_id,
        today: props.context.today,
      })

      return result instanceof ApplicationError ? result : { ...result, counts }
    }

    if (expired.length > 0) {
      const erased = await this.deps.erasuresRepository.erase(expired, {
        employeeId: props.employee_id,
        privacyActionId: props.privacy_action_id,
        today: props.context.today,
      })

      if (erased instanceof ApplicationError) {
        return erased
      }
    }

    return counts
  }
}
