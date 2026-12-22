import { TargetRepository } from "@open-base/core/commerce/target/infrastructure/repositories/target.repository"
import { expect, test } from "vitest"
import {
  TargetEntity,
  type TargetRecord,
} from "@open-base/core/commerce/target/domain/entities/target.entity"
import { type TargetCommand } from "@open-base/core/commerce/target/domain/values/target-change.value"

const creator = crypto.randomUUID()
const owner = crypto.randomUUID()
const viewer = crypto.randomUUID()
const register: TargetCommand = {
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

function registered(): TargetRecord {
  const entity = TargetEntity.change(null, register, { employeeId: creator })
  if (typeof entity === "string") throw new Error(entity)
  return TargetRepository.revisionOf(entity)
}

test("登録した人を残し、担当者と責任者を確かめる", () => {
  const entity = TargetEntity.change(null, register, { employeeId: creator })
  expect(entity).toBeInstanceOf(TargetEntity)
  if (typeof entity === "string") return
  expect(TargetRepository.revisionOf(entity)).toMatchObject({
    created_by: creator,
    status: "active",
  })
  expect(entity.checksScope).toBe(true)
  expect(entity.checksOwner).toBe(true)
  expect(entity.checksObjective).toBe(false)
  expect(TargetEntity.change(null, { ...register, action: "amend" }, { employeeId: creator })).toBe(
    "invalid_target_transition",
  )
  expect(
    TargetEntity.change(null, { ...register, expected_revision: 1 }, { employeeId: creator }),
  ).toBe("target_revision_conflict")
  const company = TargetEntity.change(
    null,
    { ...register, scope: { kind: "company" } },
    { employeeId: creator },
  )
  expect(typeof company !== "string" && company.checksScope).toBe(false)
})

test("変更は登録した人か責任者だけが行い、対象の範囲と期間は変えない", () => {
  const previous = registered()
  const amend: TargetCommand = {
    ...register,
    expected_revision: 1,
    action: "amend",
    amount_yen: 35000000,
    visibility: { viewer_ids: [viewer] },
    objective: { id: crypto.randomUUID(), revision: 2 },
    reason: "Raised",
  }
  const byOwner = TargetEntity.change(previous, amend, { employeeId: owner })
  if (typeof byOwner === "string") throw new Error(byOwner)
  expect(TargetRepository.revisionOf(byOwner)).toMatchObject({
    created_by: creator,
    amount_yen: 35000000,
  })
  expect(byOwner.checksScope).toBe(false)
  expect(byOwner.checksOwner).toBe(false)
  expect(byOwner.addedViewers).toEqual([viewer])
  expect(byOwner.checksObjective).toBe(true)
  expect(TargetEntity.change(previous, amend, { employeeId: viewer })).toBe(
    "target_manager_required",
  )
  expect(
    TargetEntity.change(previous, { ...amend, ends_on: "2027-12-31" }, { employeeId: owner }),
  ).toBe("invalid_target_transition")
  expect(
    TargetEntity.change(previous, { ...amend, scope: { kind: "company" } }, { employeeId: owner }),
  ).toBe("invalid_target_transition")
  expect(
    TargetEntity.change(previous, { ...amend, expected_revision: 2 }, { employeeId: owner }),
  ).toBe("target_revision_conflict")
})

test("取消は内容を変えず、取り消した目標には版を足さない", () => {
  const previous = registered()
  const cancel: TargetCommand = {
    ...register,
    expected_revision: 1,
    action: "cancel",
    reason: "Dropped",
  }
  expect(TargetEntity.change(previous, { ...cancel, amount_yen: 1 }, { employeeId: creator })).toBe(
    "invalid_target_transition",
  )
  const cancelled = TargetEntity.change(previous, cancel, { employeeId: creator })
  if (typeof cancelled === "string") throw new Error(cancelled)
  expect(cancelled.status).toBe("cancelled")
  expect(cancelled.checksOwner).toBe(false)
  expect(
    TargetEntity.change(
      TargetRepository.revisionOf(cancelled),
      { ...register, expected_revision: 2, action: "amend", reason: "Again" },
      { employeeId: creator },
    ),
  ).toBe("target_cancelled")
})
