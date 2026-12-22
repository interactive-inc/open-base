import { ConflictError, NotFoundError } from "@open-base/core/lib/errors"
import { repositoryFake, unitContext } from "@open-base/core/lib/database/context.test-support"
import { PersonRepository } from "@open-base/core/external/person/infrastructure/repositories/person.repository"
import { expect, test } from "vitest"
import { DeletePerson } from "@open-base/core/external/person/application/delete-person"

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
    peopleRepository: repositoryFake(PersonRepository, {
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
    await new DeletePerson(unitContext, {
      ...context,
    }).execute({ ...command, isReferenced: false }),
  ).toEqual({
    id,
    deleted_revisions: 2,
  })
  expect(deleted).toEqual([command])
})

test("無い記録、古い版、参照が残る記録を符号で分ける", async () => {
  const personNotFound = await new DeletePerson(unitContext, {
    ...fake(new NotFoundError("catalog_record_unavailable")).context,
  }).execute({ ...command, isReferenced: false })
  expect(personNotFound).toBeInstanceOf(NotFoundError)
  expect(personNotFound).toMatchObject({ code: "person_not_found" })
  const personRevisionConflict = await new DeletePerson(unitContext, {
    ...fake(new ConflictError("catalog_revision_conflict")).context,
  }).execute({ ...command, isReferenced: false })
  expect(personRevisionConflict).toBeInstanceOf(ConflictError)
  expect(personRevisionConflict).toMatchObject({ code: "person_revision_conflict" })
  const personReferenced = await new DeletePerson(unitContext, {
    ...fake(new ConflictError("catalog_record_referenced")).context,
  }).execute({ ...command, isReferenced: false })
  expect(personReferenced).toBeInstanceOf(ConflictError)
  expect(personReferenced).toMatchObject({ code: "person_referenced" })
  const used = fake()
  const personReferenced2 = await new DeletePerson(unitContext, used.context).execute({
    ...command,
    isReferenced: true,
  })
  expect(used.deleted).toEqual([])
  expect(personReferenced2).toBeInstanceOf(ConflictError)
  expect(personReferenced2).toMatchObject({ code: "person_referenced" })
  await expect(
    new DeletePerson(unitContext, {
      ...fake().context,
    }).execute({ id: "not-a-uuid", expected_revision: 1, isReferenced: false }),
  ).rejects.toThrow()
})
