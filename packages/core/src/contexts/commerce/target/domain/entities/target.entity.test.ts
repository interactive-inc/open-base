import { ApplicationError, ConflictError } from "@open-base/core/lib/errors"
import { expect, test } from "vitest"
import { TargetEntity } from "@open-base/core/commerce/target/domain/entities/target.entity"
import { TargetChangeValue } from "@open-base/core/commerce/target/domain/values/target-change.value"

function expectFailure(
  result: unknown,
  kind: new (message: string) => ApplicationError,
  code: string,
) {
  expect(result).toBeInstanceOf(kind)
  expect(result).toMatchObject({ code })
}

type Fields = ConstructorParameters<typeof TargetChangeValue>[0]

const creator = crypto.randomUUID()
const owner = crypto.randomUUID()
const viewer = crypto.randomUUID()
const register: Fields = {
  id: crypto.randomUUID(),
  expected_revision: 0,
  title: "First half orders",
  scope: { kind: "employee", employee_id: crypto.randomUUID() },
  starts_on: "2027-04-01",
  ends_on: "2027-09-30",
  amount_yen: 30000000,
  owner_id: owner,
  objective: null,
  visibility: { viewer_ids: [] },
  action: "register",
  reason: "Sales plan",
}

function registered() {
  const entity = TargetEntity.open(new TargetChangeValue(register), creator)
  if (entity instanceof ApplicationError) {
    throw entity
  }
  return entity
}

test("登録した人を残し、担当者と責任者を確かめる", () => {
  const entity = TargetEntity.open(new TargetChangeValue(register), creator)
  expect(entity).toBeInstanceOf(TargetEntity)
  if (entity instanceof ApplicationError) {
    return
  }
  expect(entity).toMatchObject({
    createdBy: creator,
    status: "active",
  })
  expect(entity.checksScope).toBe(true)
  expect(entity.changesOwner(null)).toBe(true)
  expect(entity.changesObjective(null)).toBe(false)
  expectFailure(
    TargetEntity.open(new TargetChangeValue({ ...register, action: "amend" }), creator),
    ConflictError,
    "invalid_target_transition",
  )
  expectFailure(
    TargetEntity.open(new TargetChangeValue({ ...register, expected_revision: 1 }), creator),
    ConflictError,
    "target_revision_conflict",
  )
  const company = TargetEntity.open(
    new TargetChangeValue({ ...register, scope: { kind: "company" } }),
    creator,
  )
  expect(!(company instanceof ApplicationError) && company.checksScope).toBe(false)
})

test("変更は登録した人か責任者だけが行い、対象の範囲と期間は変えない", () => {
  const previous = registered()
  const amend: Fields = {
    ...register,
    expected_revision: 1,
    action: "amend",
    amount_yen: 35000000,
    visibility: { viewer_ids: [viewer] },
    objective: { id: crypto.randomUUID(), revision: 2 },
    reason: "Raised",
  }
  const byOwner = previous.change(new TargetChangeValue(amend), owner)
  if (byOwner instanceof ApplicationError) {
    throw byOwner
  }
  expect(byOwner).toMatchObject({
    createdBy: creator,
    version: { amount_yen: 35000000 },
  })
  expect(byOwner.checksScope).toBe(false)
  expect(byOwner.changesOwner(previous)).toBe(false)
  expect(byOwner.addedViewers(previous)).toEqual([viewer])
  expect(byOwner.changesObjective(previous)).toBe(true)
  expectFailure(
    previous.change(new TargetChangeValue(amend), viewer),
    ConflictError,
    "target_manager_required",
  )
  expectFailure(
    previous.change(new TargetChangeValue({ ...amend, ends_on: "2027-12-31" }), owner),
    ConflictError,
    "invalid_target_transition",
  )
  expectFailure(
    previous.change(new TargetChangeValue({ ...amend, scope: { kind: "company" } }), owner),
    ConflictError,
    "invalid_target_transition",
  )
  expectFailure(
    previous.change(new TargetChangeValue({ ...amend, expected_revision: 2 }), owner),
    ConflictError,
    "target_revision_conflict",
  )
})

test("取消は内容を変えず、取り消した目標には版を足さない", () => {
  const previous = registered()
  const cancel: Fields = {
    ...register,
    expected_revision: 1,
    action: "cancel",
    reason: "Dropped",
  }
  expectFailure(
    previous.change(new TargetChangeValue({ ...cancel, amount_yen: 1 }), creator),
    ConflictError,
    "invalid_target_transition",
  )
  const cancelled = previous.change(new TargetChangeValue(cancel), creator)
  if (cancelled instanceof ApplicationError) {
    throw cancelled
  }
  expect(cancelled.status).toBe("cancelled")
  expect(cancelled.changesOwner(previous)).toBe(false)
  expectFailure(
    cancelled.change(
      new TargetChangeValue({
        ...register,
        expected_revision: 2,
        action: "amend",
        reason: "Again",
      }),
      creator,
    ),
    ConflictError,
    "target_cancelled",
  )
})

test("閲覧は登録した人、責任者、明示した閲覧者、担当者の本人に限り、管理は登録した人と責任者に限る", () => {
  const person = crypto.randomUUID()

  const targetOf = (scope: Fields["scope"]) =>
    new TargetEntity({
      version: new TargetChangeValue({
        ...register,
        scope,
        visibility: { viewer_ids: [viewer] },
      }),
      createdBy: creator,
    })

  const target = targetOf({ kind: "employee", employee_id: person })

  for (const id of [creator, owner, viewer, person]) {
    expect(target.isVisibleTo(id)).toBe(true)
  }

  expect(target.isVisibleTo(crypto.randomUUID())).toBe(false)
  expect(targetOf({ kind: "company" }).isVisibleTo(person)).toBe(false)
  expect([creator, owner, viewer, person].map((id) => target.isManagedBy(id))).toEqual([
    true,
    true,
    false,
    false,
  ])
})

test("会社の目標は担当で絞らず、担当者の目標はその従業員、組織の目標は対象とその下の全ての部署の商談を数える", () => {
  const unit = crypto.randomUUID()
  const employeeId = crypto.randomUUID()

  const assigneeOf = (
    scope: Fields["scope"],
    units: Parameters<TargetEntity["opportunityAssignee"]>[0] = [],
  ) =>
    new TargetEntity({
      version: new TargetChangeValue({ ...register, scope }),
      createdBy: creator,
    }).opportunityAssignee(units)

  expect(assigneeOf({ kind: "company" })).toBeNull()
  expect(assigneeOf({ kind: "employee", employee_id: employeeId })).toEqual({ employeeId })

  const scope = { kind: "organization" as const, organization_id: unit }
  // 並びは親が先とは限らない。上の部署と隣の部署は数えない。
  const tree = [
    { id: "team", parentId: "section" },
    { id: "section", parentId: unit },
    { id: "office", parentId: unit },
    { id: unit, parentId: "company" },
    { id: "neighbour", parentId: "company" },
    { id: "company", parentId: null },
  ]
  expect(assigneeOf(scope, tree)).toEqual({
    organizationUnitIds: [unit, "section", "office", "team"],
  })
  // 対象の部署が今日は無くても、その部署の商談は数える。
  expect(assigneeOf(scope, [{ id: "company", parentId: null }])).toEqual({
    organizationUnitIds: [unit],
  })
  // 親子が輪になっていても終わる。
  expect(
    assigneeOf(scope, [
      { id: unit, parentId: "section" },
      { id: "section", parentId: unit },
    ]),
  ).toEqual({ organizationUnitIds: [unit, "section"] })
})

test("担当者、責任者、閲覧者の移行IDは大小文字を区別する", () => {
  const fields = {
    ...register,
    scope: { kind: "employee" as const, employee_id: "Member:1" },
    owner_id: "Owner:1",
    visibility: { viewer_ids: ["Viewer:1"] },
  }
  const goal = new TargetEntity({ version: new TargetChangeValue(fields), createdBy: "Creator:1" })
  for (const id of ["Member:1", "Owner:1", "Viewer:1", "Creator:1"]) {
    expect(goal.isVisibleTo(id)).toBe(true)
    expect(goal.isVisibleTo(id.toLowerCase())).toBe(false)
  }
  expect(goal.isManagedBy("Viewer:1")).toBe(false)
  expect(() => new TargetChangeValue({ ...fields, owner_id: "bad id" })).toThrow()
  expect(() => new TargetChangeValue({ ...fields, id: "bad-id" })).toThrow()
})
