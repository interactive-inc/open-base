import { ConflictError } from "@open-base/core/lib/errors"
import { repositoryFake, unitContext } from "@open-base/core/lib/database/context.test-support"
import { PostingRepository } from "@open-base/core/recruitment/recruitment/infrastructure/repositories/posting.repository"
import { expect, test } from "vitest"
import { RecordPosting } from "@open-base/core/recruitment/recruitment/application/record-posting"
import { PostingChangeValue } from "@open-base/core/recruitment/recruitment/domain/values/posting-change.value"
import { PostingEntity } from "@open-base/core/recruitment/recruitment/domain/entities/posting.entity"
import {
  posting,
  selector,
} from "@open-base/core/recruitment/recruitment/test/recruitment-command.test-support"

function fake(replay: typeof posting | null = null) {
  const saved: PostingEntity[] = []
  return {
    saved,
    context: {
      postingRepository: repositoryFake(PostingRepository, {
        load: async () => ({
          replay: replay ? new PostingEntity({ version: new PostingChangeValue(replay) }) : null,
          latest: null,
        }),
        save: async (entity: PostingEntity) => {
          saved.push(entity)
          return { id: entity.id, revision: 1 }
        },
      }),
    },
  }
}

test("選考に関わる人が在籍していなければ求人を開かない", async () => {
  const inactive = fake()
  expect(
    await new RecordPosting(unitContext, inactive.context).execute({
      ...posting,
      key: crypto.randomUUID(),
      employeeId: selector,
      areSelectorsActive: false,
    }),
  ).toMatchObject({ constructor: ConflictError, code: "recruitment_selector_unavailable" })
  const active = fake()
  expect(
    await new RecordPosting(unitContext, active.context).execute({
      ...posting,
      key: crypto.randomUUID(),
      employeeId: selector,
      areSelectorsActive: true,
    }),
  ).toEqual({
    id: posting.id,
    revision: 1,
  })
  expect([...inactive.saved, ...active.saved.map(() => "saved")]).toEqual(["saved"])
})

test("同じ冪等キーの再送は保存済みの版を返し、内容の違いを拒否する", async () => {
  // 選考に関わる人が後で退職しても、再送は保存済みの版を返す。
  const { context, saved } = fake(posting)
  expect(
    await new RecordPosting(unitContext, context).execute({
      ...posting,
      key: "key",
      employeeId: selector,
      areSelectorsActive: false,
    }),
  ).toEqual({
    id: posting.id,
    revision: 1,
  })
  expect(
    await new RecordPosting(unitContext, context).execute({
      ...posting,
      name: "Other",
      key: "key",
      employeeId: selector,
      areSelectorsActive: true,
    }),
  ).toMatchObject({ constructor: ConflictError, code: "idempotency_key_reused" })
  expect(saved).toEqual([])
})
