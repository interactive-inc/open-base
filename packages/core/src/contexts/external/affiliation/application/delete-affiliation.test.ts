import { ConflictError, NotFoundError } from "@open-base/core/lib/errors"
import {
  fakeWriteEffect,
  repositoryFake,
  unitContext,
} from "@open-base/core/lib/database/context.test-support"
import { AffiliationRepository } from "@open-base/core/external/affiliation/infrastructure/repositories/affiliation.repository"
import { expect, test } from "vitest"
import { DeleteAffiliation } from "@open-base/core/external/affiliation/application/delete-affiliation"

const id = crypto.randomUUID()
const command = { id, expected_revision: 2 }
const unreferenced = fakeWriteEffect({ name: "unreferenced" })

function fake(
  result: { id: string; deleted_revisions: number } | NotFoundError | ConflictError = {
    id,
    deleted_revisions: 2,
  },
) {
  const deleted: unknown[] = []
  const context = {
    affiliationsRepository: repositoryFake(AffiliationRepository, {
      delete: async (command: unknown, references: readonly object[]) => {
        deleted.push({ command, references })
        return result
      },
    }),
  }
  return { context, deleted }
}

test("理由も参照の確かめも削除と同じバッチに並べて、全ての版ごと消す", async () => {
  const { context, deleted } = fake()
  expect(
    await new DeleteAffiliation(unitContext, {
      ...context,
      unreferenced: () => [unreferenced],
    }).execute(command),
  ).toEqual({
    id,
    deleted_revisions: 2,
  })
  expect(deleted).toEqual([{ command, references: [unreferenced] }])
})

test("無い記録、古い版、参照が残る記録を符号で分ける", async () => {
  const affiliationNotFound = await new DeleteAffiliation(unitContext, {
    ...fake(new NotFoundError("catalog_record_unavailable")).context,
    unreferenced: () => [unreferenced],
  }).execute(command)
  expect(affiliationNotFound).toBeInstanceOf(NotFoundError)
  expect(affiliationNotFound).toMatchObject({ code: "affiliation_not_found" })
  const affiliationRevisionConflict = await new DeleteAffiliation(unitContext, {
    ...fake(new ConflictError("catalog_revision_conflict")).context,
    unreferenced: () => [unreferenced],
  }).execute(command)
  expect(affiliationRevisionConflict).toBeInstanceOf(ConflictError)
  expect(affiliationRevisionConflict).toMatchObject({ code: "affiliation_revision_conflict" })
  const affiliationReferenced = await new DeleteAffiliation(unitContext, {
    ...fake(new ConflictError("catalog_record_referenced")).context,
    unreferenced: () => [unreferenced],
  }).execute(command)
  expect(affiliationReferenced).toBeInstanceOf(ConflictError)
  expect(affiliationReferenced).toMatchObject({ code: "affiliation_referenced" })
  const affiliationReferenced2 = await new DeleteAffiliation(unitContext, {
    ...fake(new ConflictError("reference_unavailable")).context,
    unreferenced: () => [unreferenced],
  }).execute(command)
  expect(affiliationReferenced2).toBeInstanceOf(ConflictError)
  expect(affiliationReferenced2).toMatchObject({ code: "affiliation_referenced" })
  await expect(
    new DeleteAffiliation(unitContext, {
      ...fake().context,
      unreferenced: () => [unreferenced],
    }).execute({ id: "not-a-uuid", expected_revision: 1 }),
  ).rejects.toThrow()
})
