import { ConflictError, NotFoundError } from "@open-base/core/lib/errors"
import { repositoryFake, unitContext } from "@open-base/core/lib/database/context.test-support"
import { ContactRepository } from "@open-base/core/external/contact/infrastructure/repositories/contact.repository"
import { expect, test } from "vitest"
import { DeleteContact } from "@open-base/core/external/contact/application/delete-contact"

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
    contactsRepository: repositoryFake(ContactRepository, {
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
    await new DeleteContact(unitContext, {
      ...context,
    }).execute({ ...command, isReferenced: false }),
  ).toEqual({
    id,
    deleted_revisions: 2,
  })
  expect(deleted).toEqual([command])
})

test("無い記録、古い版、参照が残る記録を符号で分ける", async () => {
  const contactNotFound = await new DeleteContact(unitContext, {
    ...fake(new NotFoundError("catalog_record_unavailable")).context,
  }).execute({ ...command, isReferenced: false })
  expect(contactNotFound).toBeInstanceOf(NotFoundError)
  expect(contactNotFound).toMatchObject({ code: "contact_not_found" })
  const contactRevisionConflict = await new DeleteContact(unitContext, {
    ...fake(new ConflictError("catalog_revision_conflict")).context,
  }).execute({ ...command, isReferenced: false })
  expect(contactRevisionConflict).toBeInstanceOf(ConflictError)
  expect(contactRevisionConflict).toMatchObject({ code: "contact_revision_conflict" })
  const contactConsentRetained = await new DeleteContact(unitContext, {
    ...fake(new ConflictError("catalog_record_referenced")).context,
  }).execute({ ...command, isReferenced: false })
  expect(contactConsentRetained).toBeInstanceOf(ConflictError)
  expect(contactConsentRetained).toMatchObject({ code: "contact_consent_retained" })
  const used = fake()
  const contactReferenced = await new DeleteContact(unitContext, used.context).execute({
    ...command,
    isReferenced: true,
  })
  expect(used.deleted).toEqual([])
  expect(contactReferenced).toBeInstanceOf(ConflictError)
  expect(contactReferenced).toMatchObject({ code: "contact_referenced" })
  await expect(
    new DeleteContact(unitContext, {
      ...fake().context,
    }).execute({ id: "not-a-uuid", expected_revision: 1, isReferenced: false }),
  ).rejects.toThrow()
})
