import { expect, test } from "vitest"
import { ConflictError, NotFoundError } from "@open-base/core/lib/errors"
import { repositoryFake, unitContext } from "@open-base/core/lib/database/context.test-support"
import { DeleteBankAccount } from "@open-base/core/external/bank-account/application/delete-bank-account"
import { BankAccountRepository } from "@open-base/core/external/bank-account/infrastructure/repositories/bank-account.repository"

const command = { id: crypto.randomUUID(), expected_revision: 2 }

const remove = (result: Awaited<ReturnType<BankAccountRepository["delete"]>>) =>
  new DeleteBankAccount(unitContext, {
    bankAccountRepository: repositoryFake(BankAccountRepository, { delete: async () => result }),
  }).execute(command)

test("口座を全ての版ごと消し、無い口座と古い版を符号で分ける", async () => {
  const deleted = { id: command.id, deleted_revisions: 2 }
  expect(await remove(deleted)).toEqual(deleted)
  expect(await remove(new NotFoundError("catalog_record_not_found"))).toMatchObject({
    constructor: NotFoundError,
    code: "bank_account_not_found",
  })
  expect(await remove(new ConflictError("catalog_revision_conflict"))).toMatchObject({
    constructor: ConflictError,
    code: "bank_account_revision_conflict",
  })
})
