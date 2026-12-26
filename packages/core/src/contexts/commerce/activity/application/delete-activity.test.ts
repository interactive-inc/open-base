import { expect, test } from "vitest"
import { ConflictError } from "@open-base/core/lib/errors"
import { repositoryFake, unitContext } from "@open-base/core/lib/database/context.test-support"
import { DeleteActivity } from "@open-base/core/commerce/activity/application/delete-activity"
import { ActivityRepository } from "@open-base/core/commerce/activity/infrastructure/repositories/activity.repository"

test("ファイルが付いた活動は消さず、付いていない活動だけを消す", async () => {
  const command = { id: crypto.randomUUID(), expected_revision: 2 }
  const deleted: string[] = []
  const deleteActivity = new DeleteActivity(unitContext, {
    activityRepository: repositoryFake(ActivityRepository, {
      delete: async (target: { id: string }) => {
        deleted.push(target.id)
        return { id: target.id }
      },
    }),
  })

  expect(await deleteActivity.execute({ ...command, isReferenced: true })).toMatchObject({
    constructor: ConflictError,
    code: "activity_referenced",
  })
  expect(deleted).toEqual([])
  expect(await deleteActivity.execute({ ...command, isReferenced: false })).toEqual({
    id: command.id,
  })
})
