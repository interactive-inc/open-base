import { ConflictError, NotFoundError } from "@open-base/core/lib/errors"
import { repositoryFake, unitContext } from "@open-base/core/lib/database/context.test-support"
import { CustomerRepository } from "@open-base/core/external/counterparty/infrastructure/repositories/customer.repository"
import { expect, test } from "vitest"
import { DeleteCustomer } from "@open-base/core/external/counterparty/application/delete-customer"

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
    customersRepository: repositoryFake(CustomerRepository, {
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
    await new DeleteCustomer(unitContext, {
      ...context,
    }).execute({ ...command, isReferenced: false }),
  ).toEqual({
    id,
    deleted_revisions: 2,
  })
  expect(deleted).toEqual([command])
})

test("無い記録、古い版、参照が残る記録を符号で分ける", async () => {
  const counterpartyNotFound = await new DeleteCustomer(unitContext, {
    ...fake(new NotFoundError("catalog_record_unavailable")).context,
  }).execute({ ...command, isReferenced: false })
  expect(counterpartyNotFound).toBeInstanceOf(NotFoundError)
  expect(counterpartyNotFound).toMatchObject({ code: "counterparty_not_found" })
  const counterpartyRevisionConflict = await new DeleteCustomer(unitContext, {
    ...fake(new ConflictError("catalog_revision_conflict")).context,
  }).execute({ ...command, isReferenced: false })
  expect(counterpartyRevisionConflict).toBeInstanceOf(ConflictError)
  expect(counterpartyRevisionConflict).toMatchObject({ code: "counterparty_revision_conflict" })
  const counterpartyReferenced = await new DeleteCustomer(unitContext, {
    ...fake(new ConflictError("catalog_record_referenced")).context,
  }).execute({ ...command, isReferenced: false })
  expect(counterpartyReferenced).toBeInstanceOf(ConflictError)
  expect(counterpartyReferenced).toMatchObject({ code: "counterparty_referenced" })
  const used = fake()
  const counterpartyReferenced2 = await new DeleteCustomer(unitContext, used.context).execute({
    ...command,
    isReferenced: true,
  })
  expect(used.deleted).toEqual([])
  expect(counterpartyReferenced2).toBeInstanceOf(ConflictError)
  expect(counterpartyReferenced2).toMatchObject({ code: "counterparty_referenced" })
  await expect(
    new DeleteCustomer(unitContext, {
      ...fake().context,
    }).execute({ id: "not-a-uuid", expected_revision: 1, isReferenced: false }),
  ).rejects.toThrow()
})
