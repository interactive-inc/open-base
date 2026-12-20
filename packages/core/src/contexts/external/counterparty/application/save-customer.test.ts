import { expect, test } from "vitest"
import {
  saveCustomer,
  type CustomerPreparation,
} from "@open-base/core/external/counterparty/application/save-customer"
import type { CustomerCommand } from "@open-base/core/external/counterparty/domain/customer-command"
import type { CustomerEntity } from "@open-base/core/external/counterparty/domain/entities/customer.entity"

const statement = (name: string) => ({ name }) as unknown as D1PreparedStatement
const customer: CustomerCommand = {
  id: "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
  expected_revision: 0,
  name: "Example",
  aliases: [],
  subject: { type: "organization", id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa" },
  status: "active",
  reason: "Register",
}

function fake(state: { previous?: CustomerCommand; known?: boolean; taken?: boolean } = {}) {
  const saved: Array<{ entity: CustomerEntity; references: readonly D1PreparedStatement[] }> = []
  const context = {
    customers: {
      load: async () => state.previous ?? null,
      isSubjectTaken: async () => state.taken ?? false,
      requireSubjectFree: () => statement("free"),
      save: async (
        entity: CustomerEntity,
        _key: string,
        references: readonly D1PreparedStatement[],
      ) => {
        saved.push({ entity, references })
        return { id: entity.command.id, revision: entity.command.expected_revision + 1 }
      },
    },
  }
  const preparation: CustomerPreparation = {
    isKnownSubject: async () => state.known ?? true,
    requireKnownSubject: () => statement("known"),
  }
  return { context, preparation, saved }
}

test("最初の版は主体が記録され、別の取引先が指していないことを保存と同じバッチでも確かめる", async () => {
  const { context, preparation, saved } = fake()
  expect(await saveCustomer(context, customer, "key", preparation)).toEqual({
    id: customer.id,
    revision: 1,
  })
  expect(
    saved[0]?.references.map((reference) => (reference as unknown as { name: string }).name),
  ).toEqual(["known", "free"])
  const unknown = fake({ known: false })
  expect(await saveCustomer(unknown.context, customer, "key", unknown.preparation)).toBe(
    "counterparty_subject_not_found",
  )
  const taken = fake({ taken: true })
  expect(await saveCustomer(taken.context, customer, "key", taken.preparation)).toBe(
    "counterparty_subject_taken",
  )
  expect([...unknown.saved, ...taken.saved]).toEqual([])
})

test("後の版は主体を確かめ直さず、主体を変える版を拒否する", async () => {
  const { context, preparation, saved } = fake({ previous: customer, known: false, taken: true })
  const next = { ...customer, expected_revision: 1, name: "Renamed" }
  expect(await saveCustomer(context, next, "key", preparation)).toEqual({
    id: customer.id,
    revision: 2,
  })
  expect(saved[0]?.references).toEqual([])
  expect(
    await saveCustomer(
      context,
      { ...next, subject: { type: "person", id: customer.id } },
      "key",
      preparation,
    ),
  ).toBe("invalid_customer_transition")
})
