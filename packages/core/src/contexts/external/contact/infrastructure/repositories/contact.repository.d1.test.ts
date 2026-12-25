import { expect, test } from "vitest"
import { ContactRepository } from "@open-base/core/external/contact/infrastructure/repositories/contact.repository"
import { IsOwnerReferencedByContacts } from "@open-base/core/external/contact/interface/queries/is-owner-referenced-by-contacts"
import { setupContacts } from "@open-base/core/external/contact/test/contact-d1.test-support"

const page = { history: false, offset: 0, limit: 50 }

test("メールアドレスと番号の完全一致は、大文字と小文字、番号の記号と全角の違いを無視し、最新の版の値だけに一致する", async () => {
  const { context, save } = await setupContacts()
  const contacts = new ContactRepository(context)
  const idsOf = async (value: string) =>
    (await contacts.list({ ...page, value })).map(({ id }) => id)

  const mail = await save({
    id: crypto.randomUUID(),
    channel: { type: "email", address: "First-Last@example.com" },
  })
  const phone = await save({
    id: crypto.randomUUID(),
    channel: { type: "phone", number: "(03) 0000-1111" },
  })
  const fax = await save({
    id: crypto.randomUUID(),
    channel: { type: "fax", number: "03.0000.1111" },
  })
  await save({
    id: crypto.randomUUID(),
    channel: { type: "address", country: null, postal_code: null, lines: ["0300001111"] },
  })

  expect(await idsOf("first-last@EXAMPLE.com")).toEqual([mail.id])
  expect(await idsOf("last@example.com")).toEqual([])
  for (const value of [
    "0300001111",
    "03-0000-1111",
    "０３ー００００ー１１１１",
    "03/0000/1111",
    "03\u20130000\u20131111",
    "\u202a03-0000-1111\u202c",
  ]) {
    expect(new Set(await idsOf(value))).toEqual(new Set([phone.id, fax.id]))
  }
  expect(await idsOf("0000-1111")).toEqual([])

  await save({
    id: phone.id,
    expected_revision: 1,
    channel: { type: "phone", number: "+81 3-0000-2222" },
  })
  expect(await idsOf("0300001111")).toEqual([fax.id])
  expect(await idsOf("81300002222")).toEqual([phone.id])
})

test("持ち主の連絡先は、取り消したものも含めて最新の版だけを読み、別の持ち主のものは読まない", async () => {
  const { context, save } = await setupContacts()
  const contacts = new ContactRepository(context)
  const owner = { type: "organization" as const, organization_id: crypto.randomUUID() }
  const phone = await save({ id: crypto.randomUUID(), owner })
  const voided = await save({ id: crypto.randomUUID(), owner })

  await save({ id: phone.id, owner, expected_revision: 1, purpose: "billing" })
  await save({ id: voided.id, owner, expected_revision: 1, status: "voided" })
  await save({ id: crypto.randomUUID() })
  // 部署の連絡先も組織の識別子を持つが、持ち主は部署になる。
  await save({
    id: crypto.randomUUID(),
    owner: { ...owner, type: "department", department_id: crypto.randomUUID() },
  })

  expect(
    (await contacts.readOfOwner(owner)).map(({ id, version }) => [
      id,
      version.expected_revision,
      version.purpose,
      version.status,
    ]),
  ).toEqual(
    [
      [phone.id, 1, "billing", "active"],
      [voided.id, 1, "work", "voided"],
    ].toSorted((a, b) => (String(a[0]) < String(b[0]) ? -1 : 1)),
  )
})

test("持ち主と値の完全一致で引く一覧と、持ち主が指されているかの確かめは、連絡先を全部は読まず索引で引く", async () => {
  const { db, issued, context } = await setupContacts()
  const contacts = new ContactRepository(context)
  const isOwnerReferenced = new IsOwnerReferencedByContacts(context)
  const id = crypto.randomUUID()
  const owners = [
    { type: "person", person_id: id },
    { type: "affiliation", affiliation_id: id },
    { type: "organization", organization_id: id },
    { type: "department", organization_id: id, department_id: id },
  ] as const

  for (const owner of owners) {
    await contacts.list({ ...page, owner })
  }
  await contacts.list({ ...page, value: "03-0000-0000" })
  for (const { type } of owners) {
    await isOwnerReferenced.execute({ type, id })
  }
  for (const owner of owners) {
    await contacts.readOfOwner(owner)
  }

  const indexes = []

  for (const query of issued) {
    const plan = await db
      .prepare(`EXPLAIN QUERY PLAN ${query}`)
      .bind(...Array.from(query.matchAll(/\?/g), () => 1))
      .all<{ detail: string }>()
    const steps = plan.results.map((step) => step.detail)
    expect(steps.filter((step) => /^SCAN (?!CONSTANT)/.test(step))).toEqual([])
    indexes.push(steps.join("\n").match(/USING (?:COVERING )?INDEX (contact_\w+)/)?.[1])
  }

  expect(indexes).toEqual([
    "contact_owner_person",
    "contact_owner_affiliation",
    "contact_owner_organization",
    "contact_owner_department",
    "contact_value",
    "contact_owner_person",
    "contact_owner_affiliation",
    "contact_owner_organization",
    "contact_owner_department",
    "contact_owner_person",
    "contact_owner_affiliation",
    "contact_owner_organization",
    "contact_owner_department",
  ])
})
