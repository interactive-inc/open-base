import { expect, test } from "vitest"
import { IsSubjectContact } from "@open-base/core/external/contact/interface/queries/is-subject-contact"
import { setupContacts } from "@open-base/core/external/contact/test/contact-d1.test-support"

test("相手の種類と識別子、最新の版、状態、有効期間がすべて合う連絡先だけを使える", async () => {
  const contacts = await setupContacts()
  const isSubjectContact = new IsSubjectContact(contacts.context)
  const subjectId = crypto.randomUUID()
  const on = "2026-04-01"

  for (const [type, owner] of [
    ["person", { type: "person", person_id: subjectId }],
    ["organization", { type: "organization", organization_id: subjectId }],
    [
      "organization",
      { type: "department", organization_id: subjectId, department_id: crypto.randomUUID() },
    ],
  ] as const) {
    const id = crypto.randomUUID()
    const subject = { type, id: subjectId }
    await contacts.save({ id, owner })
    const usable = (revision: number, day = on, of: typeof subject = subject) =>
      isSubjectContact.execute({ contact: { id, revision }, subject: of, on: day })

    expect(await usable(1)).toBe(true)
    expect(await usable(1, on, { type, id: crypto.randomUUID() })).toBe(false)
    expect(
      await usable(1, on, {
        type: type === "person" ? "organization" : "person",
        id: subjectId,
      }),
    ).toBe(false)

    await contacts.save({
      id,
      owner,
      expected_revision: 1,
      valid_from: "2026-04-01",
      valid_until: "2026-05-01",
    })

    expect(await usable(1)).toBe(false)
    expect(await usable(2)).toBe(true)
    expect(await usable(2, "2026-03-31")).toBe(false)
    expect(await usable(2, "2026-05-01")).toBe(false)

    await contacts.save({ id, owner, expected_revision: 2, status: "voided" })
    expect(await usable(3)).toBe(false)
  }
})
