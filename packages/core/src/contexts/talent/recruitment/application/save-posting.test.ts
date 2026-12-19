import { expect, test } from "vitest"
import { savePosting } from "@open-base/core/talent/recruitment/application/save-posting"
import type { PostingEntity } from "@open-base/core/talent/recruitment/domain/entities/posting.entity"
import {
  posting,
  selector,
} from "@open-base/core/talent/recruitment/domain/recruitment-command.test-support"

function fake(active: boolean, replay: typeof posting | null = null) {
  const saved: PostingEntity[] = []
  return {
    saved,
    context: {
      repository: {
        load: async () => ({
          replay: replay ? { snapshot: replay, revision: 1 } : null,
          latest: null,
        }),
        save: async (entity: PostingEntity) => {
          saved.push(entity)
          return { id: entity.snapshot.id, revision: 1 }
        },
      },
      employeeId: selector,
      active: async () => active,
    },
  }
}

test("選考に関わる人が在籍していなければ求人を開かない", async () => {
  const inactive = fake(false)
  expect(await savePosting(inactive.context, posting, crypto.randomUUID())).toBe(
    "recruitment_selector_unavailable",
  )
  const active = fake(true)
  expect(await savePosting(active.context, posting, crypto.randomUUID())).toEqual({
    id: posting.id,
    revision: 1,
  })
  expect([...inactive.saved, ...active.saved.map(() => "saved")]).toEqual(["saved"])
})

test("同じ冪等キーの再送は保存済みの版を返し、内容の違いを拒否する", async () => {
  const { context, saved } = fake(true, posting)
  expect(await savePosting(context, posting, "key")).toEqual({ id: posting.id, revision: 1 })
  expect(await savePosting(context, { ...posting, name: "Other" }, "key")).toBe(
    "idempotency_key_reused",
  )
  expect(saved).toEqual([])
})
