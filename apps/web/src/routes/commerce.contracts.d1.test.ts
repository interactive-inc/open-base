import { createContext } from "@open-base/core/lib/database/create-context"
import { expect, test } from "vitest"
import { employedApiFixture } from "@tests/employed-api"
import { insertPendingAttachment } from "@tests/system/insert-pending-attachment.test-support"
import { insertPendingAttachments } from "@tests/system/insert-pending-attachments.test-support"
import { AttachmentRepository } from "@open-base/core/system/attachment/infrastructure/repositories/attachment.repository"

async function setup() {
  const api = await employedApiFixture("/", "counterparty,organization,contract", [
    "counterparty:write",
    "organization:read",
    "contract:read",
    "contract:write",
  ])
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
  const saved = await db
    .prepare(
      "SELECT count(*) AS n FROM system_audit_events WHERE action='contract.record.saved' AND target_id=?",
    )
    .bind(contract.id)
    .first<number>("n")
  expect(saved).toBe(2)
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
  expect((await call(path + "?id=" + contract.id + "&history=true&due_by=2027-01-01")).status).toBe(
    400,
  )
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
