import { ConflictError, NotFoundError } from "@open-base/core/lib/errors"
import { repositoryFake, unitContext } from "@open-base/core/lib/database/context.test-support"
import { RegulationRepository } from "@open-base/core/governance/regulation/infrastructure/repositories/regulation.repository"
import { RegulationEventRepository } from "@open-base/core/governance/regulation/infrastructure/repositories/regulation-event.repository"
import { RegulationAcknowledgmentRepository } from "@open-base/core/governance/regulation/infrastructure/repositories/regulation-acknowledgment.repository"
import { expect, test } from "vitest"
import { AcknowledgeRegulation } from "@open-base/core/governance/regulation/application/acknowledge-regulation"
import { RegulationEventEntity } from "@open-base/core/governance/regulation/domain/entities/regulation-event.entity"
import { establishedOf } from "@open-base/core/governance/regulation/test/regulation.test-support"

type RegulationAcknowledgment = Readonly<{
  regulation_id: string
  revision: number
  employee_id: string
  acknowledged_at: string
}>

const { drafted, established } = establishedOf()
const employee = crypto.randomUUID()
const noticed = {
  id: crypto.randomUUID(),
  regulation_id: established.id,
  revision: 2,
  kind: "notified",
  occurred_on: "2027-03-25",
  method: "posting",
  note: null,
  employee_id: null,
  retracts_id: null,
  recorded_at: "2027-03-25T00:00:00.000Z",
} as const
const notice = new RegulationEventEntity(noticed)
const retraction = new RegulationEventEntity({
  ...noticed,
  id: crypto.randomUUID(),
  kind: "retracted",
  method: null,
  retracts_id: notice.id,
  note: "Wrong",
})

function fake(
  state: {
    events?: RegulationEventEntity[]
    target?: typeof established | null
    replay?: RegulationAcknowledgment | null
    existing?: RegulationAcknowledgment | null
  } = {},
) {
  const saved: string[] = []
  const context = {
    regulationsRepository: repositoryFake(RegulationRepository, {
      find: async () => ({
        head: established,
        target: state.target === undefined ? established : state.target,
      }),
    }),
    eventsRepository: repositoryFake(RegulationEventRepository, {
      list: async () => state.events ?? [notice],
    }),
    acknowledgmentsRepository: repositoryFake(RegulationAcknowledgmentRepository, {
      load: async () => ({ replay: state.replay ?? null, existing: state.existing ?? null }),
      save: async (input: { id: string; revision: number; employeeId: string }) => {
        saved.push(`${input.id}:${input.revision}:${input.employeeId}`)
        return {
          regulation_id: input.id,
          revision: input.revision,
          employee_id: input.employeeId,
          acknowledged_at: "2027-04-01T00:00:00.000Z",
        }
      },
    }),
  }
  return { context, saved }
}

test("周知を記録した確定の版を、本人の確認として一度だけ記録する", async () => {
  const { context, saved } = fake()
  expect(
    await new AcknowledgeRegulation(unitContext, context).execute({
      regulationId: established.id,
      revision: 2,
      key: "key",
      employeeId: employee,
    }),
  ).toMatchObject({ revision: 2, employee_id: employee })
  expect(saved).toEqual([`${established.id}:2:${employee}`])
  const existing = {
    regulation_id: established.id,
    revision: 2,
    employee_id: employee,
    acknowledged_at: "2027-03-30T00:00:00.000Z",
  }
  const again = fake({ existing })
  expect(
    await new AcknowledgeRegulation(unitContext, again.context).execute({
      regulationId: established.id,
      revision: 2,
      key: "other",
      employeeId: employee,
    }),
  ).toEqual(existing)
  expect(again.saved).toEqual([])
  const reused = fake({ replay: { ...existing, revision: 1 } })
  const idempotencyKeyReused = await new AcknowledgeRegulation(unitContext, reused.context).execute(
    {
      regulationId: established.id,
      revision: 2,
      key: "key",
      employeeId: employee,
    },
  )
  expect(idempotencyKeyReused).toBeInstanceOf(ConflictError)
  expect(idempotencyKeyReused).toMatchObject({ code: "idempotency_key_reused" })
})

test("確定していない版と、周知を取り消した版は規程が無いときと同じに扱う", async () => {
  const draft = fake({ target: drafted })
  const regulationNotFound = await new AcknowledgeRegulation(unitContext, draft.context).execute({
    regulationId: established.id,
    revision: 1,
    key: "key",
    employeeId: employee,
  })
  expect(regulationNotFound).toBeInstanceOf(NotFoundError)
  expect(regulationNotFound).toMatchObject({ code: "regulation_not_found" })
  const retracted = fake({ events: [notice, retraction] })
  const regulationNotFound2 = await new AcknowledgeRegulation(
    unitContext,
    retracted.context,
  ).execute({
    regulationId: established.id,
    revision: 2,
    key: "key",
    employeeId: employee,
  })
  expect(regulationNotFound2).toBeInstanceOf(NotFoundError)
  expect(regulationNotFound2).toMatchObject({ code: "regulation_not_found" })
  expect([...draft.saved, ...retracted.saved]).toEqual([])
})
