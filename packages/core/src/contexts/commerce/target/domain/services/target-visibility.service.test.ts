import { expect, test } from "vitest"
import { TargetVisibilityService } from "@open-base/core/commerce/target/domain/services/target-visibility.service"

const creator = crypto.randomUUID()
const owner = crypto.randomUUID()
const viewer = crypto.randomUUID()
const person = crypto.randomUUID()
const other = crypto.randomUUID()
const target = {
  created_by: creator,
  owner_id: owner,
  scope: { kind: "employee" as const, employee_id: person },
  visibility: { viewer_ids: [viewer] },
}

test("閲覧は登録した人、責任者、明示した閲覧者、担当者の本人に限り、管理は登録した人と責任者に限る", () => {
  for (const id of [creator, owner, viewer, person]) {
    expect(new TargetVisibilityService().canViewTarget(target, id)).toBe(true)
  }
  expect(new TargetVisibilityService().canViewTarget(target, other)).toBe(false)
  expect(
    new TargetVisibilityService().canViewTarget({ ...target, scope: { kind: "company" } }, person),
  ).toBe(false)
  expect(
    [creator, owner, viewer, person].map((id) =>
      new TargetVisibilityService().canManageTarget(target, id),
    ),
  ).toEqual([true, true, false, false])
})
