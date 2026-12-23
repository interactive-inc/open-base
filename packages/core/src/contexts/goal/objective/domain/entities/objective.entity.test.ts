import { ApplicationError, ConflictError } from "@open-base/core/lib/errors"
import { ObjectiveChangeValue } from "@open-base/core/goal/objective/domain/values/objective-change.value"
import { expect, test } from "vitest"
import { ObjectiveEntity } from "@open-base/core/goal/objective/domain/entities/objective.entity"

type Fields = ConstructorParameters<typeof ObjectiveChangeValue>[0]

const creator = crypto.randomUUID()
const owner = crypto.randomUUID()
const viewer = crypto.randomUUID()
const unit = crypto.randomUUID()
const registered: Fields = {
  id: crypto.randomUUID(),
  expected_revision: 0,
  level: "organization",
  title: "Raise the retention rate",
  description: "",
  organization_id: unit,
  owner_id: owner,
  starts_on: "2027-04-01",
  ends_on: "2028-03-31",
  parent: null,
  visibility: { organization: false, viewer_ids: [] },
  action: "register",
  reason: "Annual plan",
}

const versionOf = (extra: Partial<Fields> = {}) =>
  new ObjectiveChangeValue({ ...registered, ...extra })

function saved(result: ObjectiveEntity | ApplicationError) {
  if (result instanceof ApplicationError) {
    throw result
  }
  return result
}

const opened = (extra: Partial<Fields> = {}) =>
  saved(ObjectiveEntity.open(versionOf(extra), { employeeId: creator }))

test("登録は版0の register だけで、登録した人を固定し、組織、責任者、閲覧者、上位の目標を確かめる", () => {
  const command = versionOf({
    parent: { id: crypto.randomUUID(), revision: 1 },
    visibility: { organization: true, viewer_ids: [viewer] },
  })
  expect(ObjectiveEntity.open(command, { employeeId: creator })).toMatchObject({
    createdBy: creator,
    status: "active",
  })
  expect(command.changesOrganization(null)).toBe(true)
  expect(command.changesOwner(null)).toBe(true)
  expect(command.addedViewers(null)).toEqual([viewer])
  expect(command.changesParent(null)).toBe(true)
  expect(
    ObjectiveEntity.open(versionOf({ action: "amend" }), { employeeId: creator }),
  ).toMatchObject({ constructor: ConflictError, code: "invalid_objective_transition" })
  expect(
    ObjectiveEntity.open(versionOf({ expected_revision: 1 }), { employeeId: creator }),
  ).toMatchObject({ constructor: ConflictError, code: "objective_revision_conflict" })
})

test("期間の前後、会社の目標の上位、自分を上位にする指定はスキーマが拒否する", () => {
  expect(() => versionOf({ ends_on: "2027-03-31" })).toThrow()
  expect(() =>
    versionOf({ level: "company", parent: { id: crypto.randomUUID(), revision: 1 } }),
  ).toThrow()
  expect(() => versionOf({ parent: { id: registered.id, revision: 1 } })).toThrow()
})

test("変更は登録した人か今の責任者だけで、変えない組織や責任者は確かめ直さない", () => {
  const previous = opened()
  const amend = versionOf({ expected_revision: 1, action: "amend", title: "New" })
  expect(previous.change(amend, { employeeId: crypto.randomUUID() })).toMatchObject({
    constructor: ConflictError,
    code: "objective_manager_required",
  })
  expect(previous.change(amend, { employeeId: owner })).toMatchObject({
    createdBy: creator,
    version: { title: "New" },
  })
  expect(amend.changesOrganization(previous.version)).toBe(false)
  expect(amend.changesOwner(previous.version)).toBe(false)
  expect(amend.addedViewers(previous.version)).toEqual([])
  expect(amend.changesParent(previous.version)).toBe(false)
  expect(
    previous.change(versionOf({ expected_revision: 1, action: "amend", level: "company" }), {
      employeeId: creator,
    }),
  ).toMatchObject({ constructor: ConflictError, code: "invalid_objective_transition" })
})

test("閉じると取り消すは内容を変えず、閉じた目標には版を足さない", () => {
  const previous = opened()
  const close = (extra: Partial<Fields> = {}) =>
    versionOf({ expected_revision: 1, action: "close", reason: "Done", ...extra })
  expect(previous.change(close({ title: "Other" }), { employeeId: creator })).toMatchObject({
    constructor: ConflictError,
    code: "invalid_objective_transition",
  })
  const closed = saved(previous.change(close(), { employeeId: creator }))
  expect(closed.status).toBe("closed")
  expect(closed.version.changesOwner(previous.version)).toBe(false)
  expect(
    closed.change(versionOf({ expected_revision: 2, action: "amend" }), { employeeId: creator }),
  ).toMatchObject({ constructor: ConflictError, code: "objective_finalized" })
  expect(previous.change(close({ action: "cancel" }), { employeeId: owner })).toMatchObject({
    status: "cancelled",
  })
})

test("既定では登録した人、責任者、明示した閲覧者だけが閲覧できる", () => {
  const objective = opened({ visibility: { organization: false, viewer_ids: [viewer] } })
  for (const employeeId of [creator, owner, viewer]) {
    expect(objective.isVisibleTo({ employeeId, organizationUnitId: null })).toBe(true)
  }
  const member = { employeeId: crypto.randomUUID(), organizationUnitId: unit }
  expect(objective.isVisibleTo(member)).toBe(false)
  const shared = opened({ visibility: { organization: true, viewer_ids: [] } })
  expect(shared.isVisibleTo(member)).toBe(true)
  expect(shared.isVisibleTo({ ...member, organizationUnitId: crypto.randomUUID() })).toBe(false)
})

test("管理できるのは登録した人と今の責任者だけで、閲覧者は管理できない", () => {
  const objective = opened({ visibility: { organization: false, viewer_ids: [viewer] } })
  expect(objective.isManagedBy(creator)).toBe(true)
  expect(objective.isManagedBy(owner)).toBe(true)
  expect(objective.isManagedBy(viewer)).toBe(false)
})
