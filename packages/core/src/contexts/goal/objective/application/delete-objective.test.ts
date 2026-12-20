import { expect, test } from "vitest"
import { deleteObjective } from "@open-base/core/goal/objective/application/delete-objective"
import type { ObjectiveSnapshot } from "@open-base/core/goal/objective/domain/entities/objective.entity"

const owner = crypto.randomUUID()
const viewer = crypto.randomUUID()
const objective: ObjectiveSnapshot = {
  id: crypto.randomUUID(),
  expected_revision: 1,
  level: "company",
  title: "Promote women into management",
  description: "",
  organization_id: crypto.randomUUID(),
  owner_id: owner,
  starts_on: "2027-04-01",
  ends_on: "2030-03-31",
  parent: null,
  visibility: { organization: false, viewer_ids: [viewer] },
  action: "close",
  created_by: owner,
  status: "closed",
}
const unreferenced = {} as D1PreparedStatement

function fake(
  result:
    | { id: string; deleted_revisions: number }
    | "catalog_record_unavailable"
    | "catalog_revision_conflict"
    | "catalog_record_referenced"
    | "reference_unavailable" = { id: objective.id, deleted_revisions: 2 },
) {
  const deleted: unknown[] = []
  const context = {
    objectives: {
      latest: async (id: string) =>
        id === objective.id ? { revision: 2, snapshot: objective } : null,
      delete: async (
        command: unknown,
        employeeId: string,
        references: readonly D1PreparedStatement[],
      ) => {
        deleted.push({ command, employeeId, references })
        return result
      },
    },
  }
  const preparation = (employeeId: string) => ({
    viewer: { employeeId, organizationUnitId: null },
    unreferenced: () => [unreferenced],
  })
  return { context, preparation, deleted }
}

test("登録した人か責任者が、閉じた目標も他の業務の参照が無いことを同じバッチで確かめて消せる", async () => {
  const { context, preparation, deleted } = fake()
  const command = { id: objective.id, expected_revision: 2 }
  expect(await deleteObjective(context, command, preparation(owner))).toEqual({
    id: objective.id,
    deleted_revisions: 2,
  })
  expect(deleted).toEqual([{ command, employeeId: owner, references: [unreferenced] }])
})

test("閲覧できない人には無い目標、閲覧者には管理者が要ると返し、古い版では消さない", async () => {
  const { context, preparation, deleted } = fake()
  const command = { id: objective.id, expected_revision: 2 }
  expect(await deleteObjective(context, command, preparation(crypto.randomUUID()))).toBe(
    "objective_unavailable",
  )
  expect(await deleteObjective(context, command, preparation(viewer))).toBe(
    "objective_manager_required",
  )
  expect(
    await deleteObjective(context, { ...command, expected_revision: 1 }, preparation(owner)),
  ).toBe("objective_revision_conflict")
  expect(
    await deleteObjective(
      context,
      { id: crypto.randomUUID(), expected_revision: 1 },
      preparation(owner),
    ),
  ).toBe("objective_unavailable")
  expect(deleted).toEqual([])
})

test("上位に置く目標、指標、実績値、他の業務からの参照が残れば参照として断る", async () => {
  const command = { id: objective.id, expected_revision: 2 }
  for (const result of ["catalog_record_referenced", "reference_unavailable"] as const) {
    const { context, preparation } = fake(result)
    expect(await deleteObjective(context, command, preparation(owner))).toBe("objective_referenced")
  }
  const { context, preparation } = fake("catalog_revision_conflict")
  expect(await deleteObjective(context, command, preparation(owner))).toBe(
    "objective_revision_conflict",
  )
})
