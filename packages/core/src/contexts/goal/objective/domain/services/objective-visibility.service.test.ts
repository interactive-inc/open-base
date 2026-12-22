import { expect, test } from "vitest"
import { ObjectiveVisibilityService } from "@open-base/core/goal/objective/domain/services/objective-visibility.service"

const objectiveVisibilityService = new ObjectiveVisibilityService()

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
  for (const employeeId of [creator, owner, viewer]) {
    expect(
      objectiveVisibilityService.canViewObjective(objective, {
        employeeId,
        organizationUnitId: null,
      }),
    ).toBe(true)
  }
  const member = { employeeId: crypto.randomUUID(), organizationUnitId: unit }
  expect(objectiveVisibilityService.canViewObjective(objective, member)).toBe(false)
  expect(
    objectiveVisibilityService.canViewObjective(
      { ...objective, visibility: { organization: true, viewer_ids: [] } },
      member,
    ),
  ).toBe(true)
  expect(
    objectiveVisibilityService.canViewObjective(
      { ...objective, visibility: { organization: true, viewer_ids: [] } },
      { ...member, organizationUnitId: crypto.randomUUID() },
    ),
  ).toBe(false)
})

test("管理できるのは登録した人と今の責任者だけで、閲覧者は管理できない", () => {
  expect(objectiveVisibilityService.canManageObjective(objective, creator)).toBe(true)
  expect(objectiveVisibilityService.canManageObjective(objective, owner)).toBe(true)
  expect(objectiveVisibilityService.canManageObjective(objective, viewer)).toBe(false)
})
