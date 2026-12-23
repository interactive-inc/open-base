import { ApplicationError, ConflictError } from "@open-base/core/lib/errors"
import { TargetRepository } from "@open-base/core/commerce/target/infrastructure/repositories/target.repository"
import { expect, test } from "vitest"
import { TargetEntity } from "@open-base/core/commerce/target/domain/entities/target.entity"
import { TargetChangeValue } from "@open-base/core/commerce/target/domain/values/target-change.value"

type TargetSnapshot = ReturnType<typeof TargetRepository.revisionOf>

function expectFailure(
  result: unknown,
  kind: new (message: string) => ApplicationError,
  code: string,
) {
  expect(result).toBeInstanceOf(kind)
  expect(result).toMatchObject({ code })
}

const creator = crypto.randomUUID()
const owner = crypto.randomUUID()
const viewer = crypto.randomUUID()
const register: TargetChangeValue = {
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

function registered(): TargetSnapshot {
  const entity = TargetEntity.change(null, new TargetChangeValue(register), { employeeId: creator })
  if (entity instanceof ApplicationError) {
    throw entity
  }
  return TargetRepository.revisionOf(entity)
}

test("登録した人を残し、担当者と責任者を確かめる", () => {
  const entity = TargetEntity.change(null, new TargetChangeValue(register), { employeeId: creator })
  expect(entity).toBeInstanceOf(TargetEntity)
  if (entity instanceof ApplicationError) {
    return
  }
  expect(TargetRepository.revisionOf(entity)).toMatchObject({
    created_by: creator,
    status: "active",
  })
  expect(entity.checksScope).toBe(true)
  expect(entity.checksOwner).toBe(true)
  expect(entity.checksObjective).toBe(false)
  expectFailure(
    TargetEntity.change(null, new TargetChangeValue({ ...register, action: "amend" }), {
      employeeId: creator,
    }),
    ConflictError,
    "invalid_target_transition",
  )
  expectFailure(
    TargetEntity.change(null, new TargetChangeValue({ ...register, expected_revision: 1 }), {
      employeeId: creator,
    }),
    ConflictError,
    "target_revision_conflict",
  )
  const company = TargetEntity.change(
    null,
    new TargetChangeValue({ ...register, scope: { kind: "company" } }),
    { employeeId: creator },
  )
  expect(!(company instanceof ApplicationError) && company.checksScope).toBe(false)
})

test("変更は登録した人か責任者だけが行い、対象の範囲と期間は変えない", () => {
  const previous = registered()
  const amend: TargetChangeValue = {
    ...register,
    expected_revision: 1,
    action: "amend",
    amount_yen: 35000000,
    visibility: { viewer_ids: [viewer] },
    objective: { id: crypto.randomUUID(), revision: 2 },
    reason: "Raised",
  }
  const byOwner = TargetEntity.change(previous, new TargetChangeValue(amend), { employeeId: owner })
  if (byOwner instanceof ApplicationError) {
    throw byOwner
  }
  expect(TargetRepository.revisionOf(byOwner)).toMatchObject({
    created_by: creator,
    amount_yen: 35000000,
  })
  expect(byOwner.checksScope).toBe(false)
  expect(byOwner.checksOwner).toBe(false)
  expect(byOwner.addedViewers).toEqual([viewer])
  expect(byOwner.checksObjective).toBe(true)
  expectFailure(
    TargetEntity.change(previous, new TargetChangeValue(amend), { employeeId: viewer }),
    ConflictError,
    "target_manager_required",
  )
  expectFailure(
    TargetEntity.change(previous, new TargetChangeValue({ ...amend, ends_on: "2027-12-31" }), {
      employeeId: owner,
    }),
    ConflictError,
    "invalid_target_transition",
  )
  expectFailure(
    TargetEntity.change(previous, new TargetChangeValue({ ...amend, scope: { kind: "company" } }), {
      employeeId: owner,
    }),
    ConflictError,
    "invalid_target_transition",
  )
  expectFailure(
    TargetEntity.change(previous, new TargetChangeValue({ ...amend, expected_revision: 2 }), {
      employeeId: owner,
    }),
    ConflictError,
    "target_revision_conflict",
  )
})

test("取消は内容を変えず、取り消した目標には版を足さない", () => {
  const previous = registered()
  const cancel: TargetChangeValue = {
    ...register,
    expected_revision: 1,
    action: "cancel",
    reason: "Dropped",
  }
  expectFailure(
    TargetEntity.change(previous, new TargetChangeValue({ ...cancel, amount_yen: 1 }), {
      employeeId: creator,
    }),
    ConflictError,
    "invalid_target_transition",
  )
  const cancelled = TargetEntity.change(previous, new TargetChangeValue(cancel), {
    employeeId: creator,
  })
  if (cancelled instanceof ApplicationError) {
    throw cancelled
  }
  expect(cancelled.status).toBe("cancelled")
  expect(cancelled.checksOwner).toBe(false)
  expectFailure(
    TargetEntity.change(
      TargetRepository.revisionOf(cancelled),
      new TargetChangeValue({
        ...register,
        expected_revision: 2,
        action: "amend",
        reason: "Again",
      }),
      { employeeId: creator },
    ),
    ConflictError,
    "target_cancelled",
  )
})
