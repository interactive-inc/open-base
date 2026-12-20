import { expect, test } from "vitest"
import {
  saveContact,
  type ContactPreparation,
} from "@open-base/core/external/contact/application/save-contact"
import type { ContactCommand } from "@open-base/core/external/contact/domain/contact-command"
import type { ContactEntity } from "@open-base/core/external/contact/domain/entities/contact.entity"
import { contactOf } from "@open-base/core/external/contact/domain/contact.test-support"

const guard = { name: "owner" } as unknown as D1PreparedStatement

function fake(
  state: {
    latest?: ContactCommand
    replay?: { snapshot: ContactCommand; revision: number }
    known?: boolean
  } = {},
) {
  const saved: Array<{ contact: ContactEntity; references: readonly D1PreparedStatement[] }> = []
  const asked: ContactCommand["owner"][] = []
  const context = {
    contacts: {
      load: async () => ({ replay: state.replay ?? null, latest: state.latest ?? null }),
      save: async (
        contact: ContactEntity,
        _key: string,
        references: readonly D1PreparedStatement[],
      ) => {
        saved.push({ contact, references })
        return { id: contact.snapshot.id, revision: contact.snapshot.expected_revision + 1 }
      },
    },
  }
  const preparation: ContactPreparation = {
    isKnownOwner: async (owner) => {
      asked.push(owner)
      return state.known ?? true
    },
    requireKnownOwner: () => guard,
  }
  return { context, preparation, saved, asked }
}

test("最初の版は持ち主を読んで確かめ、保存と同じバッチでも確かめる", async () => {
  const { context, preparation, saved, asked } = fake()
  const contact = contactOf()
  expect(await saveContact(context, contact, "key", preparation)).toEqual({
    id: contact.id,
    revision: 1,
  })
  expect(asked).toEqual([contact.owner])
  expect(saved[0]?.references).toEqual([guard])
  const unknown = fake({ known: false })
  expect(await saveContact(unknown.context, contact, "key", unknown.preparation)).toBe(
    "contact_owner_not_found",
  )
  expect(unknown.saved).toEqual([])
})

test("後の版は持ち主を確かめ直さない", async () => {
  const latest = contactOf()
  const { context, preparation, saved, asked } = fake({ latest, known: false })
  expect(
    await saveContact(
      context,
      { ...latest, expected_revision: 1, purpose: "billing" },
      "key",
      preparation,
    ),
  ).toEqual({ id: latest.id, revision: 2 })
  expect(asked).toEqual([])
  expect(saved[0]?.references).toEqual([])
})

test("同じ冪等キーの再送は保存済みの版を返し、内容が違えば拒否する", async () => {
  const contact = contactOf()
  const { context, preparation, saved } = fake({ replay: { snapshot: contact, revision: 1 } })
  expect(await saveContact(context, contact, "key", preparation)).toEqual({
    id: contact.id,
    revision: 1,
  })
  expect(await saveContact(context, { ...contact, purpose: "billing" }, "key", preparation)).toBe(
    "idempotency_key_reused",
  )
  expect(saved).toEqual([])
})
