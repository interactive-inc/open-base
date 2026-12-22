import {
  fakeWriteEffect,
  repositoryFake,
  unitContext,
} from "@open-base/core/lib/database/context.test-support"
import { CustomerRepository } from "@open-base/core/external/counterparty/infrastructure/repositories/customer.repository"
import { expect, test } from "vitest"
import { DeleteCustomer } from "@open-base/core/external/counterparty/application/delete-customer"

const id = crypto.randomUUID()
const command = { id, expected_revision: 2 }
const unreferenced = fakeWriteEffect({ name: "unreferenced" })

function fake(
  result:
    | { id: string; deleted_revisions: number }
    | "catalog_record_unavailable"
    | "catalog_revision_conflict"
    | "catalog_record_referenced"
    | "reference_unavailable" = { id, deleted_revisions: 2 },
) {
  const deleted: unknown[] = []
  const context = {
    customersRepository: repositoryFake(CustomerRepository, {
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
    await new DeleteCustomer(unitContext, {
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
  expect(
    await new DeleteCustomer(unitContext, {
      ...fake("catalog_record_unavailable").context,
      unreferenced: () => [unreferenced],
    }).execute(command),
  ).toBe("counterparty_not_found")
  expect(
    await new DeleteCustomer(unitContext, {
      ...fake("catalog_revision_conflict").context,
      unreferenced: () => [unreferenced],
    }).execute(command),
  ).toBe("counterparty_revision_conflict")
  expect(
    await new DeleteCustomer(unitContext, {
      ...fake("catalog_record_referenced").context,
      unreferenced: () => [unreferenced],
    }).execute(command),
  ).toBe("counterparty_referenced")
  expect(
    await new DeleteCustomer(unitContext, {
      ...fake("reference_unavailable").context,
      unreferenced: () => [unreferenced],
    }).execute(command),
  ).toBe("counterparty_referenced")
  await expect(
    new DeleteCustomer(unitContext, {
      ...fake().context,
      unreferenced: () => [unreferenced],
    }).execute({ id: "not-a-uuid", expected_revision: 1 }),
  ).rejects.toThrow()
})
