import { expect, test } from "vitest"
import {
  canManageObjective,
  canViewObjective,
} from "@open-base/core/goal/objective/domain/policies/objective-visibility.policy"

const creator = crypto.randomUUID()
const owner = crypto.randomUUID()
const viewer = crypto.randomUUID()
const unit = crypto.randomUUID()
const objective = {
  created_by: creator,
  owner_id: owner,
  organization_id: unit,
  visibility: { organization: false, viewer_ids: [viewer] },
}

test("既定では登録した人、責任者、明示した閲覧者だけが閲覧できる", () => {
  for (const employeeId of [creator, owner, viewer])
    expect(canViewObjective(objective, { employeeId, organizationUnitId: null })).toBe(true)
  const member = { employeeId: crypto.randomUUID(), organizationUnitId: unit }
  expect(canViewObjective(objective, member)).toBe(false)
  expect(
    canViewObjective({ ...objective, visibility: { organization: true, viewer_ids: [] } }, member),
  ).toBe(true)
  expect(
    canViewObjective(
      { ...objective, visibility: { organization: true, viewer_ids: [] } },
      { ...member, organizationUnitId: crypto.randomUUID() },
    ),
  ).toBe(false)
})

test("管理できるのは登録した人と今の責任者だけで、閲覧者は管理できない", () => {
  expect(canManageObjective(objective, creator)).toBe(true)
  expect(canManageObjective(objective, owner)).toBe(true)
  expect(canManageObjective(objective, viewer)).toBe(false)
})
