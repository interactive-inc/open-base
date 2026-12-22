import { ConflictError, NotFoundError } from "@open-base/core/lib/errors"
import {
  fakeWriteEffect,
  repositoryFake,
  unitContext,
} from "@open-base/core/lib/database/context.test-support"
import { ContactRepository } from "@open-base/core/external/contact/infrastructure/repositories/contact.repository"
import { expect, test } from "vitest"
import { DeleteContact } from "@open-base/core/external/contact/application/delete-contact"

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
    contactsRepository: repositoryFake(ContactRepository, {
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
    await new DeleteContact(unitContext, {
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
  const contactNotFound = await new DeleteContact(unitContext, {
    ...fake(new NotFoundError("catalog_record_unavailable")).context,
    unreferenced: () => [unreferenced],
  }).execute(command)
  expect(contactNotFound).toBeInstanceOf(NotFoundError)
  expect(contactNotFound).toMatchObject({ code: "contact_not_found" })
  const contactRevisionConflict = await new DeleteContact(unitContext, {
    ...fake(new ConflictError("catalog_revision_conflict")).context,
    unreferenced: () => [unreferenced],
  }).execute(command)
  expect(contactRevisionConflict).toBeInstanceOf(ConflictError)
  expect(contactRevisionConflict).toMatchObject({ code: "contact_revision_conflict" })
  const contactConsentRetained = await new DeleteContact(unitContext, {
    ...fake(new ConflictError("catalog_record_referenced")).context,
    unreferenced: () => [unreferenced],
  }).execute(command)
  expect(contactConsentRetained).toBeInstanceOf(ConflictError)
  expect(contactConsentRetained).toMatchObject({ code: "contact_consent_retained" })
  const contactReferenced = await new DeleteContact(unitContext, {
    ...fake(new ConflictError("reference_unavailable")).context,
    unreferenced: () => [unreferenced],
  }).execute(command)
  expect(contactReferenced).toBeInstanceOf(ConflictError)
  expect(contactReferenced).toMatchObject({ code: "contact_referenced" })
  await expect(
    new DeleteContact(unitContext, {
      ...fake().context,
      unreferenced: () => [unreferenced],
    }).execute({ id: "not-a-uuid", expected_revision: 1 }),
  ).rejects.toThrow()
})
