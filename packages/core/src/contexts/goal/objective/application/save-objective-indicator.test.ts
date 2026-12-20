import { expect, test } from "vitest"
import { saveObjectiveIndicator } from "@open-base/core/goal/objective/application/save-objective-indicator"
import type { ObjectiveIndicatorEntity } from "@open-base/core/goal/objective/domain/entities/objective-indicator.entity"
import type { ObjectiveSnapshot } from "@open-base/core/goal/objective/domain/entities/objective.entity"
import type { ObjectiveIndicatorCommand } from "@open-base/core/goal/objective/domain/objective-command"

const owner = crypto.randomUUID()
const viewer = crypto.randomUUID()
const objective: ObjectiveSnapshot = {
  id: crypto.randomUUID(),
  expected_revision: 0,
  level: "company",
  title: "Promote women into management",
  description: "",
  organization_id: crypto.randomUUID(),
  owner_id: owner,
  starts_on: "2027-04-01",
  ends_on: "2030-03-31",
  parent: null,
  visibility: { organization: false, viewer_ids: [viewer] },
  action: "register",
  reason: "Action plan",
  created_by: owner,
  status: "active",
}
const command: ObjectiveIndicatorCommand = {
  id: crypto.randomUUID(),
  expected_revision: 0,
  objective_id: objective.id,
  name: "Share of women in management",
  definition: "Women among section managers and above",
  unit: "%",
  method: "Headcount on the last day of the fiscal year",
  scale: 1,
  target: "30.0",
  action: "define",
  reason: "Action plan",
}
const guard = {} as D1PreparedStatement

function fake(found: ObjectiveSnapshot | null = objective) {
  const saved: Array<{ indicator: ObjectiveIndicatorEntity; references: readonly unknown[] }> = []
  const context = {
    indicators: {
      load: async () => ({ replay: null, latest: null }),
      save: async (
        indicator: ObjectiveIndicatorEntity,
        _key: string,
        references: readonly D1PreparedStatement[],
      ) => {
        saved.push({ indicator, references })
        return { id: indicator.snapshot.id, revision: 1 }
      },
    },
    objectives: {
      latest: async () => (found ? { revision: 1, snapshot: found } : null),
      requireManageable: () => guard,
    },
  }
  return { context, saved }
}

test("指標は目標を管理する人だけが足し、管理できることを同じバッチで確かめる", async () => {
  const { context, saved } = fake()
  const as = (employeeId: string) => ({ viewer: { employeeId, organizationUnitId: null } })
  expect(await saveObjectiveIndicator(context, command, "key", as(owner))).toEqual({
    id: command.id,
    revision: 1,
  })
  expect(saved[0]?.references).toEqual([guard])
  expect(await saveObjectiveIndicator(context, command, "key", as(viewer))).toBe(
    "objective_manager_required",
  )
  expect(await saveObjectiveIndicator(context, command, "key", as(crypto.randomUUID()))).toBe(
    "objective_unavailable",
  )
  const closed = fake({ ...objective, status: "closed" })
  expect(await saveObjectiveIndicator(closed.context, command, "key", as(owner))).toBe(
    "objective_finalized",
  )
  expect(await saveObjectiveIndicator(fake(null).context, command, "key", as(owner))).toBe(
    "objective_unavailable",
  )
  expect(saved).toHaveLength(1)
})
