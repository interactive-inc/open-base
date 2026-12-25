import { expect, test } from "vitest"
import { ReadPersonRefusals } from "@open-base/core/external/contact/interface/queries/read-person-refusals"
import { eventOn } from "@open-base/core/external/contact/test/contact.test-support"
import { setupContacts } from "@open-base/core/external/contact/test/contact-d1.test-support"

const on = "2027-04-01"
type Extra = Parameters<Awaited<ReturnType<typeof setupContacts>>["save"]>[0]

/** 人物ごとに連絡先を置き、断ったとみなす手段を読む。 */
async function setup() {
  const contacts = await setupContacts()

  const own = async (person: string, extra: Extra) => {
    const id = crypto.randomUUID()
    await contacts.save({ id, owner: { type: "person", person_id: person }, ...extra })
    return id
  }

  const read = async (people: string[]) =>
    (await new ReadPersonRefusals(contacts.context).execute({ people, on })).map((person) => [
      person.id,
      person.refuses_calls,
      person.refuses_email,
    ])

  return { ...contacts, own, read }
}

const phone = { type: "phone" as const, number: "03-0000-0000" }
const call_refusal = { on: "2026-05-01", note: null }

test("断られていない番号が一つでも残れば、電話を断った人物とみなさない", async () => {
  const { own, read } = await setup()
  const [refusing, reachable, silent, moved, voided] = [1, 2, 3, 4, 5].map(() =>
    crypto.randomUUID(),
  ) as [string, string, string, string, string]
  await own(refusing, { channel: phone, call_refusal })
  await own(refusing, { channel: { type: "email", address: "you@example.com" } })
  await own(reachable, { channel: phone, call_refusal })
  await own(reachable, { channel: phone })
  await own(silent, { channel: phone })
  // 断られていない番号でも、取り消したものと、使わなくなったものは残っているとみなさない。
  await own(moved, { channel: phone, call_refusal })
  await own(moved, { channel: phone, valid_until: "2027-04-01" })
  await own(moved, { channel: phone, status: "voided" })
  // 断られた番号を取り消しても、断られたことは残る。
  await own(voided, { channel: phone, status: "voided", call_refusal })

  expect(await read([refusing, reachable, silent, moved, voided])).toEqual(
    [
      [refusing, true, false],
      [moved, true, false],
      [voided, true, false],
    ].toSorted(([left], [right]) => (String(left) < String(right) ? -1 : 1)),
  )
  expect(await read([])).toEqual([])
})

test("最新の版の、同意の後の拒否だけを、宣伝のメールを断ったとみなす", async () => {
  const { own, save, read } = await setup()
  const [refusing, agreed] = [crypto.randomUUID(), crypto.randomUUID()]
  await own(refusing, {
    marketing_email: { consent: eventOn("2026-05-01"), refusal: eventOn("2026-05-01") },
  })
  const marketing_email = { consent: null, refusal: eventOn("2026-05-01") }
  const id = await own(agreed, { marketing_email })
  expect(await read([refusing, agreed])).toHaveLength(2)
  await save({
    id,
    owner: { type: "person", person_id: agreed },
    expected_revision: 1,
    marketing_email: { ...marketing_email, consent: eventOn("2026-06-01") },
  })
  expect(await read([refusing, agreed])).toEqual([[refusing, false, true]])
})

test("所属が持つ番号も人物の番号とみなし、連絡先と所属を索引で引く", async () => {
  const { db, issued, save, read } = await setup()
  const [person, affiliation, organization] = [1, 2, 3].map(() => crypto.randomUUID()) as [
    string,
    string,
    string,
  ]
  const account = await db.prepare("SELECT id FROM system_accounts").first<string>("id")

  for (const [table, id, snapshot] of [
    ["person_revisions", person, { name: "Alex Example" }],
    ["organization_revisions", organization, { name: "Example Holdings" }],
    [
      "affiliation_revisions",
      affiliation,
      {
        person_id: person,
        organization_id: organization,
        department_id: null,
        title: null,
        starts_on: null,
        ends_on: null,
        ending: null,
        status: "active",
      },
    ],
  ] as const) {
    await db
      .prepare(
        `INSERT INTO ${table}(record_id,revision,actor_account_id,request_id,idempotency_key,recorded_at,snapshot_json) VALUES (?,1,?,'request',?,'2026-04-01T00:00:00.000Z',?)`,
      )
      .bind(
        id,
        account,
        crypto.randomUUID(),
        JSON.stringify({ id, expected_revision: 0, ...snapshot }),
      )
      .run()
  }

  await save({
    id: crypto.randomUUID(),
    owner: { type: "affiliation", affiliation_id: affiliation },
    channel: phone,
    call_refusal,
  })
  issued.length = 0
  expect(await read([person])).toEqual([[person, true, false]])
  expect(issued).toHaveLength(2)

  const plans = await Promise.all(
    issued.map(async (query) => {
      const plan = await db
        .prepare(`EXPLAIN QUERY PLAN ${query}`)
        .bind(...Array.from({ length: query.split("?").length - 1 }, () => "[]"))
        .all<{ detail: string }>()
      return plan.results.map((row) => row.detail).join("\n")
    }),
  )
  expect(plans[0]).toMatch(/SEARCH affiliation USING INDEX affiliation_person/)
  expect(plans[1]).toMatch(/SEARCH contact USING INDEX contact_owner_person/)
  expect(plans[1]).toMatch(/SEARCH contact USING INDEX contact_owner_affiliation/)
})
