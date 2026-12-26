import { expect, test } from "vitest"
import { ConflictError, NotFoundError } from "@open-base/core/lib/errors"
import { repositoryFake, unitContext } from "@open-base/core/lib/database/context.test-support"
import { DeleteScreening } from "@open-base/core/external/screening/application/delete-screening"
import { ScreeningRepository } from "@open-base/core/external/screening/infrastructure/repositories/screening.repository"

const command = { id: crypto.randomUUID(), expected_revision: 2 }
const deleted = { id: command.id, deleted_revisions: 2 }

const remove = (
  result: Awaited<ReturnType<ScreeningRepository["delete"]>>,
  hasResult: boolean = false,
  isReferenced: boolean = false,
) =>
  new DeleteScreening(unitContext, {
    screeningRepository: repositoryFake(ScreeningRepository, {
      hasResult: async () => hasResult,
      delete: async () => result,
    }),
  }).execute({ ...command, isReferenced })

test("結果を付けた記録は消さず、結果の無い依頼だけを全ての版ごと消す", async () => {
  expect(await remove(deleted, true)).toMatchObject({
    constructor: ConflictError,
    code: "screening_result_retained",
  })
  expect(await remove(deleted)).toEqual(deleted)
})

test("ファイルが付いた依頼は消さない", async () => {
  expect(await remove(deleted, false, true)).toMatchObject({
    constructor: ConflictError,
    code: "screening_referenced",
  })
})

test("無い記録と古い版を符号で分ける", async () => {
  expect(await remove(new NotFoundError("catalog_record_not_found"))).toMatchObject({
    constructor: NotFoundError,
    code: "screening_not_found",
  })
  expect(await remove(new ConflictError("catalog_revision_conflict"))).toMatchObject({
    constructor: ConflictError,
    code: "screening_revision_conflict",
  })
})
