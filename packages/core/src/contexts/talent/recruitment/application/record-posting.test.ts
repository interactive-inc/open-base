import { ConflictError } from "@open-base/core/lib/errors"
import { repositoryFake, unitContext } from "@open-base/core/lib/database/context.test-support"
import { PostingRepository } from "@open-base/core/talent/recruitment/infrastructure/repositories/posting.repository"
import { expect, test } from "vitest"
import { RecordPosting } from "@open-base/core/talent/recruitment/application/record-posting"
import type { PostingEntity } from "@open-base/core/talent/recruitment/domain/entities/posting.entity"
import {
  posting,
  selector,
} from "@open-base/core/talent/recruitment/test/recruitment-command.test-support"

function fake(active: boolean, replay: typeof posting | null = null) {
  const saved: PostingEntity[] = []
  return {
    saved,
    context: {
      postingRepository: repositoryFake(PostingRepository, {
        load: async () => ({
          replay: replay ? { snapshot: replay, revision: 1 } : null,
          latest: null,
        }),
        save: async (entity: PostingEntity) => {
          saved.push(entity)
          return { id: entity.id, revision: 1 }
        },
      }),
      employeeId: selector,
      active: async () => active,
    },
  }
}

test("選考に関わる人が在籍していなければ求人を開かない", async () => {
  const inactive = fake(false)
  expect(
    await new RecordPosting(unitContext, inactive.context).execute({
      ...posting,
      key: crypto.randomUUID(),
    }),
  ).toMatchObject({ constructor: ConflictError, code: "recruitment_selector_unavailable" })
  const active = fake(true)
  expect(
    await new RecordPosting(unitContext, active.context).execute({
      ...posting,
      key: crypto.randomUUID(),
    }),
  ).toEqual({
    id: posting.id,
    revision: 1,
  })
  expect([...inactive.saved, ...active.saved.map(() => "saved")]).toEqual(["saved"])
})

test("同じ冪等キーの再送は保存済みの版を返し、内容の違いを拒否する", async () => {
  const { context, saved } = fake(true, posting)
  expect(await new RecordPosting(unitContext, context).execute({ ...posting, key: "key" })).toEqual(
    {
      id: posting.id,
      revision: 1,
    },
  )
  expect(
    await new RecordPosting(unitContext, context).execute({
      ...posting,
      name: "Other",
      key: "key",
    }),
  ).toMatchObject({ constructor: ConflictError, code: "idempotency_key_reused" })
  expect(saved).toEqual([])
})
