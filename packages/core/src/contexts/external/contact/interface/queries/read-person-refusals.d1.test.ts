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
    new Map(
      (await new ReadPersonRefusals(contacts.context).execute({ people, on })).map((person) => [
        person.id,
        [person.refuses_calls, person.refuses_fax, person.cannot_receive_email],
      ]),
    )

  return { ...contacts, own, read }
}

const phoneOf = (number: string) => ({ type: "phone" as const, number })
const phone = phoneOf("03-0000-0000")
const other = phoneOf("03-1111-1111")
const call_refusal = { on: "2026-05-01", note: null }
const ids = (count: number) => Array.from({ length: count }, () => crypto.randomUUID())
const calls = [true, false, false]
const fax = [false, true, false]
const email = [false, false, true]

test("断られていない使える番号が一つでも残れば、電話を断った人物とみなさない", async () => {
  const { own, read } = await setup()
  const [refusing, reachable, silent, moved, voided] = ids(5) as [
    string,
    string,
    string,
    string,
    string,
  ]
  await own(silent, { channel: other })
  await own(refusing, { channel: phone, call_refusal })
  await own(refusing, { channel: { type: "email", address: "you@example.com" } })
  await own(reachable, { channel: phone, call_refusal })
  await own(reachable, { channel: other })
  // 断られていない番号でも、使わなくなったもの、まだ使えないもの、取り消したものは残っているとみなさない。
  await own(moved, { channel: phone, call_refusal })
  await own(moved, { channel: phoneOf("03-2222-2222"), valid_until: on })
  await own(moved, { channel: phoneOf("03-3333-3333"), valid_from: "2027-04-02" })
  await own(moved, { channel: phoneOf("03-4444-4444"), status: "voided" })
  // 断られた番号を取り消しても、断られたことは残る。
  await own(voided, { channel: phone, status: "voided", call_refusal })

  expect(await read([refusing, reachable, silent, moved, voided])).toEqual(
    new Map([refusing, moved, voided].map((person) => [person, calls])),
  )
  expect(await read([])).toEqual(new Map())
})

test("同じ番号は、書き方、持ち主、取り消しが違っても、断られた番号とみなす", async () => {
  const { own, save, read } = await setup()
  const [again, shared, untouched] = ids(3) as [string, string, string]
  await own(again, { channel: phone, status: "voided", call_refusal })
  await own(again, { channel: phoneOf("(03)00000000") })
  await save({
    id: crypto.randomUUID(),
    owner: { type: "organization", organization_id: crypto.randomUUID() },
    channel: other,
    call_refusal,
  })
  await own(shared, { channel: other })
  // 同じ番号のFAXは、電話を断られたことに関わらない。
  await own(untouched, { channel: { type: "fax", number: other.number } })

  expect(await read([again, shared, untouched])).toEqual(
    new Map([again, shared].map((person) => [person, calls])),
  )
})

test("同じアドレスの最後の拒否の後に同意が無ければ、宣伝のメールを断ったとみなす", async () => {
  const { own, save, read } = await setup()
  const [refusing, agreed, mistaken] = ids(3) as [string, string, string]
  const refused = { consent: null, refusal: eventOn("2026-05-01") }
  const again = { consent: eventOn("2026-06-01"), refusal: null }
  const mailOf = (address: string) => ({ type: "email" as const, address })
  await own(refusing, {
    channel: mailOf("a@example.com"),
    marketing_email: { consent: eventOn("2026-05-01"), refusal: eventOn("2026-05-01") },
  })
  const id = await own(agreed, { channel: mailOf("b@example.com"), marketing_email: refused })
  // 取り消した連絡先の同意は数えない。
  await own(mistaken, { channel: mailOf("c@example.com"), marketing_email: refused })
  await own(mistaken, {
    channel: mailOf("C@example.com"),
    marketing_email: again,
    status: "voided",
  })
  const people = [refusing, agreed, mistaken]
  expect(await read(people)).toEqual(new Map(people.map((person) => [person, email])))
  await save({
    id,
    owner: { type: "person", person_id: agreed },
    channel: mailOf("b@example.com"),
    expected_revision: 1,
    marketing_email: { ...refused, consent: again.consent },
  })
  expect(await read(people)).toEqual(new Map([refusing, mistaken].map((person) => [person, email])))
})

test("FAXの拒否は同じ番号の電話に関わらず、届かなかったアドレスは断られたのと同じに数える", async () => {
  const { own, save, read } = await setup()
  const [faxed, dialed, bounced, reachable, corrected] = ids(5) as [
    string,
    string,
    string,
    string,
    string,
  ]
  const fax_refusal = { on: "2026-05-01", note: null }
  const mailOf = (address: string) => ({ type: "email" as const, address })
  await own(faxed, { channel: { type: "fax", number: phone.number }, fax_refusal })
  // 同じ番号の電話は、FAXを断られたことに関わらない。
  await own(dialed, { channel: phone })
  await own(bounced, { channel: mailOf("a@example.com"), undeliverable_on: "2026-05-01" })
  await own(bounced, {
    channel: mailOf("b@example.com"),
    marketing_email: { consent: null, refusal: eventOn("2026-05-01") },
  })
  await own(reachable, { channel: mailOf("A@example.com") })
  await own(reachable, { channel: mailOf("c@example.com") })
  const mistaken = {
    id: crypto.randomUUID(),
    owner: { type: "person" as const, person_id: corrected },
    channel: mailOf("d@example.com"),
  }
  await save({ ...mistaken, undeliverable_on: "2026-05-01" })
  const people = [faxed, dialed, bounced, reachable, corrected]

  expect(await read(people)).toEqual(
    new Map([
      [faxed, fax],
      [bounced, email],
      [corrected, email],
    ]),
  )
  // 取り消した連絡先に残る、届かなかった日は数えない。
  await save({
    ...mistaken,
    expected_revision: 1,
    undeliverable_on: "2026-05-01",
    status: "voided",
  })
  await own(corrected, { channel: mistaken.channel })
  expect(await read([corrected])).toEqual(new Map())
})

test("続いている所属の番号だけを使える番号とみなし、連絡先と所属を索引で引く", async () => {
  const { db, issued, save, own, read } = await setup()
  const [staying, left, over, organization] = ids(4) as [string, string, string, string]
  const account = await db.prepare("SELECT id FROM system_accounts").first<string>("id")

  const record = (table: string, id: string, snapshot: Record<string, unknown>) =>
    db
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

  await record("organization_revisions", organization, { name: "Example Holdings" })

  for (const [person, ends_on, ending] of [
    [staying, null, null],
    [left, on, { type: "left" }],
    // 終わったことだけが分かり、終わった日が分からない。
    [over, null, { type: "unknown" }],
  ] as const) {
    const affiliation = crypto.randomUUID()
    await record("person_revisions", person, { name: "Alex Example" })
    await record("affiliation_revisions", affiliation, {
      person_id: person,
      organization_id: organization,
      department_id: null,
      title: null,
      starts_on: null,
      ends_on,
      ending,
      status: "active",
    })
    await own(person, { channel: phone, call_refusal })
    await save({
      id: crypto.randomUUID(),
      owner: { type: "affiliation", affiliation_id: affiliation },
      channel: other,
    })
  }

  issued.length = 0
  expect(await read([staying, left, over])).toEqual(
    new Map([left, over].map((person) => [person, calls])),
  )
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

  for (const index of ["contact_owner_person", "contact_owner_affiliation", "contact_value"]) {
    expect(plans[1]).toContain(`SEARCH current USING INDEX ${index}`)
  }

  // 断られた番号を連絡先ごとに全て読むと、大きな名簿で時間が二乗に伸びる。
  expect(plans[1]).toMatch(/SEARCH refused USING AUTOMATIC \w+ INDEX \(type=\? AND value=\?\)/)
})
