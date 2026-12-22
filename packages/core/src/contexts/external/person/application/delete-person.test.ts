import { ConflictError, NotFoundError } from "@open-base/core/lib/errors"
import {
  fakeWriteEffect,
  repositoryFake,
  unitContext,
} from "@open-base/core/lib/database/context.test-support"
import { PersonRepository } from "@open-base/core/external/person/infrastructure/repositories/person.repository"
import { expect, test } from "vitest"
import { DeletePerson } from "@open-base/core/external/person/application/delete-person"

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
    peopleRepository: repositoryFake(PersonRepository, {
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
    await new DeletePerson(unitContext, {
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
  const personNotFound = await new DeletePerson(unitContext, {
    ...fake(new NotFoundError("catalog_record_unavailable")).context,
    unreferenced: () => [unreferenced],
  }).execute(command)
  expect(personNotFound).toBeInstanceOf(NotFoundError)
  expect(personNotFound).toMatchObject({ code: "person_not_found" })
  const personRevisionConflict = await new DeletePerson(unitContext, {
    ...fake(new ConflictError("catalog_revision_conflict")).context,
    unreferenced: () => [unreferenced],
  }).execute(command)
  expect(personRevisionConflict).toBeInstanceOf(ConflictError)
  expect(personRevisionConflict).toMatchObject({ code: "person_revision_conflict" })
  const personReferenced = await new DeletePerson(unitContext, {
    ...fake(new ConflictError("catalog_record_referenced")).context,
    unreferenced: () => [unreferenced],
  }).execute(command)
  expect(personReferenced).toBeInstanceOf(ConflictError)
  expect(personReferenced).toMatchObject({ code: "person_referenced" })
  const personReferenced2 = await new DeletePerson(unitContext, {
    ...fake(new ConflictError("reference_unavailable")).context,
    unreferenced: () => [unreferenced],
  }).execute(command)
  expect(personReferenced2).toBeInstanceOf(ConflictError)
  expect(personReferenced2).toMatchObject({ code: "person_referenced" })
  await expect(
    new DeletePerson(unitContext, {
      ...fake().context,
      unreferenced: () => [unreferenced],
    }).execute({ id: "not-a-uuid", expected_revision: 1 }),
  ).rejects.toThrow()
})
