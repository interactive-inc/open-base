import {
  regulationAcknowledgmentCommandSchema,
  type RegulationAcknowledgmentCommand,
} from "@open-base/core/governance/regulation/domain/regulation-command"
import { isStandingEvent } from "@open-base/core/governance/regulation/domain/regulation-event"
import type { RegulationRepository } from "@open-base/core/governance/regulation/infrastructure/repositories/regulation.repository"
import type { RegulationEventRepository } from "@open-base/core/governance/regulation/infrastructure/repositories/regulation-event.repository"
import type { RegulationAcknowledgmentRepository } from "@open-base/core/governance/regulation/infrastructure/repositories/regulation-acknowledgment.repository"

type Context = Readonly<{
  regulations: Pick<RegulationRepository, "find">
  events: Pick<RegulationEventRepository, "list">
  acknowledgments: Pick<RegulationAcknowledgmentRepository, "load" | "save">
}>

/**
 * 従業員が、周知を記録した確定の版を確認したことを記録する。同じ冪等キーの再送と、同じ版の二度目の確認は記録済みの
 * 確認を返す。確定していない版と、取り消していない周知の記録の無い版は、規程が無いときと同じに扱う。
 */
export async function acknowledgeRegulation(
  c: Context,
  regulationId: string,
  input: RegulationAcknowledgmentCommand,
  key: string,
  employeeId: string,
) {
  const { revision } = regulationAcknowledgmentCommandSchema.parse(input)
  const target = { id: regulationId, revision, employeeId }
  const { replay, existing } = await c.acknowledgments.load({ ...target, key })
  if (replay)
    return replay.regulation_id === regulationId &&
      replay.revision === revision &&
      replay.employee_id === employeeId
      ? replay
      : "idempotency_key_reused"
  if (existing) return existing
  const { target: version } = await c.regulations.find(regulationId, revision)
  const events = await c.events.list(regulationId)
  const noticed = events.some(
    (event) =>
      event.kind === "notified" && event.revision === revision && isStandingEvent(event, events),
  )
  if (version?.status !== "established" || !noticed) return "regulation_not_found"
  const saved = await c.acknowledgments.save(target, key)
  if (saved !== "regulation_changed") return saved
  const again = await c.acknowledgments.load({ ...target, key })
  return again.replay ?? again.existing ?? saved
}
