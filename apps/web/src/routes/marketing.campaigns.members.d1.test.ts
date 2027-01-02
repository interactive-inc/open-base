import { expect, test } from "vitest"
import { campaignOf } from "@open-base/core/marketing/campaign/test/campaign.test-support"
import { leadOf } from "@open-base/core/marketing/lead/test/lead.test-support"
import { deleteRecord } from "@tests/delete-record"
import { employedApiFixture } from "@tests/employed-api"

const features = "campaign,lead,person,organization,affiliation,contact,counterparty"
const campaigns = ["campaign:read", "campaign:write"]
const counterparts = ["lead:read", "lead:write", "person:read", "person:write"]

type Json = Record<string, unknown>
type Page = { data: Json[]; next_offset: number | null }

const personOf = () => ({
  id: crypto.randomUUID(),
  expected_revision: 0,
  name: "Alex Example",
  kana: null,
  status: "active",
})

const contactOf = (personId: string, extra: Json = {}) => ({
  id: crypto.randomUUID(),
  expected_revision: 0,
  owner: { type: "person", person_id: personId },
  channel: { type: "phone", number: "03-0000-0000" },
  purpose: "work",
  valid_from: null,
  valid_until: null,
  marketing_email: null,
  status: "active",
  reason: "Exchanged cards",
  ...extra,
})

async function setup(granted: string[] = [...campaigns, ...counterparts]) {
  const api = await employedApiFixture("/", features, granted)
  const post = async (path: string, body: Json, key?: string) => {
    const response = await api.call(path, body, key)
    return { status: response.status, ...((await response.json()) as Json) }
  }
  const read = async (path: string) => {
    const response = await api.call(path)
    expect(response.status).toBe(200)
    return (await response.json()) as Page
  }
  const campaignWith = async (overrides: Parameters<typeof campaignOf>[0] = {}) => {
    const campaign = campaignOf(overrides)
    expect(await post("marketing/campaigns", campaign)).toMatchObject({ status: 200 })
    return campaign.id
  }
  return {
    ...api,
    post,
    campaignWith,
    add: (body: Json, key?: string) =>
      post("marketing/campaigns/members/additions", { assignee_employee_id: null, ...body }, key),
    edit: (body: Json, key?: string) => post("marketing/campaigns/members", body, key),
    members: (query: string) => read(`marketing/campaigns/members?${query}`),
    summary: async (id: string) =>
      (await read(`marketing/campaigns/summaries?campaign_id=${id}`)).data[0],
  }
}

test("足す相手の種類ごとに、その台帳を読む権限も求め、記録されていない相手を断る", async () => {
  const { add, post, campaignWith, grant, call } = await setup(campaigns)
  const campaign_id = await campaignWith()
  const [lead, person] = [leadOf(), personOf()]
  const leads = { campaign_id, members: [{ type: "lead", id: lead.id }] }
  const people = { campaign_id, members: [{ type: "person", id: person.id }] }

  for (const body of [leads, { campaign_id, leads: {} }]) {
    expect(await add(body)).toMatchObject({ status: 403, error: "lead_reference_forbidden" })
  }
  expect(await add(people)).toMatchObject({ status: 403, error: "person_reference_forbidden" })
  for (const key of ["lead:read", "lead:write"]) {
    await grant(key).run()
  }
  expect(await post("marketing/leads", lead)).toMatchObject({ status: 200 })
  expect(await add(leads)).toMatchObject({ status: 200, added: 1 })
  expect(await add(people)).toMatchObject({ status: 403 })
  for (const key of ["person:read", "person:write"]) {
    await grant(key).run()
  }
  expect(await post("external/people", person)).toMatchObject({ status: 200 })
  expect(await add(people)).toMatchObject({ status: 200, added: 1 })

  for (const type of ["lead", "person"]) {
    expect(await add({ campaign_id, members: [{ type, id: crypto.randomUUID() }] })).toMatchObject({
      status: 409,
      error: "campaign_member_unavailable",
    })
  }
  expect(await add({ ...leads, campaign_id: crypto.randomUUID() })).toMatchObject({
    status: 404,
    error: "campaign_not_found",
  })
  expect(await add({ ...leads, assignee_employee_id: "unknown" })).toMatchObject({
    status: 409,
    error: "campaign_assignee_unavailable",
  })

  for (const body of [
    { campaign_id, assignee_employee_id: null },
    { ...leads, assignee_employee_id: null, leads: {} },
    { campaign_id, assignee_employee_id: null, members: [] },
    {
      campaign_id,
      assignee_employee_id: null,
      leads: { unassigned: true, owner_employee_id: "someone" },
    },
  ]) {
    expect((await call("marketing/campaigns/members/additions", body)).status).toBe(400)
  }
  expect((await call("marketing/campaigns/members")).status).toBe(400)
})

test("条件に当たるリードを足し、対象外と電話を断ったリードは足さず、再送で増えない", async () => {
  const { add, post, campaignWith, members, summary, person, db } = await setup()
  const refusal = { on: "2026-04-01", note: null }
  const leads = [
    leadOf({ source: "Seminar" }),
    leadOf({ source: "Seminar", call_refusal: refusal }),
    leadOf({ source: "Seminar", status: "excluded", excluded_reason: "not_target" }),
    leadOf({ source: "Website" }),
  ]
  for (const lead of leads) {
    expect(await post("marketing/leads", lead)).toMatchObject({ status: 200 })
  }
  const calls = await campaignWith({ channel: "call" })
  const addition = {
    campaign_id: calls,
    assignee_employee_id: person.employeeId,
    leads: { source: "Seminar" },
  }
  const key = crypto.randomUUID()
  expect(await add(addition, key)).toEqual({
    status: 200,
    added: 1,
    already_members: 0,
    skipped: 2,
  })
  expect(await add(addition, key)).toEqual({
    status: 200,
    added: 0,
    already_members: 1,
    skipped: 2,
  })
  expect((await members(`campaign_id=${calls}`)).data).toMatchObject([
    {
      type: "lead",
      id: leads[0]?.id,
      revision: 1,
      status: "pending",
      assignee_employee_id: person.employeeId,
      is_reachable: true,
    },
  ])

  // 電話の拒否は、電話のほかの手段には効かない。
  const letters = await campaignWith({ channel: "post" })
  expect(await add({ campaign_id: letters, leads: {} })).toMatchObject({ added: 3, skipped: 1 })
  expect(await summary(letters)).toEqual({
    campaign_id: letters,
    members: 3,
    pending: 3,
    working: 0,
    done: 0,
    responded: 0,
    opportunities: null,
  })
  const audited = db.prepare(
    "SELECT count(*) AS count FROM system_audit_events WHERE action LIKE 'campaign%'",
  )
  expect(await audited.first("count")).toBe(0)
})

test("電話を断った人物と利用停止の人物は電話の名簿に足さず、足した後に断ると掛けてよい相手から外す", async () => {
  const { add, post, campaignWith, members } = await setup([
    ...campaigns,
    ...counterparts,
    "organization:read",
    "affiliation:read",
    "contact:read",
    "contact:write",
  ])
  const campaign_id = await campaignWith({ channel: "call" })
  const [open, closed, stopped] = [personOf(), personOf(), { ...personOf(), status: "inactive" }]
  for (const person of [open, closed, stopped]) {
    expect(await post("external/people", person)).toMatchObject({ status: 200 })
  }
  const phone = contactOf(open.id)
  expect(await post("external/contacts", phone)).toMatchObject({ status: 200 })
  const call_refusal = { on: "2026-04-01", note: "Asked not to call" }
  // 断られた番号を、書き方を変えて登録し直しても、断られた番号のままになる。
  const again = { channel: { type: "phone", number: "(03)11111111" } }
  for (const extra of [
    { channel: { type: "phone", number: "03-1111-1111" }, call_refusal },
    again,
  ]) {
    expect(await post("external/contacts", contactOf(closed.id, extra))).toMatchObject({
      status: 200,
    })
  }
  const all = [open, closed, stopped].map((person) => ({ type: "person", id: person.id }))
  expect(await add({ campaign_id, members: all })).toMatchObject({ added: 1, skipped: 2 })
  expect((await members(`campaign_id=${campaign_id}`)).data).toMatchObject([
    { type: "person", id: open.id, is_reachable: true },
  ])

  const later = { ...phone, expected_revision: 1, call_refusal }
  expect(await post("external/contacts", later)).toMatchObject({ status: 200 })
  const kept = (await members(`member=person:${open.id}`)).data
  expect(kept).toMatchObject([{ campaign_id, id: open.id, is_reachable: false }])
  expect(JSON.stringify(kept)).not.toMatch(/Alex|0000-0000|refusal|Asked/)
})

test("FAXを断られた相手はFAXの名簿に、メールが届かない相手はメールの名簿に足さず、ほかの手段には足せる", async () => {
  const { add, post, campaignWith, members } = await setup([
    ...campaigns,
    ...counterparts,
    "organization:read",
    "affiliation:read",
    "contact:read",
    "contact:write",
  ])
  const refusal = { on: "2026-04-01", note: null }
  const [faxed, bounced, partial] = [personOf(), personOf(), personOf()]
  for (const person of [faxed, bounced, partial]) {
    expect(await post("external/people", person)).toMatchObject({ status: 200 })
  }
  const email = (address: string, extra: Json = {}) => ({
    channel: { type: "email", address },
    ...extra,
  })
  const undeliverable_on = "2026-04-01"
  const latest = contactOf(partial.id, email("alex@example.com"))
  for (const contact of [
    contactOf(faxed.id, { channel: { type: "fax", number: "03-0000-0001" }, fax_refusal: refusal }),
    contactOf(bounced.id, email("you@example.com", { undeliverable_on })),
    // 届かないアドレスのほかに届くアドレスがある人物には、メールで声を掛けられる。
    contactOf(partial.id, email("old@example.com", { undeliverable_on })),
    latest,
  ]) {
    expect(await post("external/contacts", contact)).toMatchObject({ status: 200 })
  }
  const leads = [
    leadOf({ fax: "03-0000-0002", fax_refusal: refusal }),
    leadOf({ email: "me@example.com", email_undeliverable_on: undeliverable_on }),
  ]
  for (const lead of leads) {
    expect(await post("marketing/leads", lead)).toMatchObject({ status: 200 })
  }
  const everyone = [
    ...leads.map((lead) => ({ type: "lead", id: lead.id })),
    ...[faxed, bounced, partial].map((person) => ({ type: "person", id: person.id })),
  ]
  const added = async (channel: "fax" | "email" | "call" | "post") => {
    const campaign_id = await campaignWith({ channel })
    expect(await add({ campaign_id, members: everyone })).toMatchObject({ status: 200 })
    return { campaign_id, ids: (await members(`campaign_id=${campaign_id}`)).data.map((m) => m.id) }
  }

  expect(new Set((await added("fax")).ids)).toEqual(new Set([leads[1]?.id, bounced.id, partial.id]))
  const mailing = await added("email")
  expect(new Set(mailing.ids)).toEqual(new Set([leads[0]?.id, faxed.id, partial.id]))
  for (const channel of ["call", "post"] as const) {
    expect((await added(channel)).ids).toHaveLength(5)
  }

  const later = { ...latest, expected_revision: 1, undeliverable_on }
  expect(await post("external/contacts", later)).toMatchObject({ status: 200 })
  expect(
    (await members(`member=person:${partial.id}`)).data.find(
      (member) => member.campaign_id === mailing.campaign_id,
    ),
  ).toMatchObject({ is_reachable: false })
})

test("取引を始めたリードは名簿から外し、代わりに足す人物にも、リードが断られたことが効く", async () => {
  const { add, post, campaignWith, members } = await setup([
    ...campaigns,
    ...counterparts,
    ...["organization", "affiliation", "contact", "counterparty"].flatMap((key) => [
      `${key}:read`,
      `${key}:write`,
    ]),
  ])
  const letters = await campaignWith({ channel: "post" })
  const lead = leadOf({
    person_name: "Alex Example",
    phone: "03-0000-0000",
    call_refusal: { on: "2026-04-01", note: null },
  })
  const named = { members: [{ type: "lead", id: lead.id }] }
  expect(await post("marketing/leads", lead)).toMatchObject({ status: 200 })
  expect(await add({ campaign_id: letters, ...named })).toMatchObject({ added: 1 })

  const started: Json = await post(`marketing/leads/${lead.id}/conversion`, {
    expected_revision: 1,
    organization_id: null,
    person_id: null,
    opportunity: null,
  })
  expect(started).toMatchObject({ status: 200 })
  expect((await members(`campaign_id=${letters}`)).data).toMatchObject([
    { type: "lead", id: lead.id, is_reachable: false },
  ])
  // 電話を断られただけのリードなら足せる手段でも、取引を始めたリードは足さない。
  const others = await campaignWith({ channel: "post" })
  for (const chosen of [named, { leads: {} }]) {
    expect(await add({ campaign_id: others, ...chosen })).toMatchObject({ added: 0, skipped: 1 })
  }

  const person = { members: [{ type: "person", id: started.person_id }] }
  expect(await add({ campaign_id: letters, ...person })).toMatchObject({ added: 1 })
  expect(
    await add({ campaign_id: await campaignWith({ channel: "call" }), ...person }),
  ).toMatchObject({ added: 0, skipped: 1 })
})

test("進み具合を直し、再送を同じ結果で返し、古い番号と同時の訂正の片方を断り、外せる", async () => {
  const { add, edit, post, campaignWith, members, summary, person, call } = await setup()
  const campaign_id = await campaignWith()
  const lead = leadOf()
  expect(await post("marketing/leads", lead)).toMatchObject({ status: 200 })
  const member = { type: "lead", id: lead.id }
  const change = {
    campaign_id,
    ...member,
    expected_revision: 1,
    status: "working",
    responded_on: "2026-04-02",
    assignee_employee_id: person.employeeId,
  }
  expect(await edit(change)).toMatchObject({ status: 404, error: "campaign_member_not_found" })
  expect(await add({ campaign_id, members: [member] })).toMatchObject({ added: 1 })

  const key = crypto.randomUUID()
  expect(await edit(change, key)).toEqual({ status: 200, revision: 2 })
  expect(await edit(change, key)).toEqual({ status: 200, revision: 2 })
  expect(await edit({ ...change, status: "done" }, key)).toMatchObject({
    status: 409,
    error: "idempotency_key_reused",
  })
  expect(await edit(change)).toMatchObject({
    status: 409,
    error: "campaign_member_revision_conflict",
  })
  expect(
    await edit({ ...change, expected_revision: 2, assignee_employee_id: "unknown" }),
  ).toMatchObject({ status: 409, error: "campaign_assignee_unavailable" })
  const edits = await Promise.all(
    ["done", "pending"].map((status) => edit({ ...change, expected_revision: 2, status })),
  )
  expect(edits.map((result) => result.status).toSorted((a, b) => a - b)).toEqual([200, 409])
  expect(await summary(campaign_id)).toMatchObject({ members: 1, responded: 1 })
  expect((await members(`campaign_id=${campaign_id}&status=working`)).data).toEqual([])

  const path = `marketing/campaigns/${campaign_id}/members/lead/${lead.id}`
  expect(await deleteRecord(call, path, 2)).toMatchObject({
    status: 409,
    error: "campaign_member_revision_conflict",
  })
  expect(await deleteRecord(call, path, 3)).toMatchObject({ status: 200 })
  expect(await deleteRecord(call, path, 3)).toMatchObject({
    status: 404,
    error: "campaign_member_not_found",
  })
  expect((await members(`campaign_id=${campaign_id}`)).data).toEqual([])
})

test("名簿に居るリードと人物は消さず、キャンペーンを消すと名簿も消えて、相手を消せる", async () => {
  const { add, post, campaignWith, members, call } = await setup()
  const campaign_id = await campaignWith()
  const [lead, person] = [leadOf(), personOf()]
  expect(await post("marketing/leads", lead)).toMatchObject({ status: 200 })
  expect(await post("external/people", person)).toMatchObject({ status: 200 })
  const both = [
    { type: "lead", id: lead.id },
    { type: "person", id: person.id },
  ]
  expect(await add({ campaign_id, members: both })).toMatchObject({ added: 2 })
  expect(await deleteRecord(call, `marketing/leads/${lead.id}`, 1)).toMatchObject({
    status: 409,
    error: "lead_referenced",
  })
  expect(await deleteRecord(call, `external/people/${person.id}`, 1)).toMatchObject({
    status: 409,
    error: "person_referenced",
  })
  expect(await deleteRecord(call, `marketing/campaigns/${campaign_id}`, 1)).toMatchObject({
    status: 200,
  })
  expect((await members(`member=lead:${lead.id}`)).data).toEqual([])
  expect(await deleteRecord(call, `marketing/leads/${lead.id}`, 1)).toMatchObject({ status: 200 })
  expect(await deleteRecord(call, `external/people/${person.id}`, 1)).toMatchObject({ status: 200 })
})

test("配信直前に本人の宛先と版を照合し、両台帳の拒否を未来の同意で解除しない", async () => {
  const api = await setup([
    ...campaigns,
    ...counterparts,
    "contact:read",
    "contact:write",
    "organization:read",
    "affiliation:read",
  ])
  const call = (path: string, body?: Json, day = "02") =>
    api.call(path, body, undefined, undefined, undefined, undefined, `2099-02-${day}T00:00:00.000Z`)
  const event = (on: string) => ({ on, evidence: { kind: "email" as const, reference: null } })
  const consent = event("2099-01-31")
  const initial = { consent, refusal: null }
  const lead = leadOf({ email: "YOU@example.com", marketing_email: initial })
  const person = personOf()
  const contact = contactOf(person.id, {
    channel: { type: "email", address: "you@example.com" },
    marketing_email: initial,
  })
  const campaign = campaignOf({ channel: "email", status: "active" })
  const save = async (path: string, body: Json) => expect((await call(path, body)).status).toBe(200)
  await save("marketing/campaigns", campaign)
  await save("external/people", person)
  await save("external/contacts", contact)
  await save("marketing/leads", lead)
  const members = [
    { type: "lead", id: lead.id },
    { type: "person", id: person.id },
  ]
  await save("marketing/campaigns/members/additions", {
    campaign_id: campaign.id,
    members,
    assignee_employee_id: null,
  })
  const base = `marketing/campaigns/members?campaign_id=${campaign.id}`
  const check = async (id: string, revision: number, day = "02", member = `lead:${lead.id}`) => {
    const response = await call(
      `${base}&member=${member}&email_record_id=${id}&email_revision=${revision}`,
      undefined,
      day,
    )
    expect(response.status).toBe(200)
    const result = (await response.json()) as Page
    expect(JSON.stringify(result)).not.toMatch(/example.com/i)
    return result.data[0]
  }
  expect((await call(`${base}&email_record_id=${lead.id}`)).status).toBe(400)
  expect(await check(lead.id, 1)).toMatchObject({
    email_basis: { id: lead.id, revision: 1, campaign_revision: 1, consent_on: consent.on },
  })
  expect(await check(contact.id, 1, "02", `person:${person.id}`)).toMatchObject({
    is_reachable: true,
  })
  expect(await check(contact.id, 1)).toMatchObject({ email_block: "record_unavailable" })
  const refusal = event("2099-02-01")
  await save("external/contacts", {
    ...contact,
    expected_revision: 1,
    marketing_email: { consent, refusal },
  })
  expect(await check(lead.id, 1)).toMatchObject({
    is_reachable: false,
    email_block: "refused_or_undeliverable",
  })
  expect(await check(contact.id, 1, "02", `person:${person.id}`)).toMatchObject({
    is_reachable: false,
    email_block: "record_unavailable",
  })
  const future = { consent: event("2099-02-03"), refusal }
  for (const [path, record, revision] of [
    ["external/contacts", contact, 2],
    ["marketing/leads", lead, 1],
  ] as const) {
    await save(path, { ...record, expected_revision: revision, marketing_email: future })
  }
  const list = (await (await call(base)).json()) as Page
  expect(list.data.map((member) => member.is_reachable)).toEqual([false, false])
  expect(await check(lead.id, 2)).toMatchObject({ email_block: "consent_not_effective" })
  expect(await check(lead.id, 2, "03")).toMatchObject({ is_reachable: true })
  expect(
    (
      await call("marketing/leads", {
        ...lead,
        expected_revision: 2,
        email: "new@example.com",
        marketing_email: future,
      })
    ).status,
  ).toBe(409)
  expect(
    (
      await call("external/contacts", {
        ...contact,
        expected_revision: 3,
        channel: { type: "email", address: "new@example.com" },
        marketing_email: future,
      })
    ).status,
  ).toBe(409)
})
