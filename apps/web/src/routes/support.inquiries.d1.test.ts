import { addMigratedEmployee } from "@tests/company/add-migrated-employee.test-support"
import { expect, test } from "vitest"
import { leadOf } from "@open-base/core/marketing/lead/test/lead.test-support"
import { deleteRecord } from "@tests/delete-record"
import { employedApiFixture } from "@tests/employed-api"
import { registerOpportunityStage } from "@tests/register-opportunity-stage"
import { requestChannel } from "@/lib/request-channel"

const root = "support/inquiries"
const features = "inquiry,person,organization,affiliation,contact,counterparty,lead,opportunity"
const inquiryPermissions = [
  "inquiry:read",
  "inquiry:write",
  "inquiry:link",
  "inquiry:harassment",
  "inquiry:disclose",
  "inquiry:erase",
]
const everything = [
  ...inquiryPermissions,
  "person:read",
  "person:write",
  "organization:read",
  "organization:write",
  "affiliation:read",
  "contact:read",
  "contact:write",
]
// 検査用数字の算式から作った架空の個人番号と法人番号。実在の番号ではない。
const individualNumber = "1234-5678-9018"
const corporateNumber = "8000000000001"
const otherCorporateNumber = "7000000000002"
const DAY = 86_400_000

type Json = Record<string, unknown>

async function setup(
  permissions = everything,
  settings: { INQUIRY_RETENTION_DAYS?: string; INQUIRY_HARASSMENT_ROLE?: string } = {},
) {
  const api = await employedApiFixture("/", features, permissions, 1, settings)
  const at = api.fixture.at
  const send = (path: string, body?: unknown, key?: string, now?: string) =>
    api.call(path, body, key, features, undefined, api.person, now ?? at.toISOString())
  const status = async (path: string, body?: unknown, key?: string) =>
    (await send(path, body, key)).status
  const failure = async (path: string, body: unknown, now?: string) => {
    const response = await send(path, body, undefined, now)
    const { error } = (await response.json()) as { error?: string }
    return { status: response.status, message: error }
  }
  const read = async <T = Json>(path: string) => {
    const response = await send(path)
    expect(response.status).toBe(200)
    return (await response.json()) as T
  }
  const later = (days: number) => new Date(at.getTime() + days * DAY).toISOString()
  return { ...api, at, send, status, failure, read, later }
}

/** 台帳にいない相手。 */
const requesterOf = (extra: Json = {}): Json => ({
  type: "unknown",
  name: " Alex Example ",
  organization_name: "Example Trading",
  title: "Buyer",
  email: "you@example.com",
  phone: "+81 90-0000-1234",
  address: "1-1 Example",
  corporate_number: null,
  ...extra,
})

function inquiryOf(at: Date, extra: Json = {}): Json & { id: string } {
  return {
    id: crypto.randomUUID(),
    expected_revision: 0,
    subject: "Question about an order",
    body: "The delivery has not arrived yet.",
    channel: "email",
    received_at: new Date(at.getTime() - 3_600_000).toISOString(),
    requester: requesterOf(),
    customer_type: null,
    assignee_id: null,
    status: "new",
    reason: "Received",
    ...extra,
  }
}

const next = (record: Json, revision: number, extra: Json) => ({
  ...record,
  expected_revision: revision,
  reason: "Update",
  ...extra,
})

function entryOf(inquiryId: string, extra: Json = {}): Json & { id: string } {
  return {
    id: crypto.randomUUID(),
    expected_revision: 0,
    inquiry_id: inquiryId,
    kind: "note",
    channel: null,
    corrects_id: null,
    body: "Checked the shipment status.",
    ...extra,
  }
}

test("問い合わせは機能と参照の権限を求め、相手の人物には人物の機能と参照の権限を求める", async () => {
  const { send, status, grant, at, read } = await setup(["inquiry:read"])
  expect((await send(root, undefined, undefined)).status).toBe(200)
  const disabled = await setup(["inquiry:read"])
  expect(
    (
      await disabled.call(
        root,
        undefined,
        undefined,
        "person",
        undefined,
        disabled.person,
        disabled.at.toISOString(),
      )
    ).status,
  ).toBe(404)
  const inquiry = inquiryOf(at)
  expect(await status(root, inquiry)).toBe(403)
  await grant("inquiry:write").run()
  expect(await status(root, inquiry)).toBe(200)
  const person = {
    id: crypto.randomUUID(),
    expected_revision: 0,
    name: "Alex Example",
    kana: null,
    status: "active",
    reason: "Register",
  }
  const ofPerson = inquiryOf(at, {
    requester: { type: "person", person_id: person.id, contact_id: null },
  })
  const forbidden = await send(root, ofPerson)
  expect(forbidden.status).toBe(403)
  expect(await forbidden.json()).toMatchObject({ error: "person_reference_forbidden" })
  await grant("person:read").run()
  expect((await send(root, ofPerson)).status).toBe(404)
  await grant("person:write").run()
  expect(await status("external/people", person)).toBe(200)
  expect(await status(root, ofPerson)).toBe(200)
  const { data } = await read<{ data: Json[] }>(`${root}?person_id=${person.id}`)
  expect(data.map((row) => row.id)).toEqual([ofPerson.id])
})

test("内容も理由も無い問い合わせを受けて終えられ、名乗らなかった項目は null で残す", async () => {
  const { status, failure, read, at, send } = await setup()
  const inquiry = inquiryOf(at, {
    subject: "Brochure request",
    body: "",
    reason: undefined,
    requester: {
      type: "unknown",
      organization_name: "Example Trading",
      phone: "＋81 90 0000 1234",
    },
  })
  expect(await status(root, inquiry)).toBe(200)
  const closed = { ...inquiry, expected_revision: 1, status: "closed" }
  const key = crypto.randomUUID()
  for (let i = 0; i < 2; i++) {
    expect(await (await send(root, closed, key)).json()).toEqual({ id: inquiry.id, revision: 2 })
  }
  expect(await (await send(root, { ...closed, reason: "Sent" }, key)).json()).toMatchObject({
    error: "idempotency_key_reused",
  })
  const { data } = await read<{ data: Json[] }>(`${root}?id=${inquiry.id}&history=true`)
  expect(data.map((row) => row.status)).toEqual(["closed", "new"])
  for (const row of data) {
    expect(row).not.toHaveProperty("reason")
    expect(row).toMatchObject({
      body: "",
      requester: {
        type: "unknown",
        name: null,
        organization_name: "Example Trading",
        title: null,
        email: null,
        phone: "+81 90 0000 1234",
        address: null,
        corporate_number: null,
      },
    })
  }
  // 読んだ記録をそのまま送り返しても、同じ相手とみなす。
  expect(
    await status(root, {
      ...closed,
      requester: data[0]?.requester,
      expected_revision: 2,
      status: "reopened",
    }),
  ).toBe(200)
  expect(
    await failure(root, {
      ...closed,
      requester: { type: "unknown", organization_name: "Example Trading" },
      expected_revision: 3,
      status: "in_progress",
    }),
  ).toMatchObject({ status: 409, message: "inquiry_content_fixed" })
  expect(
    await status(
      root,
      inquiryOf(at, { requester: { type: "unknown", title: "Buyer", address: "1-1 Example" } }),
    ),
  ).toBe(400)
})

test("相手が台帳にいなくても受け付け、名乗った値は受け取ったまま残し、相手の連絡先は人物のものに限る", async () => {
  const { status, failure, read, at } = await setup()
  const inquiry = inquiryOf(at)
  expect(await status(root, inquiry)).toBe(200)
  const { data } = await read<{ data: Array<{ requester: Json }> }>(`${root}?id=${inquiry.id}`)
  expect(data[0]?.requester).toEqual(requesterOf())
  const person = {
    id: crypto.randomUUID(),
    expected_revision: 0,
    name: "Sam Example",
    kana: null,
    status: "active",
    reason: "Register",
  }
  const other = { ...person, id: crypto.randomUUID(), name: "Kim Example" }
  expect(await status("external/people", person)).toBe(200)
  expect(await status("external/people", other)).toBe(200)
  const contact = {
    id: crypto.randomUUID(),
    expected_revision: 0,
    owner: { type: "person", person_id: other.id },
    channel: { type: "email", address: "kim@example.com" },
    purpose: "work",
    valid_from: null,
    valid_until: null,
    marketing_email: null,
    status: "active",
    reason: "Register",
  }
  expect(await status("external/contacts", contact)).toBe(200)
  expect(
    await failure(
      root,
      inquiryOf(at, {
        requester: { type: "person", person_id: person.id, contact_id: contact.id },
      }),
    ),
  ).toMatchObject({ status: 404, message: "contact_not_found" })
  expect(
    await status(
      root,
      inquiryOf(at, { requester: { type: "person", person_id: other.id, contact_id: contact.id } }),
    ),
  ).toBe(200)
  expect(
    await failure(
      root,
      inquiryOf(at, { requester: { type: "counterparty", counterparty_id: crypto.randomUUID() } }),
    ),
  ).toMatchObject({ status: 403, message: "counterparty_reference_forbidden" })
  expect(
    await failure(
      root,
      inquiryOf(at, { requester: { type: "organization", organization_id: crypto.randomUUID() } }),
    ),
  ).toMatchObject({ status: 404, message: "organization_not_found" })
  expect(
    await failure(
      root,
      inquiryOf(at, { requester: { type: "employee", employee_id: crypto.randomUUID() } }),
    ),
  ).toMatchObject({ status: 404, message: "employee_not_found" })
  expect(
    await failure(root, inquiryOf(at, { received_at: new Date(at.getTime() + DAY).toISOString() })),
  ).toMatchObject({ status: 409, message: "inquiry_received_in_future" })
})

test("状態は決めた遷移だけで進み、終了した問い合わせは再開して同じ問い合わせを続ける", async () => {
  const { status, failure, read, at, send, person } = await setup()
  const inquiry = inquiryOf(at, {
    requester: { type: "employee", employee_id: person.employeeId },
  })
  expect(await failure(root, { ...inquiry, status: "in_progress" })).toMatchObject({
    status: 409,
    message: "inquiry_status_invalid",
  })
  const key = crypto.randomUUID()
  for (let i = 0; i < 2; i++) {
    expect(await (await send(root, inquiry, key)).json()).toEqual({ id: inquiry.id, revision: 1 })
  }
  expect(await (await send(root, { ...inquiry, reason: "Changed" }, key)).json()).toMatchObject({
    error: "idempotency_key_reused",
  })
  expect(await failure(root, inquiry)).toMatchObject({
    status: 409,
    message: "inquiry_revision_conflict",
  })
  expect(await failure(root, next(inquiry, 1, { body: "Edited" }))).toMatchObject({
    status: 409,
    message: "inquiry_content_fixed",
  })
  expect(await failure(root, next(inquiry, 1, { status: "reopened" }))).toMatchObject({
    status: 409,
    message: "inquiry_transition_invalid",
  })
  let revision = 1
  for (const state of ["in_progress", "waiting_on_customer", "resolved", "closed"]) {
    expect(await status(root, next(inquiry, revision, { status: state }))).toBe(200)
    revision += 1
  }
  for (const state of ["in_progress", "resolved"]) {
    expect(await failure(root, next(inquiry, revision, { status: state }))).toMatchObject({
      status: 409,
      message: "inquiry_transition_invalid",
    })
  }
  expect(
    await status(root, next(inquiry, revision, { status: "reopened", customer_type: "consumer" })),
  ).toBe(200)
  expect(await status(root, next(inquiry, revision + 1, { status: "in_progress" }))).toBe(200)
  const { data } = await read<{ data: Array<{ status: string; revision: number }> }>(
    `${root}?id=${inquiry.id}&history=true`,
  )
  expect(data.map((row) => row.status)).toEqual([
    "in_progress",
    "reopened",
    "closed",
    "resolved",
    "waiting_on_customer",
    "in_progress",
    "new",
  ])
})

test("問い合わせからリードと商談をたどれ、省いた版は引き継ぎ、指している間はどちらも消せない", async () => {
  const { call, status, failure, read, at, grant, person, send } = await setup(inquiryPermissions)
  const inquiry = inquiryOf(at)
  for (const type of ["lead", "opportunity"]) {
    const pointing = { ...inquiry, [`${type}_id`]: crypto.randomUUID() }
    expect(await failure(root, pointing)).toMatchObject({
      status: 403,
      message: `${type}_reference_forbidden`,
    })
    await grant(`${type}:read`).run()
    expect(await failure(root, pointing)).toMatchObject({
      status: 404,
      message: `${type}_not_found`,
    })
    await grant(`${type}:write`).run()
  }
  await grant("opportunity:stage").run()
  const lead = leadOf()
  const opportunity = {
    id: crypto.randomUUID(),
    expected_revision: 0,
    name: "Example",
    customer_id: null,
    stage_id: (await registerOpportunityStage(call)).id,
    close_on: null,
    owner_employee_id: null,
    organization_unit_id: null,
    stakeholders: [],
  }
  expect(await status("marketing/leads", lead)).toBe(200)
  expect(await status("commerce/opportunities", opportunity)).toBe(200)

  expect(await status(root, inquiry)).toBe(200)
  const linked = next(inquiry, 1, { status: "in_progress", lead_id: lead.id })
  const key = crypto.randomUUID()
  expect(await status(root, linked, key)).toBe(200)

  // リードの機能が無効でも、省けば引き継いだまま進められる。
  const withoutLeads = async (record: Json) =>
    (await call(root, record, undefined, "inquiry", undefined, person, at.toISOString())).status
  const closed = next(inquiry, 2, { status: "closed" })
  expect(await withoutLeads({ ...closed, lead_id: lead.id })).toBe(403)
  expect(await withoutLeads(closed)).toBe(200)

  // 終えた後に生まれた商談を、終了のまま指す。
  expect(
    await status(root, next(inquiry, 3, { status: "closed", opportunity_id: opportunity.id })),
  ).toBe(200)
  for (const query of [`lead_id=${lead.id}`, `opportunity_id=${opportunity.id}`]) {
    const { data } = await read<{ data: Json[] }>(`${root}?${query}`)
    expect(data).toMatchObject([
      { id: inquiry.id, status: "closed", lead_id: lead.id, opportunity_id: opportunity.id },
    ])
  }

  const leadPath = `marketing/leads/${lead.id}`
  const opportunityPath = `commerce/opportunities/${opportunity.id}`
  expect(await deleteRecord(call, leadPath, 1)).toMatchObject({
    status: 409,
    error: "lead_referenced",
  })
  expect(await deleteRecord(call, opportunityPath, 1)).toMatchObject({
    status: 409,
    error: "opportunity_referenced",
  })

  expect(await status(root, next(inquiry, 4, { status: "closed", lead_id: null }))).toBe(200)
  expect(await deleteRecord(call, leadPath, 1)).toMatchObject({ status: 200 })
  expect(await deleteRecord(call, opportunityPath, 1)).toMatchObject({ status: 409 })
  expect(await status(root, next(inquiry, 5, { status: "closed", opportunity_id: null }))).toBe(200)
  expect(await deleteRecord(call, opportunityPath, 1)).toMatchObject({ status: 200 })

  // 消した後も、前の版には識別子が残り、同じ依頼の再送は保存した版を返す。
  const { data } = await read<{ data: Json[] }>(`${root}?id=${inquiry.id}&history=true`)
  expect(data.map((row) => [row.lead_id, row.opportunity_id])).toEqual([
    [null, null],
    [null, opportunity.id],
    [lead.id, opportunity.id],
    [lead.id, null],
    [lead.id, null],
    [null, null],
  ])
  expect(await (await send(root, linked, key)).json()).toEqual({ id: inquiry.id, revision: 2 })
})

test("担当者の選択は問い合わせの変更者だけに許し、社員の氏名を引く", async () => {
  const api = await setup(["inquiry:read", "inquiry:write"])
  const candidates = await api.read<{ data: Json[] }>(root + "/assignees")
  expect(candidates.data.some((person) => person.kind === "human" && !!person.name)).toBe(true)
  const reader = await setup(["inquiry:read"])
  expect((await reader.send(root + "/assignees")).status).toBe(403)
})

test("担当者はSystemの人かエージェントの主体で、アカウントが有効なものに限り、替えた版が残る", async () => {
  const { status, failure, read, at, db } = await setup()
  const principal = async (kind: string, accountStatus = "active") => {
    const id = crypto.randomUUID()
    const account = crypto.randomUUID()
    await db.batch([
      db
        .prepare(
          "INSERT INTO system_accounts(id,status,token_version,created_at,updated_at) VALUES(?,?,0,100,100)",
        )
        .bind(account, accountStatus),
      db
        .prepare(
          "INSERT INTO system_principals(id,account_id,kind,name,revision,created_at,updated_at) VALUES(?,?,?,'Example',1,100,100)",
        )
        .bind(id, account, kind),
    ])
    return id
  }
  const human = await principal("human")
  const agent = await principal("agent")
  const service = await principal("service")
  const suspended = await principal("agent", "suspended")
  const candidates = await read<{ data: Json[] }>(root + "/assignees")
  expect(candidates.data).toContainEqual({
    id: agent,
    name: "Example",
    kind: "agent",
    active: true,
  })
  expect(candidates.data).toContainEqual({
    id: suspended,
    name: "Example",
    kind: "agent",
    active: false,
  })
  expect(candidates.data).not.toContainEqual(expect.objectContaining({ id: service }))
  expect(JSON.stringify(candidates)).not.toMatch(/@|account_id|role|email/)
  const inquiry = inquiryOf(at)
  expect(await failure(root, { ...inquiry, assignee_id: crypto.randomUUID() })).toMatchObject({
    status: 404,
    message: "inquiry_assignee_not_found",
  })
  expect(await failure(root, { ...inquiry, assignee_id: service })).toMatchObject({
    status: 409,
    message: "inquiry_assignee_kind_invalid",
  })
  expect(await failure(root, { ...inquiry, assignee_id: suspended })).toMatchObject({
    status: 409,
    message: "inquiry_assignee_inactive",
  })
  expect(await status(root, { ...inquiry, assignee_id: human })).toBe(200)
  expect(await status(root, next(inquiry, 1, { assignee_id: agent }))).toBe(200)
  expect(await status(root, next(inquiry, 2, { assignee_id: null }))).toBe(200)
  const { data } = await read<{ data: Array<{ assignee_id: string | null }> }>(
    `${root}?id=${inquiry.id}&history=true`,
  )
  expect(data.map((row) => row.assignee_id)).toEqual([null, agent, human])
  const assigned = await read<{ data: Json[] }>(`${root}?assignee_id=${agent}`)
  expect(assigned.data).toEqual([])
})

test("対応の経過は追記だけで、訂正は元の記録を残して一度だけ指し、終了した問い合わせには足さない", async () => {
  const { status, failure, read, at, db, send } = await setup()
  const inquiry = inquiryOf(at)
  expect(await status(root, inquiry)).toBe(200)
  const entries = `${root}/${inquiry.id}/entries`
  const note = entryOf(inquiry.id)
  const response = entryOf(inquiry.id, {
    kind: "response",
    channel: "email",
    body: "We are on it.",
  })
  expect(await status(entries, note)).toBe(200)
  expect(await status(entries, response)).toBe(200)
  expect(await failure(entries, { ...note, body: "Again" })).toMatchObject({
    status: 409,
    message: "inquiry_entry_exists",
  })
  expect(await status(entries, entryOf(inquiry.id, { kind: "response", channel: null }))).toBe(400)
  expect(await status(entries, entryOf(crypto.randomUUID()))).toBe(400)
  const correction = entryOf(inquiry.id, { corrects_id: note.id, body: "Checked the tracking." })
  expect(
    await failure(entries, { ...correction, kind: "response", channel: "email" }),
  ).toMatchObject({ status: 409, message: "inquiry_entry_correction_kind_mismatch" })
  expect(
    await failure(entries, entryOf(inquiry.id, { corrects_id: crypto.randomUUID() })),
  ).toMatchObject({ status: 404, message: "inquiry_entry_correction_not_found" })
  expect(await status(entries, correction)).toBe(200)
  expect(
    await failure(entries, entryOf(inquiry.id, { corrects_id: note.id, body: "Third" })),
  ).toMatchObject({ status: 409, message: "inquiry_entry_already_corrected" })
  expect(
    await status(entries, entryOf(inquiry.id, { corrects_id: correction.id, body: "Fourth" })),
  ).toBe(200)
  const { data } = await read<{ data: Array<{ id: string; body: string }> }>(entries)
  expect(data.find((row) => row.id === note.id)?.body).toBe("Checked the shipment status.")
  expect(data).toHaveLength(4)
  await expect(
    db.prepare("UPDATE inquiry_entries SET snapshot_json = snapshot_json").run(),
  ).rejects.toThrow(/catalog_revision_immutable/)
  await expect(db.prepare("DELETE FROM inquiry_entries").run()).rejects.toThrow(
    /catalog_revision_retained/,
  )
  await expect(db.prepare("DELETE FROM inquiry_revisions").run()).rejects.toThrow(
    /catalog_revision_retained/,
  )
  expect(await status(root, next(inquiry, 1, { status: "closed" }))).toBe(200)
  expect(await failure(entries, entryOf(inquiry.id))).toMatchObject({
    status: 409,
    message: "inquiry_closed",
  })
  expect(await status(root, next(inquiry, 2, { status: "reopened" }))).toBe(200)
  expect(await status(entries, entryOf(inquiry.id))).toBe(200)
  // 経過を読んだ監査は識別子だけを持ち、本文を持たない。
  const audit = await db
    .prepare(
      "SELECT metadata_json FROM system_audit_events WHERE action='inquiry_entry.records.read'",
    )
    .first<{ metadata_json: string }>()
  expect(audit?.metadata_json).not.toContain("shipment")
  expect((await send(root, undefined)).status).toBe(200)
})

test("対応の経過は、識別子の順でなく記録した順に返す", async () => {
  const { status, read, at, send, later } = await setup()
  const inquiry = inquiryOf(at)
  expect(await status(root, inquiry)).toBe(200)
  const entries = `${root}/${inquiry.id}/entries`
  const ids = Array.from({ length: 3 }, () => crypto.randomUUID())
    .toSorted()
    .toReversed()
  for (const [day, id] of ids.entries()) {
    const response = await send(entries, entryOf(inquiry.id, { id }), undefined, later(day))
    expect(response.status).toBe(200)
  }
  const { data } = await read<{ data: Array<{ id: string }> }>(entries)
  expect(data.map((row) => row.id)).toEqual(ids)
})

test("自由記述に検査用数字の合う個人番号の並びがあれば拒否し、合わない並びは受け付ける", async () => {
  const { status, failure, at } = await setup()
  expect(
    await failure(root, inquiryOf(at, { body: `My number is ${individualNumber}.` })),
  ).toMatchObject({ status: 422, message: "inquiry_individual_number_detected" })
  expect(
    await failure(
      root,
      inquiryOf(at, {
        requester: requesterOf({ address: "１２３４５６７８９０１８" }),
      }),
    ),
  ).toMatchObject({ status: 422, message: "inquiry_individual_number_detected" })
  // 国番号の付いた電話番号は、検査用数字が偶然に合うことがある。
  const inquiry = inquiryOf(at, {
    body: "Order 1234-5678-9017 is late.",
    requester: requesterOf({ phone: individualNumber }),
  })
  expect(await status(root, inquiry)).toBe(200)
  expect(
    await failure(
      `${root}/${inquiry.id}/entries`,
      entryOf(inquiry.id, { body: `Card copy shows ${individualNumber}` }),
    ),
  ).toMatchObject({ status: 422, message: "inquiry_individual_number_detected" })
})

test("台帳にいない相手の結び付けは提案から始め、確定は人の本人か法人番号の一致に限る", async () => {
  const { status, failure, read, at, send } = await setup()
  const organization = (corporate_number: string | null) => ({
    id: crypto.randomUUID(),
    expected_revision: 0,
    name: "Example Trading",
    aliases: [],
    corporate_number,
    status: "active",
    reason: "Register",
  })
  const matching = organization(corporateNumber)
  const other = organization(otherCorporateNumber)
  expect(await status("external/organizations", matching)).toBe(200)
  expect(await status("external/organizations", other)).toBe(200)
  const person = {
    id: crypto.randomUUID(),
    expected_revision: 0,
    name: "Alex Example",
    kana: null,
    status: "active",
    reason: "Register",
  }
  expect(await status("external/people", person)).toBe(200)
  const inquiry = inquiryOf(at, {
    requester: requesterOf({ corporate_number: corporateNumber }),
  })
  expect(await status(root, inquiry)).toBe(200)
  const links = `${root}/${inquiry.id}/links`
  const linkOf = (target: Json, extra: Json = {}): Json & { id: string } => ({
    id: crypto.randomUUID(),
    expected_revision: 0,
    inquiry_id: inquiry.id,
    target,
    basis: "corporate_number_match",
    evidence: "corporate_number",
    status: "confirmed",
    reason: "Matched the corporate number",
    ...extra,
  })
  expect(
    await failure(links, linkOf({ type: "organization", organization_id: other.id })),
  ).toMatchObject({ status: 409, message: "inquiry_link_corporate_number_mismatch" })
  expect(
    await failure(links, linkOf({ type: "organization", organization_id: crypto.randomUUID() })),
  ).toMatchObject({ status: 404, message: "organization_not_found" })
  expect(
    await failure(
      links,
      linkOf(
        { type: "person", person_id: crypto.randomUUID() },
        { basis: "human_confirmed", evidence: "reply" },
      ),
    ),
  ).toMatchObject({ status: 404, message: "person_not_found" })
  const byPerson = linkOf(
    { type: "person", person_id: person.id },
    { basis: "human_confirmed", evidence: "reply", reason: "Confirmed by reply" },
  )
  // 人の代理のAIは確定できず、提案だけができる。
  const delegated = await requestChannel.run("mcp", () => send(links, byPerson))
  expect(await delegated.json()).toMatchObject({
    error: "inquiry_link_human_confirmation_required",
  })
  expect(
    (await requestChannel.run("mcp", () => send(links, { ...byPerson, status: "proposed" })))
      .status,
  ).toBe(200)
  expect(await status(links, next(byPerson, 1, { status: "confirmed" }))).toBe(200)
  const matched = linkOf({ type: "organization", organization_id: matching.id })
  expect(await failure(links, matched)).toMatchObject({
    status: 409,
    message: "inquiry_link_already_confirmed",
  })
  expect(await status(links, next(byPerson, 2, { status: "withdrawn" }))).toBe(200)
  expect(await failure(links, next(byPerson, 3, { status: "confirmed" }))).toMatchObject({
    status: 409,
    message: "inquiry_link_transition_invalid",
  })
  expect(await status(links, matched)).toBe(200)
  const listed = await read<{ data: Array<{ status: string }> }>(links)
  expect(listed.data.map((row) => row.status).sort()).toEqual(["confirmed", "withdrawn"])
  const known = inquiryOf(at, {
    requester: { type: "person", person_id: person.id, contact_id: null },
  })
  expect(await status(root, known)).toBe(200)
  expect(
    await failure(`${root}/${known.id}/links`, {
      ...byPerson,
      id: crypto.randomUUID(),
      inquiry_id: known.id,
    }),
  ).toMatchObject({ status: 409, message: "inquiry_requester_not_unknown" })
})

test("本人の開示は人物を相手とする問い合わせと確定した結び付けの問い合わせを、経過まで書き出して監査する", async () => {
  const { status, read, at, db } = await setup()
  const person = {
    id: crypto.randomUUID(),
    expected_revision: 0,
    name: "Alex Example",
    kana: null,
    status: "active",
    reason: "Register",
  }
  expect(await status("external/people", person)).toBe(200)
  const direct = inquiryOf(at, {
    requester: { type: "person", person_id: person.id, contact_id: null },
  })
  const unknown = inquiryOf(at)
  const unrelated = inquiryOf(at)
  for (const inquiry of [direct, unknown, unrelated]) {
    expect(await status(root, inquiry)).toBe(200)
  }
  expect(await status(`${root}/${direct.id}/entries`, entryOf(direct.id))).toBe(200)
  expect(
    await status(`${root}/${unknown.id}/links`, {
      id: crypto.randomUUID(),
      expected_revision: 0,
      inquiry_id: unknown.id,
      target: { type: "person", person_id: person.id },
      basis: "human_confirmed",
      evidence: "call",
      status: "confirmed",
      reason: "Confirmed on a call",
    }),
  ).toBe(200)
  const exported = await read<{
    inquiries: Array<{ id: string; revisions: Json[]; entries: Json[]; links: Json[] }>
    withheld_escalated: number
  }>(`${root}/disclosure?person_id=${person.id}`)
  expect(exported.inquiries.map((row) => row.id).sort()).toEqual([direct.id, unknown.id].sort())
  expect(exported.inquiries.find((row) => row.id === direct.id)?.entries).toHaveLength(1)
  expect(exported.inquiries.find((row) => row.id === unknown.id)?.links).toHaveLength(1)
  expect(exported.withheld_escalated).toBe(0)
  const audit = await db
    .prepare(
      "SELECT metadata_json FROM system_audit_events WHERE action='inquiry_disclosure.records.read'",
    )
    .first<{ metadata_json: string }>()
  expect(audit?.metadata_json).toContain(direct.id)
  expect(audit?.metadata_json).not.toContain("Alex")
})

test("カスタマーハラスメントの申し出と引き上げを記録し、引き上げた問い合わせは指定のロールの権限を持つ人だけが見られる", async () => {
  const unset = await setup()
  const flagged = inquiryOf(unset.at)
  expect(await unset.status(root, flagged)).toBe(200)
  const caseOf = (
    inquiryId: string,
    employeeId: string,
    extra: Json = {},
  ): Json & { id: string } => ({
    id: crypto.randomUUID(),
    expected_revision: 0,
    inquiry_id: inquiryId,
    raised_on: "2000-01-01",
    raised_by_employee_id: employeeId,
    action: "flagged",
    escalated_to: null,
    reason: "Repeated abusive calls",
    ...extra,
  })
  const unsetCase = caseOf(flagged.id, unset.person.employeeId)
  expect(await unset.status(`${root}/${flagged.id}/harassment`, unsetCase)).toBe(200)
  expect(
    await unset.failure(
      `${root}/${flagged.id}/harassment`,
      next(unsetCase, 1, { action: "escalated", escalated_to: "custom:harassment-desk" }),
    ),
  ).toMatchObject({ status: 409, message: "inquiry_escalation_role_unset" })

  const { status, failure, read, at, db, grant, person } = await setup(everything, {
    INQUIRY_HARASSMENT_ROLE: "custom:harassment-desk",
  })
  const inquiry = inquiryOf(at)
  const quiet = inquiryOf(at)
  expect(await status(root, inquiry)).toBe(200)
  expect(await status(root, quiet)).toBe(200)
  const path = `${root}/${inquiry.id}/harassment`
  expect(await failure(path, caseOf(inquiry.id, crypto.randomUUID()))).toMatchObject({
    status: 404,
    message: "employee_not_found",
  })
  const record = caseOf(inquiry.id, person.employeeId)
  expect(await failure(path, { ...record, raised_on: "2999-01-01" })).toMatchObject({
    status: 409,
    message: "inquiry_harassment_raised_in_future",
  })
  expect(await status(path, record)).toBe(200)
  expect(await failure(path, caseOf(inquiry.id, person.employeeId))).toMatchObject({
    status: 409,
    message: "inquiry_harassment_exists",
  })
  const escalation = next(record, 1, {
    action: "escalated",
    escalated_to: "custom:harassment-desk",
  })
  expect(await failure(path, { ...escalation, escalated_to: "custom:other" })).toMatchObject({
    status: 409,
    message: "inquiry_escalation_role_mismatch",
  })
  // 指定のロールが無いか、引き上げた事案を読む権限を持たなければ引き上げない。
  expect(await failure(path, escalation)).toMatchObject({
    status: 409,
    message: "inquiry_escalation_role_invalid",
  })
  const desk = crypto.randomUUID()
  await db.batch([
    db
      .prepare(
        "INSERT INTO system_iam_roles(id,key,kind,name,created_at,updated_at) VALUES(?,'custom:harassment-desk','custom','Desk',0,0)",
      )
      .bind(desk),
    db
      .prepare("INSERT INTO system_iam_role_permissions(role_id,permission_key) VALUES(?,?)")
      .bind(desk, "inquiry:escalated:read"),
  ])
  expect(await status(path, escalation)).toBe(200)
  const controls = await db
    .prepare(
      "SELECT phase, level FROM system_operation_controls WHERE operation='POST /support/inquiries/:inquiry/harassment' ORDER BY recorded_at",
    )
    .all<{ phase: string; level: string }>()
  expect(controls.results).toContainEqual({ phase: "completed", level: "high" })

  // 引き上げた事案を読めない人には、一覧、経過、開示で無いものとして扱う。
  const listed = await read<{ data: Array<{ id: string }> }>(root)
  expect(listed.data.map((row) => row.id)).toEqual([quiet.id])
  expect(await status(`${root}/${inquiry.id}/entries`)).toBe(404)
  expect(await failure(`${root}/${inquiry.id}/entries`, entryOf(inquiry.id))).toMatchObject({
    status: 404,
    message: "inquiry_not_found",
  })
  expect(await failure(root, next(inquiry, 1, { status: "in_progress" }))).toMatchObject({
    status: 404,
    message: "inquiry_not_found",
  })
  await grant("inquiry:escalated:read").run()
  expect(await failure(path, next(escalation, 2, {}))).toMatchObject({
    status: 409,
    message: "inquiry_harassment_transition_invalid",
  })
  const visible = await read<{ data: Array<{ id: string }> }>(root)
  expect(visible.data.map((row) => row.id).sort()).toEqual([inquiry.id, quiet.id].sort())
  expect(await status(`${root}/${inquiry.id}/entries`)).toBe(200)
  const history = await read<{ data: Array<{ action: string }> }>(`${path}?history=true`)
  expect(history.data.map((row) => row.action)).toEqual(["escalated", "flagged"])
})

test("引き上げた問い合わせは開示でも件数だけを返す", async () => {
  const {
    status,
    read,
    at,
    db,
    person: actor,
  } = await setup(everything, {
    INQUIRY_HARASSMENT_ROLE: "custom:example",
  })
  await db
    .prepare(
      "INSERT INTO system_iam_role_permissions(role_id,permission_key) SELECT id,'inquiry:escalated:read' FROM system_iam_roles WHERE key='custom:example'",
    )
    .run()
  const person = {
    id: crypto.randomUUID(),
    expected_revision: 0,
    name: "Alex Example",
    kana: null,
    status: "active",
    reason: "Register",
  }
  expect(await status("external/people", person)).toBe(200)
  const inquiry = inquiryOf(at, {
    requester: { type: "person", person_id: person.id, contact_id: null },
  })
  expect(await status(root, inquiry)).toBe(200)
  const record = {
    id: crypto.randomUUID(),
    expected_revision: 0,
    inquiry_id: inquiry.id,
    raised_on: "2000-01-01",
    raised_by_employee_id: actor.employeeId,
    action: "flagged",
    escalated_to: null,
    reason: "Threats",
  }
  expect(await status(`${root}/${inquiry.id}/harassment`, record)).toBe(200)
  expect(
    await status(
      `${root}/${inquiry.id}/harassment`,
      next(record, 1, { action: "escalated", escalated_to: "custom:example" }),
    ),
  ).toBe(200)
  const withPermission = await read<{ inquiries: Json[]; withheld_escalated: number }>(
    `${root}/disclosure?person_id=${person.id}`,
  )
  expect(withPermission.inquiries).toHaveLength(1)
  await db
    .prepare(
      "DELETE FROM system_iam_role_permissions WHERE permission_key='inquiry:escalated:read'",
    )
    .run()
  const withheld = await read<{ inquiries: Json[]; withheld_escalated: number }>(
    `${root}/disclosure?person_id=${person.id}`,
  )
  expect(withheld).toMatchObject({ inquiries: [], withheld_escalated: 1 })
})

test("消去は保存期間を過ぎた終了した問い合わせか個人番号の紛れ込みに限り、記録を残して自由記述を消す", async () => {
  const none = await setup()
  const kept = inquiryOf(none.at)
  expect(await none.status(root, kept)).toBe(200)
  expect(await none.status(root, next(kept, 1, { status: "closed" }))).toBe(200)
  expect(
    await none.failure(`${root}/${kept.id}/erasure`, {
      inquiry_id: kept.id,
      basis: "retention_expired",
    }),
  ).toMatchObject({ status: 409, message: "inquiry_retention_unset" })

  const { status, failure, read, at, db, send, later } = await setup(everything, {
    INQUIRY_RETENTION_DAYS: "30",
  })
  const inquiry = inquiryOf(at)
  expect(await status(root, inquiry)).toBe(200)
  expect(await status(`${root}/${inquiry.id}/entries`, entryOf(inquiry.id))).toBe(200)
  const review = async (days: number) =>
    await (await send(root + "?retention_review=true", undefined, undefined, later(days))).json()
  expect(await review(0)).toMatchObject({ data: [] })
  const erasure = `${root}/${inquiry.id}/erasure`
  const expired = { inquiry_id: inquiry.id, basis: "retention_expired" }
  expect(await failure(erasure, expired, later(40))).toMatchObject({
    status: 409,
    message: "inquiry_not_closed",
  })
  expect(await status(root, next(inquiry, 1, { status: "closed" }))).toBe(200)
  expect(await failure(erasure, expired, later(10))).toMatchObject({
    status: 409,
    message: "inquiry_retention_not_elapsed",
  })
  // 終了した後に版を足すと、保存期間はその日から数える。
  const touched = next(inquiry, 2, { status: "closed", customer_type: "consumer" })
  expect((await send(root, touched, undefined, later(20))).status).toBe(200)
  expect(await failure(erasure, expired, later(40))).toMatchObject({
    status: 409,
    message: "inquiry_retention_not_elapsed",
  })
  const key = crypto.randomUUID()
  expect(await review(49)).toMatchObject({
    data: [{ id: inquiry.id, revision: 3, next: "retain" }],
  })
  const due = await review(50)
  expect(due).toMatchObject({
    data: [{ id: inquiry.id, revision: 3, next: "review_preservation" }],
  })
  expect(JSON.stringify(due)).not.toContain("requester")
  const first = await send(erasure, expired, key, later(60))
  expect(await review(60)).toMatchObject({ data: [] })
  expect(first.status).toBe(200)
  const tombstone = (await first.json()) as Json
  expect(tombstone).toMatchObject({
    inquiry_id: inquiry.id,
    basis: "retention_expired",
    revision: 3,
  })
  expect(await (await send(erasure, expired, key, later(61))).json()).toEqual(tombstone)
  expect(await failure(erasure, expired, later(61))).toMatchObject({
    status: 409,
    message: "inquiry_erased",
  })
  const { data } = await read<{ data: Array<Json & { requester: Json }> }>(
    `${root}?id=${inquiry.id}&history=true`,
  )
  for (const row of data) {
    expect(row).toMatchObject({ subject: null, body: null, reason: null, channel: "email" })
    expect(row.requester).toEqual({
      type: "unknown",
      name: null,
      organization_name: null,
      title: null,
      email: null,
      phone: null,
      address: null,
      corporate_number: null,
    })
  }
  const entries = await read<{ data: Json[] }>(`${root}/${inquiry.id}/entries`)
  expect(entries.data[0]).toMatchObject({ body: null, kind: "note" })
  expect(await failure(root, next(inquiry, 3, { status: "reopened" }))).toMatchObject({
    status: 409,
    message: "inquiry_erased",
  })
  expect(await failure(`${root}/${inquiry.id}/entries`, entryOf(inquiry.id))).toMatchObject({
    status: 409,
    message: "inquiry_erased",
  })
  const audit = await db
    .prepare(
      "SELECT target_id FROM system_audit_events WHERE action='inquiry_erasure.record.saved'",
    )
    .first<{ target_id: string }>()
  expect(audit?.target_id).toBe(inquiry.id)
  // 消去の記録が無い問い合わせは、自由記述を消す更新もできない。
  const open = inquiryOf(at)
  expect(await status(root, open)).toBe(200)
  await expect(
    db
      .prepare(
        "UPDATE inquiry_revisions SET snapshot_json = json_replace(snapshot_json, '$.body', NULL) WHERE record_id = ?",
      )
      .bind(open.id)
      .run(),
  ).rejects.toThrow(/catalog_revision_immutable/)
  const contaminated = await send(`${root}/${open.id}/erasure`, {
    inquiry_id: open.id,
    basis: "individual_number",
  })
  expect(contaminated.status).toBe(200)
})

test("同じ版への同時の保存は後の方を取り消す", async () => {
  const { send, at } = await setup()
  const inquiry = inquiryOf(at)
  expect((await send(root, inquiry)).status).toBe(200)
  const results = await Promise.all(
    ["in_progress", "waiting_on_customer"].map((state) =>
      send(root, next(inquiry, 1, { status: state })),
    ),
  )
  expect(results.map((response) => response.status).sort((a, b) => a - b)).toEqual([200, 409])
})

test("消去の再送と消去済みの答えは、引き上げた事案を今も読める人にだけ返す", async () => {
  const {
    status,
    failure,
    send,
    at,
    db,
    later,
    person: actor,
  } = await setup(everything, {
    INQUIRY_RETENTION_DAYS: "30",
    INQUIRY_HARASSMENT_ROLE: "custom:example",
  })
  await db
    .prepare(
      "INSERT INTO system_iam_role_permissions(role_id,permission_key) SELECT id,'inquiry:escalated:read' FROM system_iam_roles WHERE key='custom:example'",
    )
    .run()
  const inquiry = inquiryOf(at)
  expect(await status(root, inquiry)).toBe(200)
  const record = {
    id: crypto.randomUUID(),
    expected_revision: 0,
    inquiry_id: inquiry.id,
    raised_on: "2000-01-01",
    raised_by_employee_id: actor.employeeId,
    action: "flagged",
    escalated_to: null,
    reason: "Threats",
  }
  expect(await status(`${root}/${inquiry.id}/harassment`, record)).toBe(200)
  expect(
    await status(
      `${root}/${inquiry.id}/harassment`,
      next(record, 1, { action: "escalated", escalated_to: "custom:example" }),
    ),
  ).toBe(200)
  expect(await status(root, next(inquiry, 1, { status: "closed" }))).toBe(200)
  const erasure = `${root}/${inquiry.id}/erasure`
  const expired = { inquiry_id: inquiry.id, basis: "retention_expired" }
  const key = crypto.randomUUID()
  const first = await send(erasure, expired, key, later(40))
  expect(first.status).toBe(200)
  const tombstone = (await first.json()) as Json
  expect(await (await send(erasure, expired, key, later(41))).json()).toEqual(tombstone)
  expect(await failure(erasure, expired, later(41))).toMatchObject({
    status: 409,
    message: "inquiry_erased",
  })
  await db
    .prepare(
      "DELETE FROM system_iam_role_permissions WHERE permission_key='inquiry:escalated:read'",
    )
    .run()
  const resent = await send(erasure, expired, key, later(42))
  expect(resent.status).toBe(404)
  expect(await resent.text()).not.toContain(String(tombstone.erased_at))
  expect(await failure(erasure, expired, later(42))).toMatchObject({ status: 404 })
})

test("移行した従業員の問い合わせを元の識別子で読み、個人と従業員を区別する", async () => {
  const api = await setup()
  const { employeeId } = await addMigratedEmployee(api)
  const record = inquiryOf(api.at, { requester: { type: "employee", employee_id: employeeId } })
  expect(await api.status(root, record)).toBe(200)
  const query = encodeURIComponent(employeeId)
  expect(await api.read(root + "?retention_review=false&employee_id=" + query)).toMatchObject({
    data: [{ id: record.id }],
  })
  expect(await api.status(root + "?person_id=" + query)).toBe(400)
})
