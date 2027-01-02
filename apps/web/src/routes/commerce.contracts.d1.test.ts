import { createContext } from "@open-base/core/lib/database/create-context"
import { expect, test } from "vitest"
import { CalendarDateValue } from "@open-base/core/company/kernel/domain/values/calendar-date.value"
import { CompanyOrganizationIdValue } from "@open-base/core/company/kernel/domain/values/company-organization-id.value"
import { RevisionFixture } from "@open-base/core/company/revision/test/revision-fixture.test-support"
import { deleteRecord } from "@tests/delete-record"
import { prepareReview } from "@tests/prepare-review"
import { employedApiFixture } from "@tests/employed-api"
import { insertPendingAttachment } from "@tests/system/insert-pending-attachment.test-support"
import { insertPendingAttachments } from "@tests/system/insert-pending-attachments.test-support"
import { AttachmentRepository } from "@open-base/core/attachment/attachment/infrastructure/repositories/attachment.repository"

async function setup(personIndex = 1) {
  const api = await employedApiFixture(
    "/",
    "counterparty,organization,contract",
    ["counterparty:write", "organization:read", "contract:read", "contract:write"],
    personIndex,
  )
  const attachments = new AttachmentRepository(createContext(api.db))
  const upload = async (name: string, owner = api.person.accountId) => {
    const id = crypto.randomUUID()
    await insertPendingAttachment(api.db, {
      id,
      ownerAccountId: owner,
      fileName: `${name}.pdf`,
      plaintextSha256: "a".repeat(64),
      at: api.fixture.at,
    })
    return {
      attachment_id: id,
      sha256: "a".repeat(64),
      file_name: `${name}.pdf`,
      content_type: "application/pdf",
      byte_size: 100,
    }
  }
  return { ...api, attachments, upload }
}

const party = {
  id: crypto.randomUUID(),
  name: "Example Customer",
  status: "active",
  relationships: [{ role: "customer", starts_on: null, ends_on: null }],
  expected_revision: 0,
  reason: "Register",
}
const contract = {
  id: crypto.randomUUID(),
  expected_revision: 0,
  name: "Maintenance",
  reference: "C-001",
  counterparty_id: party.id,
  counterparty_revision: 1,
  counterparty_name: party.name,
  counterparty_role: "customer",
  owner_employee_id: null as string | null,
  kind: "quasi_mandate",
  consumer: false,
  formation: "electronic",
  concluded_on: "2026-03-20",
  starts_on: "2026-04-01",
  ends_on: "2027-03-31",
  renewal: { type: "automatic", term_months: 12, notice_days: 30 },
  termination_notice_days: 60,
  pricing: { method: "recurring", currency: "JPY", amount_minor: 50000, interval: "monthly" },
  pricing_note: null,
  obligations: [{ party: "self", description: "Monthly report", due_on: null }],
  terms: "Monthly maintenance",
  documents: [] as unknown[],
  status: "active",
  termination: null as unknown,
  change: { type: "concluded" } as Record<string, string>,
  reason: "Signed",
}
const draft = {
  ...contract,
  concluded_on: null,
  status: "draft",
  change: { type: "drafted" },
  reason: "Under review",
}
const path = "commerce/contracts"

test("契約は機能、契約台帳と取引先の権限、取引先の役割と版を確かめてから締結する", async () => {
  const { subjectOf, call, grant } = await setup()
  expect((await call(path, undefined, undefined, "counterparty")).status).toBe(404)
  expect((await call(path, undefined, undefined, "contract")).status).toBe(404)
  expect((await call("external/counterparties", await subjectOf(party))).status).toBe(200)
  expect((await call(path, contract)).status).toBe(403)
  await grant("counterparty:read").run()
  for (const invalid of [
    { counterparty_role: "supplier" },
    { counterparty_revision: 2 },
    { counterparty_name: "Other" },
    { counterparty_id: crypto.randomUUID() },
    { change: { type: "renewed", decided_on: "2026-03-01" } },
  ]) {
    expect((await call(path, { ...contract, ...invalid })).status).toBe(409)
  }
  for (const invalid of [
    { ends_on: "2026-03-01" },
    { status: "voided" },
    { pricing: { method: "fixed", currency: "yen", amount_minor: 1 } },
  ]) {
    expect((await call(path, { ...contract, ...invalid })).status).toBe(400)
  }
  const key = crypto.randomUUID()
  for (let i = 0; i < 2; i++) {
    expect(await (await call(path, contract, key)).json()).toEqual({ id: contract.id, revision: 1 })
  }
  expect((await call(path, { ...contract, name: "Other" }, key)).status).toBe(409)
  expect((await call(path, contract)).status).toBe(409)
})

test("取引先の役割は、会社の時間帯で終わりの日が過ぎるまで使える", async () => {
  const { subjectOf, call, grant } = await setup()
  await grant("counterparty:read").run()
  const ending = {
    ...party,
    relationships: [{ role: "customer", starts_on: null, ends_on: "2099-03-31" }],
  }
  expect((await call("external/counterparties", await subjectOf(ending))).status).toBe(200)
  const concludeAt = (now: string) => {
    const dated = { ...contract, id: crypto.randomUUID() }
    return call(path, dated, undefined, undefined, undefined, undefined, now)
  }
  expect((await concludeAt("2099-03-31T14:59:59.999Z")).status).toBe(200)
  const ended = await concludeAt("2099-03-31T15:00:00.000Z")
  expect(ended.status).toBe(409)
  expect(await ended.text()).toContain("contract_counterparty_inactive")
})

test("原本は本人が預けた未使用の添付だけを内容を固定して紐付ける", async () => {
  const { subjectOf, call, grant, upload, attachments, db, fixture } = await setup()
  await grant("counterparty:read").run()
  expect((await call("external/counterparties", await subjectOf(party))).status).toBe(200)
  const original = await upload("original")
  const foreign = await upload("foreign", fixture.people[0]!.accountId)
  expect((await call(path, { ...contract, documents: [foreign] })).status).toBe(409)
  expect(
    (await call(path, { ...contract, documents: [{ ...original, sha256: "b".repeat(64) }] }))
      .status,
  ).toBe(409)
  expect((await call(path, { ...contract, documents: [original] })).status).toBe(200)
  expect(await attachments.findById(original.attachment_id)).toMatchObject({ status: "linked" })
  const other = { ...contract, id: crypto.randomUUID(), documents: [original] }
  expect((await call(path, other)).status).toBe(409)
  const annex = await upload("annex")
  const amended = {
    ...contract,
    expected_revision: 1,
    pricing: { ...contract.pricing, amount_minor: 60000 },
    documents: [original, annex],
    change: { type: "amended", agreed_on: "2026-08-01", effective_on: "2026-09-01" },
    reason: "Price revision",
  }
  expect((await call(path, { ...amended, documents: [annex] })).status).toBe(409)
  expect((await call(path, amended)).status).toBe(200)
  expect(await attachments.findById(annex.attachment_id)).toMatchObject({ status: "linked" })
  const late = await upload("countersigned")
  const attached = {
    ...amended,
    expected_revision: 2,
    documents: [original, annex, late],
    change: { type: "corrected" },
    reason: "Countersigned copy received",
  }
  expect((await call(path, attached)).status).toBe(200)
  expect(await attachments.findById(late.attachment_id)).toMatchObject({ status: "linked" })
  const saved = await db
    .prepare(
      "SELECT count(*) AS n FROM system_audit_events WHERE action='contract.record.saved' AND target_id=?",
    )
    .bind(contract.id)
    .first<number>("n")
  expect(saved).toBe(3)
})

test("原本を1回に30件ずつ結べ、再送しても一度だけ結ぶ", async () => {
  const { subjectOf, call, grant, person, db, fixture } = await setup()
  await grant("counterparty:read").run()
  expect((await call("external/counterparties", await subjectOf(party))).status).toBe(200)
  const owned = { count: 30, ownerAccountId: person.accountId, at: fixture.at }
  const originals = await insertPendingAttachments(db, owned)
  const annexes = await insertPendingAttachments(db, owned)
  expect((await call(path, { ...contract, documents: originals })).status).toBe(200)
  const amended = {
    ...contract,
    expected_revision: 1,
    pricing: { ...contract.pricing, amount_minor: 60000 },
    documents: [...originals, ...annexes],
    change: { type: "amended", agreed_on: "2026-08-01", effective_on: "2026-09-01" },
    reason: "Annexes",
  }
  const key = crypto.randomUUID()
  for (let i = 0; i < 2; i++) {
    expect(await (await call(path, amended, key)).json()).toEqual({ id: contract.id, revision: 2 })
  }
  expect(
    await db
      .prepare("SELECT count(*) AS linked FROM system_attachments WHERE status = 'linked'")
      .first("linked"),
  ).toBe(60)
})

test("変更、更新、解約を版として足し、期限の近い契約と履歴を返す", async () => {
  const { subjectOf, call, grant } = await setup()
  await grant("counterparty:read").run()
  expect((await call("external/counterparties", await subjectOf(party))).status).toBe(200)
  const fixed = {
    ...contract,
    id: crypto.randomUUID(),
    renewal: { type: "none" },
    ends_on: "2026-12-31",
  }
  const open = { ...contract, id: crypto.randomUUID(), renewal: { type: "none" }, ends_on: null }
  for (const record of [contract, fixed, open]) {
    expect((await call(path, record)).status).toBe(200)
  }
  const due = async (date: string) => {
    const body: { data: { id: string; deadline_on: string }[] } = await (
      await call(path + "?due_by=" + date)
    ).json()
    return body.data.map((item) => item.id).sort()
  }
  expect(await due("2026-12-31")).toEqual([fixed.id])
  expect(await due("2027-03-01")).toEqual([contract.id, fixed.id].sort())
  const renewed = {
    ...contract,
    expected_revision: 1,
    starts_on: "2027-04-01",
    ends_on: "2028-03-31",
    change: { type: "renewed", decided_on: "2027-03-02" },
    reason: "Not objected",
  }
  expect((await call(path, { ...renewed, starts_on: "2027-03-31" })).status).toBe(409)
  expect((await call(path, renewed)).status).toBe(200)
  expect((await call(path, renewed)).status).toBe(409)
  expect(await due("2027-03-01")).toEqual([fixed.id])
  expect(
    (
      await call(
        "external/counterparties",
        await subjectOf({
          ...party,
          status: "inactive",
          expected_revision: 1,
          reason: "Closed",
        }),
      )
    ).status,
  ).toBe(200)
  const amended = {
    ...renewed,
    expected_revision: 2,
    counterparty_revision: 2,
    terms: "Changed",
    change: { type: "amended", agreed_on: "2027-05-01", effective_on: "2027-05-01" },
    reason: "Change",
  }
  expect((await call(path, amended)).status).toBe(409)
  const terminated = {
    ...renewed,
    expected_revision: 2,
    status: "terminated",
    termination: {
      notified_on: "2027-06-01",
      terminated_on: "2027-08-31",
      initiated_by: "counterparty",
    },
    change: { type: "terminated" },
    reason: "Notice received",
  }
  expect((await call(path, terminated)).status).toBe(200)
  expect(await due("2099-12-31")).toEqual([fixed.id])
  expect(await (await call(path + "?id=" + contract.id + "&history=true")).json()).toMatchObject({
    data: [
      { revision: 3, status: "terminated", deadline_on: null },
      { revision: 2, change: { type: "renewed" }, deadline_on: "2028-03-01" },
      { revision: 1, change: { type: "concluded" }, deadline_on: "2027-03-01" },
    ],
  })
  expect(
    await (await call(path + "?id=" + contract.id + "&history=true&due_by=2027-12-31")).json(),
  ).toMatchObject({ data: [{ revision: 1 }] })
  const voided = {
    ...terminated,
    expected_revision: 3,
    status: "voided",
    change: { type: "voided" },
  }
  expect((await call(path, { ...voided, reason: "Mistake" })).status).toBe(200)
  expect(
    (await call(path, { ...voided, expected_revision: 4, change: { type: "corrected" } })).status,
  ).toBe(400)
  expect(
    (
      await call(path, {
        ...terminated,
        expected_revision: 4,
        reference: "C-009",
        change: { type: "corrected" },
      })
    ).status,
  ).toBe(409)
})

test("義務の件数と条件の長さでは断らず、要求の本文が大きすぎるときだけ断る", async () => {
  const { subjectOf, call, grant } = await setup()
  await grant("counterparty:read").run()
  expect((await call("external/counterparties", await subjectOf(party))).status).toBe(200)
  const long = {
    ...contract,
    renewal: { type: "automatic", term_months: 240, notice_days: 30 },
    obligations: Array.from({ length: 120 }, (_, index) => ({
      party: "self",
      description: `Report ${index + 1}`,
      due_on: null,
    })),
    terms: "Article. ".repeat(5000).trim(),
  }
  expect((await call(path, long)).status).toBe(200)
  const saved: { data: { obligations: unknown[]; terms: string }[] } = await (
    await call(path + "?id=" + contract.id)
  ).json()
  expect(saved.data[0]!.obligations).toEqual(long.obligations)
  expect(saved.data[0]!.terms).toBe(long.terms)
  const oversized = { ...contract, id: crypto.randomUUID(), terms: "x".repeat(1_000_000) }
  expect((await call(path, oversized)).status).toBe(413)
})

test("締結前の版は原本だけでも足せ、直してから締結するか取り消し、締結は同時に送っても一度だけにする", async () => {
  const { subjectOf, call, grant, upload, db } = await setup()
  await grant("counterparty:read").run()
  expect((await call("external/counterparties", await subjectOf(party))).status).toBe(200)
  const idsOf = async (query: string) =>
    ((await (await call(`${path}?${query}`)).json()) as { data: { id: string }[] }).data.map(
      (item) => item.id,
    )
  const original = await upload("draft")
  const first = { ...draft, terms: null, documents: [original] }
  for (const invalid of [
    { documents: [] },
    { concluded_on: "2026-03-20" },
    { status: "active" },
    { change: { type: "concluded" } },
  ]) {
    expect((await call(path, { ...first, ...invalid })).status).toBe(400)
  }
  expect((await call(path, { ...first, counterparty_role: "supplier" })).status).toBe(409)
  const key = crypto.randomUUID()
  for (let i = 0; i < 2; i++) {
    expect(await (await call(path, first, key)).json()).toEqual({ id: contract.id, revision: 1 })
  }
  expect((await call(path, { ...first, name: "Other" }, key)).status).toBe(409)
  // 締結前の契約だけが指す取引先も消せない。
  expect(await deleteRecord(call, `external/counterparties/${party.id}`, 1)).toMatchObject({
    status: 409,
    error: "counterparty_referenced",
  })

  const revised = {
    ...first,
    expected_revision: 1,
    name: "Maintenance and support",
    starts_on: "2026-05-01",
    documents: [original, await upload("review")],
  }
  expect((await call(path, { ...revised, documents: [] })).status).toBe(400)
  expect((await call(path, { ...revised, counterparty_id: crypto.randomUUID() })).status).toBe(409)
  expect((await call(path, revised)).status).toBe(200)
  const abandoned = { ...draft, id: crypto.randomUUID() }
  expect((await call(path, abandoned)).status).toBe(200)
  expect(await idsOf("status=draft")).toEqual([contract.id, abandoned.id].sort())
  expect(await idsOf("due_by=2099-12-31")).toEqual([])

  const signed = { ...contract, expected_revision: 2, documents: revised.documents }
  for (const missing of [{ concluded_on: null }, { terms: null, documents: [] }]) {
    expect((await call(path, { ...signed, ...missing })).status).toBe(400)
  }
  const attempts = await Promise.all([
    // 条件が原本に書いてあれば、条件の文を書かずに締結できる。
    call(path, { ...signed, terms: null }),
    call(path, { ...signed, terms: null, concluded_on: "2026-03-21" }),
  ])
  expect(attempts.map((response) => response.status).sort((a, b) => a - b)).toEqual([200, 409])
  expect((await call(path, { ...revised, expected_revision: 3 })).status).toBe(409)
  expect(await idsOf("status=active")).toEqual([contract.id])

  const voided = {
    ...abandoned,
    expected_revision: 1,
    status: "voided",
    change: { type: "voided" },
    reason: "Not agreed",
  }
  expect((await call(path, voided)).status).toBe(200)
  expect(await idsOf("status=draft")).toEqual([])
  expect(await idsOf("status=voided")).toEqual([abandoned.id])
  expect(await (await call(`${path}?id=${contract.id}&history=true`)).json()).toMatchObject({
    data: [
      { revision: 3, status: "active", terms: null, deadline_on: "2027-03-01" },
      { revision: 2, status: "draft", concluded_on: null, terms: null, deadline_on: null },
      { revision: 1, change: { type: "drafted" } },
    ],
  })
  expect(
    await db
      .prepare(
        "SELECT count(*) AS n FROM system_audit_events WHERE action='contract.record.saved' AND target_id=?",
      )
      .bind(contract.id)
      .first("n"),
  ).toBe(3)
})

test("判断の日の範囲で絞ると、期限を過ぎた契約に埋もれず、近い契約だけを返す", async () => {
  const { subjectOf, call, grant } = await setup()
  await grant("counterparty:read").run()
  expect((await call("external/counterparties", await subjectOf(party))).status).toBe(200)
  const ending = (ends_on: string) => ({
    ...contract,
    id: crypto.randomUUID(),
    starts_on: "2025-01-01",
    ends_on,
    renewal: { type: "none" },
  })
  const [overdue, near, far] = [ending("2026-03-31"), ending("2026-12-31"), ending("2027-12-31")]
  for (const record of [overdue, near, far]) {
    expect((await call(path, record)).status).toBe(200)
  }
  const due = async (query: string) =>
    ((await (await call(`${path}?${query}`)).json()) as { data: { id: string }[] }).data.map(
      (item) => item.id,
    )
  expect(await due("due_from=2026-12-01&due_by=2027-01-31")).toEqual([near.id])
  expect(await due("due_from=2026-12-31&due_by=2026-12-31")).toEqual([near.id])
  expect(await due("due_from=2026-12-01")).toEqual([near.id, far.id].sort())
  expect(await due("due_by=2027-01-31")).toEqual([overdue.id, near.id].sort())
  expect((await call(`${path}?due_from=2027-01-31&due_by=2026-12-01`)).status).toBe(400)
})

test("担当の従業員で契約を絞り、担当を変えるときだけ在籍を確かめる", async () => {
  const { subjectOf, call, grant, db, fixture, person, upload } = await setup()
  await grant("counterparty:read").run()
  expect((await call("external/counterparties", await subjectOf(party))).status).toBe(200)
  const save = async (body: unknown, now?: string) => {
    const response = await call(path, body, undefined, undefined, undefined, person, now)
    return { status: response.status, ...((await response.json()) as Record<string, unknown>) }
  }
  const ownedBy = async (employeeId: string) =>
    (
      (await (await call(`${path}?owner_employee_id=${employeeId}`)).json()) as {
        data: { id: string }[]
      }
    ).data.map((item) => item.id)
  const owner = fixture.people[0]!.employeeId
  const original = await upload("original")
  const owned = { ...contract, owner_employee_id: owner, documents: [original] }
  expect(await save({ ...owned, owner_employee_id: "employee:1" })).toMatchObject({
    status: 409,
    error: "contract_owner_unavailable",
  })
  expect((await call(path, { ...contract, owner_employee_id: undefined })).status).toBe(400)
  expect(await save(owned)).toMatchObject({ status: 200, revision: 1 })
  const other = { ...contract, id: crypto.randomUUID(), owner_employee_id: person.employeeId }
  expect(await save(other)).toMatchObject({ status: 200 })
  expect(await ownedBy(owner)).toEqual([contract.id])
  expect(await ownedBy(person.employeeId)).toEqual([other.id])

  // 担当の雇用が終わった後も、担当を替えない更新は記録できる。新しく担当にはできない。
  const found = await new RevisionFixture({ database: db }).findMany({
    organizationId: CompanyOrganizationIdValue.DEFAULT,
    types: ["employment"],
    employmentEmployeeIds: [owner],
  })
  const employment = found.ok ? found.resources[0]! : expect.fail()
  const dayAfter = (days: number) => new Date(fixture.at.getTime() + days * 86400000).toISOString()
  await fixture.write([
    {
      organizationId: employment.organizationId,
      type: employment.type,
      id: employment.id,
      state: employment.state,
      effectiveFrom: employment.effectiveFrom,
      attributes: employment.attributes,
      revision: employment.revision + 1,
      effectiveTo: CalendarDateValue.restore(dayAfter(10).slice(0, 10)),
    },
  ])
  const renewed = {
    ...owned,
    expected_revision: 1,
    starts_on: "2027-04-01",
    ends_on: "2028-03-31",
    change: { type: "renewed", decided_on: "2027-03-02" },
    reason: "Not objected",
  }
  const renewalKey = crypto.randomUUID()
  for (let i = 0; i < 2; i++) {
    const response = await call(
      path,
      renewed,
      renewalKey,
      undefined,
      undefined,
      person,
      dayAfter(20),
    )
    expect(response.status).toBe(200)
    expect(await response.json()).toMatchObject({ revision: 2 })
  }
  const corrected = { ...other, expected_revision: 1, change: { type: "corrected" } }
  expect(await save({ ...corrected, owner_employee_id: owner }, dayAfter(20))).toMatchObject({
    status: 409,
    error: "contract_owner_unavailable",
  })

  // 担当だけを替えられ、同じ版を同時に直した二つは、片方だけが残る。
  const next = { ...renewed, expected_revision: 2, change: { type: "corrected" } }
  const attempts = await Promise.all([
    save({ ...next, owner_employee_id: person.employeeId }),
    save({ ...next, owner_employee_id: null }),
  ])
  expect(attempts.map((response) => response.status).sort((a, b) => a - b)).toEqual([200, 409])
  expect(await ownedBy(owner)).toEqual([])
  const history = await call(`${path}?id=${contract.id}&history=true`)
  expect(await history.json()).toMatchObject({
    data: [
      { revision: 3, documents: [original] },
      { revision: 2, documents: [original] },
      { revision: 1, documents: [original], owner_employee_id: owner },
    ],
  })
})

test("相手の担当は書いた版でだけ権限と記録を確かめ、担当になった人物は、外した後も消せない", async () => {
  const everything = "counterparty,organization,contract,person"
  const { subjectOf, call, grant } = await employedApiFixture("/", everything, [
    "counterparty:read",
    "counterparty:write",
    "organization:read",
    "contract:read",
    "contract:write",
    "person:write",
  ])
  const answer = async (target: string, body: unknown, enabled?: string) => {
    const response = await call(target, body, undefined, enabled)
    return { status: response.status, ...((await response.json()) as Record<string, unknown>) }
  }
  expect(await answer("external/counterparties", await subjectOf(party))).toMatchObject({
    status: 200,
  })
  const person = {
    id: crypto.randomUUID(),
    expected_revision: 0,
    name: "Alex Example",
    kana: null,
    status: "active",
  }
  const pointed = { ...contract, counterparty_person_id: person.id }
  const forbidden = { status: 403, error: "person_reference_forbidden" }
  const withoutPeople = "counterparty,organization,contract"
  expect(await answer(path, pointed)).toMatchObject(forbidden)
  await grant("person:read").run()
  expect(await answer(path, pointed, withoutPeople)).toMatchObject(forbidden)
  expect(await answer(path, pointed)).toMatchObject({
    status: 409,
    error: "contract_counterparty_person_unavailable",
  })
  expect(await answer("external/people", person)).toMatchObject({ status: 200 })
  expect(await answer(path, pointed)).toMatchObject({ status: 200, revision: 1 })

  // 省いた版は、人物を読めない人でも足せて、同じ担当を引き継ぐ。
  const corrected = { ...contract, name: "Renamed", change: { type: "corrected" } }
  expect(await answer(path, { ...corrected, expected_revision: 1 }, withoutPeople)).toMatchObject({
    status: 200,
    revision: 2,
  })
  const cleared = { ...corrected, expected_revision: 2, counterparty_person_id: null }
  expect(await answer(path, cleared)).toMatchObject({ status: 200, revision: 3 })
  expect(await (await call(`${path}?id=${contract.id}&history=true`)).json()).toMatchObject({
    data: [
      { counterparty_person_id: null },
      { counterparty_person_id: person.id },
      { counterparty_person_id: person.id },
    ],
  })
  expect(await deleteRecord(call, `external/people/${person.id}`, 1)).toMatchObject({
    status: 409,
    error: "person_referenced",
  })
})

test("契約の承認を設定すると締結する条件と手続きの版を照合し、承認番号を保存する", async () => {
  const { subjectOf, call, grant, fixture } = await setup(0)
  await grant("counterparty:read").run()
  expect((await call("external/counterparties", await subjectOf(party))).status).toBe(200)
  const { submit, approve } = await prepareReview(fixture, call, "contract_review")
  const procedure = "contract_review@1"
  const save = (body: unknown, key = crypto.randomUUID(), setting = procedure) =>
    call(path, body, key, undefined, setting)
  expect((await save(contract)).status).toBe(409)
  expect((await save(contract, undefined, "")).status).toBe(503)
  const prepared = await save({ ...contract, prepare_approval: true })
  expect(prepared.status).toBe(200)
  const preview: { approval_payload: Record<string, unknown> } = await prepared.json()
  expect(await (await call(path)).json()).toMatchObject({ data: [] })
  const application = await submit(preview.approval_payload)
  const body = { ...contract, application_number: application.id }
  await approve(application, 1)
  expect((await save(body)).status).toBe(409)
  await approve(application, 2)
  expect(
    (await save({ ...body, pricing: { ...contract.pricing, amount_minor: 50001 } })).status,
  ).toBe(409)
  expect((await save(body, undefined, "contract_review@2")).status).toBe(409)
  const key = crypto.randomUUID()
  expect((await save(body, key)).status).toBe(200)
  expect((await save(body, key)).status).toBe(200)
  expect((await save(contract, key)).status).toBe(409)
  const query =
    "?concluded_from=2026-03-20&concluded_to=2026-03-20&currency=JPY&min_amount_minor=50000&max_amount_minor=50000"
  expect(await (await call(path + query)).json()).toMatchObject({
    data: [{ approval: { procedure, application_number: application.id } }],
  })
  for (const mismatch of [
    "?concluded_to=2026-03-19",
    "?currency=JPY&min_amount_minor=50001",
    "?currency=USD&max_amount_minor=50000",
  ]) {
    expect(await (await call(path + mismatch)).json()).toMatchObject({ data: [] })
  }
  expect((await call(path + "?min_amount_minor=1")).status).toBe(400)
})
