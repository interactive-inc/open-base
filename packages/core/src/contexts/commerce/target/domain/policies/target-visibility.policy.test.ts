import { expect, test } from "vitest"
import {
  canManageTarget,
  canViewTarget,
} from "@open-base/core/commerce/target/domain/policies/target-visibility.policy"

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
  for (const id of [creator, owner, viewer, person]) expect(canViewTarget(target, id)).toBe(true)
  expect(canViewTarget(target, other)).toBe(false)
  expect(canViewTarget({ ...target, scope: { kind: "company" } }, person)).toBe(false)
  expect([creator, owner, viewer, person].map((id) => canManageTarget(target, id))).toEqual([
    true,
    true,
    false,
    false,
  ])
})
