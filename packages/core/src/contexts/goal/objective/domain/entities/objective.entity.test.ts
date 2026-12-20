import { expect, test } from "vitest"
import { ObjectiveEntity } from "@open-base/core/goal/objective/domain/entities/objective.entity"
import type { ObjectiveCommand } from "@open-base/core/goal/objective/domain/objective-command"

const creator = crypto.randomUUID()
const owner = crypto.randomUUID()
const registered: ObjectiveCommand = {
  id: crypto.randomUUID(),
  expected_revision: 0,
  level: "organization",
  title: "Raise the retention rate",
  description: "",
  organization_id: crypto.randomUUID(),
  owner_id: owner,
  starts_on: "2027-04-01",
  ends_on: "2028-03-31",
  parent: null,
  visibility: { organization: false, viewer_ids: [] },
  action: "register",
  reason: "Annual plan",
}

function saved(command: ObjectiveCommand = registered) {
  const entity = ObjectiveEntity.change(null, command, { employeeId: creator })
  if (typeof entity === "string") throw new Error(entity)
  return entity.snapshot
}

test("登録は版0の register だけで、登録した人を固定し、組織、責任者、閲覧者、上位の目標を確かめる", () => {
  const viewer = crypto.randomUUID()
  const parent = { id: crypto.randomUUID(), revision: 1 }
  expect(
    ObjectiveEntity.change(
      null,
      { ...registered, parent, visibility: { organization: true, viewer_ids: [viewer] } },
      { employeeId: creator },
    ),
  ).toMatchObject({
    snapshot: { created_by: creator, status: "active" },
    checksOrganization: true,
    checksOwner: true,
    addedViewers: [viewer],
    checksParent: true,
  })
  expect(
    ObjectiveEntity.change(null, { ...registered, action: "amend" }, { employeeId: creator }),
  ).toBe("invalid_objective_transition")
  expect(
    ObjectiveEntity.change(null, { ...registered, expected_revision: 1 }, { employeeId: creator }),
  ).toBe("objective_revision_conflict")
})

test("期間の前後、会社の目標の上位、自分を上位にする指定はスキーマが拒否する", () => {
  expect(() =>
    ObjectiveEntity.change(null, { ...registered, ends_on: "2027-03-31" }, { employeeId: creator }),
  ).toThrow()
  expect(() =>
    ObjectiveEntity.change(
      null,
      { ...registered, level: "company", parent: { id: crypto.randomUUID(), revision: 1 } },
      { employeeId: creator },
    ),
  ).toThrow()
  expect(() =>
    ObjectiveEntity.change(
      null,
      { ...registered, parent: { id: registered.id, revision: 1 } },
      { employeeId: creator },
    ),
  ).toThrow()
})

test("変更は登録した人か今の責任者だけで、変えない組織や責任者は確かめ直さない", () => {
  const previous = saved()
  const amend = { ...registered, expected_revision: 1, action: "amend" as const, title: "New" }
  expect(ObjectiveEntity.change(previous, amend, { employeeId: crypto.randomUUID() })).toBe(
    "objective_manager_required",
  )
  expect(ObjectiveEntity.change(previous, amend, { employeeId: owner })).toMatchObject({
    snapshot: { created_by: creator, title: "New" },
    checksOrganization: false,
    checksOwner: false,
    addedViewers: [],
    checksParent: false,
  })
  expect(
    ObjectiveEntity.change(
      previous,
      { ...amend, level: "company" as const },
      { employeeId: creator },
    ),
  ).toBe("invalid_objective_transition")
})

test("閉じると取り消すは内容を変えず、閉じた目標には版を足さない", () => {
  const previous = saved()
  const close = { ...registered, expected_revision: 1, action: "close" as const, reason: "Done" }
  expect(
    ObjectiveEntity.change(previous, { ...close, title: "Other" }, { employeeId: creator }),
  ).toBe("invalid_objective_transition")
  const closed = ObjectiveEntity.change(previous, close, { employeeId: creator })
  if (typeof closed === "string") throw new Error(closed)
  expect(closed).toMatchObject({ snapshot: { status: "closed" }, checksOwner: false })
  expect(
    ObjectiveEntity.change(
      closed.snapshot,
      { ...registered, expected_revision: 2, action: "amend" },
      { employeeId: creator },
    ),
  ).toBe("objective_finalized")
  const cancel = { ...close, action: "cancel" as const }
  expect(ObjectiveEntity.change(previous, cancel, { employeeId: owner })).toMatchObject({
    snapshot: { status: "cancelled" },
  })
})
