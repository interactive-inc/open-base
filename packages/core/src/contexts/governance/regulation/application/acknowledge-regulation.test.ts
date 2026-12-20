import { expect, test } from "vitest"
import { acknowledgeRegulation } from "@open-base/core/governance/regulation/application/acknowledge-regulation"
import type { RegulationEvent } from "@open-base/core/governance/regulation/domain/regulation-event"
import type { RegulationAcknowledgment } from "@open-base/core/governance/regulation/infrastructure/repositories/regulation-acknowledgment.repository"
import { establishedOf } from "@open-base/core/governance/regulation/domain/regulation.test-support"

const { drafted, established } = establishedOf()
const employee = crypto.randomUUID()
const notice: RegulationEvent = {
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
}
const retraction: RegulationEvent = {
  ...notice,
  id: crypto.randomUUID(),
  kind: "retracted",
  method: null,
  retracts_id: notice.id,
  note: "Wrong",
}

function fake(
  state: {
    events?: RegulationEvent[]
    target?: typeof established | null
    replay?: RegulationAcknowledgment | null
    existing?: RegulationAcknowledgment | null
  } = {},
) {
  const saved: string[] = []
  const context = {
    regulations: {
      find: async () => ({
        head: established,
        target: state.target === undefined ? established : state.target,
      }),
    },
    events: { list: async () => state.events ?? [notice] },
    acknowledgments: {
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
    },
  }
  return { context, saved }
}

test("周知を記録した確定の版を、本人の確認として一度だけ記録する", async () => {
  const { context, saved } = fake()
  expect(
    await acknowledgeRegulation(context, established.id, { revision: 2 }, "key", employee),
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
    await acknowledgeRegulation(again.context, established.id, { revision: 2 }, "other", employee),
  ).toEqual(existing)
  expect(again.saved).toEqual([])
  const reused = fake({ replay: { ...existing, revision: 1 } })
  expect(
    await acknowledgeRegulation(reused.context, established.id, { revision: 2 }, "key", employee),
  ).toBe("idempotency_key_reused")
})

test("確定していない版と、周知を取り消した版は規程が無いときと同じに扱う", async () => {
  const draft = fake({ target: drafted })
  expect(
    await acknowledgeRegulation(draft.context, established.id, { revision: 1 }, "key", employee),
  ).toBe("regulation_not_found")
  const retracted = fake({ events: [notice, retraction] })
  expect(
    await acknowledgeRegulation(
      retracted.context,
      established.id,
      { revision: 2 },
      "key",
      employee,
    ),
  ).toBe("regulation_not_found")
  expect([...draft.saved, ...retracted.saved]).toEqual([])
})
