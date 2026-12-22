import { ConflictError, NotFoundError } from "@open-base/core/lib/errors"
import { repositoryFake, unitContext } from "@open-base/core/lib/database/context.test-support"
import { AffiliationRepository } from "@open-base/core/external/affiliation/infrastructure/repositories/affiliation.repository"
import { expect, test } from "vitest"
import { DeleteAffiliation } from "@open-base/core/external/affiliation/application/delete-affiliation"

const id = crypto.randomUUID()
const command = { id, expected_revision: 2 }

function fake(
  result: { id: string; deleted_revisions: number } | NotFoundError | ConflictError = {
    id,
    deleted_revisions: 2,
  },
) {
  const deleted: unknown[] = []
  const context = {
    affiliationsRepository: repositoryFake(AffiliationRepository, {
      delete: async (command: unknown) => {
        deleted.push(command)
        return result
      },
    }),
  }
  return { context, deleted }
}

test("参照が無い記録を、理由を求めずに全ての版ごと消す", async () => {
  const { context, deleted } = fake()
  expect(
    await new DeleteAffiliation(unitContext, {
      ...context,
    }).execute({ ...command, isReferenced: false }),
  ).toEqual({
    id,
    deleted_revisions: 2,
  })
  expect(deleted).toEqual([command])
})

test("無い記録、古い版、参照が残る記録を符号で分ける", async () => {
  const affiliationNotFound = await new DeleteAffiliation(unitContext, {
    ...fake(new NotFoundError("catalog_record_unavailable")).context,
  }).execute({ ...command, isReferenced: false })
  expect(affiliationNotFound).toBeInstanceOf(NotFoundError)
  expect(affiliationNotFound).toMatchObject({ code: "affiliation_not_found" })
  const affiliationRevisionConflict = await new DeleteAffiliation(unitContext, {
    ...fake(new ConflictError("catalog_revision_conflict")).context,
  }).execute({ ...command, isReferenced: false })
  expect(affiliationRevisionConflict).toBeInstanceOf(ConflictError)
  expect(affiliationRevisionConflict).toMatchObject({ code: "affiliation_revision_conflict" })
  const affiliationReferenced = await new DeleteAffiliation(unitContext, {
    ...fake(new ConflictError("catalog_record_referenced")).context,
  }).execute({ ...command, isReferenced: false })
  expect(affiliationReferenced).toBeInstanceOf(ConflictError)
  expect(affiliationReferenced).toMatchObject({ code: "affiliation_referenced" })
  const used = fake()
  const affiliationReferenced2 = await new DeleteAffiliation(unitContext, used.context).execute({
    ...command,
    isReferenced: true,
  })
  expect(used.deleted).toEqual([])
  expect(affiliationReferenced2).toBeInstanceOf(ConflictError)
  expect(affiliationReferenced2).toMatchObject({ code: "affiliation_referenced" })
  await expect(
    new DeleteAffiliation(unitContext, {
      ...fake().context,
    }).execute({ id: "not-a-uuid", expected_revision: 1, isReferenced: false }),
  ).rejects.toThrow()
})
