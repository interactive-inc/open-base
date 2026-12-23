import { ApplicationError, ConflictError, NotFoundError } from "@open-base/core/lib/errors"
import type { RegulationRepository } from "@open-base/core/governance/regulation/infrastructure/repositories/regulation.repository"
import type { RegulationEventRepository } from "@open-base/core/governance/regulation/infrastructure/repositories/regulation-event.repository"
import type { RegulationAcknowledgmentRepository } from "@open-base/core/governance/regulation/infrastructure/repositories/regulation-acknowledgment.repository"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { regulationEventRules } from "@open-base/core/governance/regulation/lib/regulation-event-rules"

type Deps = Readonly<{
  regulationsRepository: RegulationRepository
  eventsRepository: RegulationEventRepository
  acknowledgmentsRepository: RegulationAcknowledgmentRepository
}>

type Props = Readonly<{ revision: number; regulationId: string; key: string; employeeId: string }>

/**
 * 従業員が、周知を記録した確定の版を確認したことを記録する。同じ冪等キーの再送と、同じ版の二度目の確認は記録済みの
 * 確認を返す。確定していない版と、取り消していない周知の記録の無い版は、規程が無いときと同じに扱う。
 */
export class AcknowledgeRegulation {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const target = {
      id: props.regulationId,
      revision: props.revision,
      employeeId: props.employeeId,
    }

    const loaded = await this.deps.acknowledgmentsRepository.load({ ...target, key: props.key })

    if (loaded.replay) {
      return loaded.replay.regulation_id === props.regulationId &&
        loaded.replay.revision === props.revision &&
        loaded.replay.employee_id === props.employeeId
        ? loaded.replay
        : new ConflictError("idempotency_key_reused")
    }

    if (loaded.existing) {
      return loaded.existing
    }

    const version = (await this.deps.regulationsRepository.find(props.regulationId, props.revision))
      .target

    const events = await this.deps.eventsRepository.list(props.regulationId)

    const noticed = events.some(
      (event) =>
        event.kind === "notified" &&
        event.revision === props.revision &&
        regulationEventRules.isStandingEvent(event, events),
    )

    if (version?.status !== "established" || !noticed) {
      return new NotFoundError("regulation_not_found")
    }

    const saved = await this.deps.acknowledgmentsRepository.save(target, props.key)

    if (!(saved instanceof ApplicationError)) {
      return saved
    }

    const again = await this.deps.acknowledgmentsRepository.load({ ...target, key: props.key })

    return again.replay ?? again.existing ?? saved
  }
}
