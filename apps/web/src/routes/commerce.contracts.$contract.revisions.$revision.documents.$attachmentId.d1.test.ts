import { deleteRecord } from "@tests/delete-record"
import { expect, test } from "vitest"
import { createAttachmentStorage } from "@tests/attachment-storage"
import { employedApiFixture } from "@tests/employed-api"
import { grantPermissions } from "@tests/grant-permissions"
import { execSql } from "@tests/system/exec-sql.test-support"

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
  owner_employee_id: null,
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
  obligations: [],
  terms: "Monthly maintenance",
  status: "active",
  termination: null,
  change: { type: "concluded" },
  reason: "Signed",
}
const path = "commerce/contracts"
const signed = "%PDF-1.7 signed contract"

/** 一版は結んだ原本、二版は覚書を足した契約を用意する。読む人は、預けた人とは別の従業員にする。 */
async function setup() {
  const storage = createAttachmentStorage()
  const api = await employedApiFixture(
    "/",
    "counterparty,organization,contract,file",
    ["counterparty:read", "counterparty:write", "organization:read", "contract:write"],
    1,
    storage.env,
  )
  const { db, call, fixture, person, subjectOf } = api
  const reader = fixture.people[2]!
  await grantPermissions(db, person.accountId, ["contract:read"])
  await grantPermissions(db, reader.accountId, ["contract:read"])
  const upload = (name: string, content: string) =>
    storage.store(db, { ownerAccountId: person.accountId, name, content, at: fixture.at })
  const original = await upload("signed.pdf", signed)
  const annex = await upload("annex.pdf", "%PDF-1.7 annex")
  expect((await call("external/counterparties", await subjectOf(party))).status).toBe(200)
  const saved = await call(path, { ...contract, documents: [original] })
  expect(saved.status, await saved.clone().text()).toBe(200)
  const amended = await call(path, {
    ...contract,
    expected_revision: 1,
    pricing: { ...contract.pricing, amount_minor: 60000 },
    documents: [original, annex],
    change: { type: "amended", agreed_on: "2026-08-01", effective_on: "2026-09-01" },
    reason: "Price revision",
  })
  expect(amended.status, await amended.clone().text()).toBe(200)
  const open = (
    revision: number,
    attachmentId: string,
    options: { as?: typeof person; headers?: Record<string, string>; contract?: string } = {},
  ) =>
    call(
      `${path}/${options.contract ?? contract.id}/revisions/${revision}/documents/${attachmentId}`,
      undefined,
      undefined,
      undefined,
      undefined,
      options.as ?? reader,
      undefined,
      options.headers,
    )
  const reads = async () => {
    const rows = await db
      .prepare(
        "SELECT actor_account_id,target_type,target_id,metadata_json FROM system_audit_events WHERE action='contract.document.read' ORDER BY rowid",
      )
      .all<Record<string, string>>()
    return rows.results.map(({ metadata_json, ...row }) => ({
      ...row,
      metadata: JSON.parse(metadata_json!) as unknown,
    }))
  }
  return { ...api, storage, reader, upload, original, annex, open, reads }
}

test("契約を読める人は、版が指す原本を保存だけできる見出しで取り出せ、取り出しが監査に残る", async () => {
  const { open, original, reader, reads } = await setup()
  const response = await open(2, original.attachment_id)
  expect(response.status).toBe(200)
  expect(Object.fromEntries(response.headers)).toMatchObject({
    "content-type": "application/octet-stream",
    "content-disposition": "attachment; filename*=UTF-8''signed.pdf",
    "content-security-policy": "sandbox",
    "x-content-type-options": "nosniff",
    "cache-control": "private, no-store, no-transform",
    "x-attachment-content-type": "application/pdf",
  })
  expect(await response.text()).toBe(signed)
  const part = await open(1, original.attachment_id, { headers: { range: "bytes=9-14" } })
  expect(part.status).toBe(206)
  expect(part.headers.get("content-range")).toBe(`bytes 9-14/${signed.length}`)
  expect(await part.text()).toBe("signed")
  const outside = await open(1, original.attachment_id, {
    headers: { range: `bytes=${signed.length}-` },
  })
  expect(outside.status).toBe(416)
  const read = {
    actor_account_id: reader.accountId,
    target_type: "contract",
    target_id: contract.id,
    metadata: {
      attachmentId: original.attachment_id,
      sha256: original.sha256,
      byteSize: signed.length,
      revision: 2,
      request_id: expect.any(String),
    },
  }
  expect(await reads()).toEqual([
    read,
    {
      ...read,
      metadata: { ...read.metadata, revision: 1, range: `bytes 9-14/${signed.length}` },
    },
  ])
})

test("版が指さない原本、無い契約、無い版、結んでいない添付、内容の替わった添付、消した添付は、同じ404にする", async () => {
  const { open, original, annex, upload, reads, db, fixture, person } = await setup()
  const pending = await upload("pending.pdf", "%PDF-1.7 pending")
  expect((await open(2, annex.attachment_id)).status).toBe(200)
  const answers = [
    await open(1, annex.attachment_id),
    await open(3, original.attachment_id),
    await open(1, original.attachment_id, { contract: crypto.randomUUID() }),
    await open(1, crypto.randomUUID()),
    await open(1, pending.attachment_id, { as: person }),
  ]
  await db
    .prepare("UPDATE system_attachments SET plaintext_sha256=? WHERE id=?")
    .bind("0".repeat(64), annex.attachment_id)
    .run()
  answers.push(await open(2, annex.attachment_id))
  await db
    .prepare(
      "UPDATE system_attachments SET status='erased',wrapped_dek=NULL,wrapped_dek_iv=NULL,erased_at=? WHERE id=?",
    )
    .bind(fixture.at.getTime(), original.attachment_id)
    .run()
  answers.push(await open(1, original.attachment_id))
  for (const answer of answers) {
    expect(answer.status).toBe(404)
    expect(await answer.json()).toEqual({
      error: "attachment not found",
      code: "attachment_not_found",
    })
  }
  expect(await reads()).toHaveLength(1)
})

test("契約の参照の権限が無い人と、契約を使わない配備では、原本も返さない", async () => {
  const { open, call, original, fixture, reads } = await setup()
  expect((await open(1, original.attachment_id, { as: fixture.people[3]! })).status).toBe(403)
  const disabled = await call(
    `${path}/${contract.id}/revisions/1/documents/${original.attachment_id}`,
    undefined,
    undefined,
    "counterparty,organization",
  )
  expect(disabled.status).toBe(404)
  expect(await reads()).toEqual([])
})

test.each([
  {
    name: "取り出しを監査に残せない",
    status: 503,
    before:
      "CREATE TRIGGER ignore_read BEFORE INSERT ON system_audit_events WHEN NEW.action='contract.document.read' BEGIN SELECT RAISE(IGNORE); END;",
  },
  {
    name: "結んだ後の検査で断られた",
    status: 503,
    before: `UPDATE system_attachments SET scan_state='pending', scanned_at=NULL;
      UPDATE system_attachments SET scan_state='infected', scanned_at=1;`,
  },
  {
    name: "本体を開く間に読む権限が無くなった",
    status: 503,
    during: "DELETE FROM system_iam_role_permissions WHERE permission_key='contract:read'",
  },
  {
    name: "本体を開く間に添付が消された",
    status: 404,
    during:
      "UPDATE system_attachments SET status='erased',wrapped_dek=NULL,wrapped_dek_iv=NULL,erased_at=1900000000000",
  },
])("$name原本は返さず、取り出した記録も残さない", async ({ status, before, during }) => {
  const { open, original, storage, db, reads } = await setup()
  if (before) {
    await execSql(db, before)
  }
  let interrupted = false
  const get = storage.bucket.get.bind(storage.bucket)
  storage.bucket.get = async (key, options) => {
    const object = await get(key, options)
    if (during) {
      await execSql(db, during)
      interrupted = true
    }
    return object
  }
  const response = await open(1, original.attachment_id)
  expect(interrupted).toBe(during !== undefined)
  expect(response.status).toBe(status)
  expect(await response.text()).not.toContain(signed)
  expect(await reads()).toEqual([])
})

test("契約の原本を一般ファイルに転用できず、添付した資料を消しても契約各版の原本は読める", async () => {
  const { call, db, open, upload, original, annex } = await setup()
  const id = crypto.randomUUID()
  const file = {
    id,
    expected_revision: 0,
    name: "Proposal",
    links: [{ type: "contract", id: contract.id }],
  }
  const resource = "knowledge/files"
  const refused = await call(resource, { ...file, ...original })
  expect(refused.status).toBe(409)
  expect(await refused.json()).toMatchObject({ error: "file_attachment_invalid" })
  const proposal = await upload("proposal.pdf", "%PDF-1.7 notes")
  const saved = await call(resource, { ...file, ...proposal })
  expect(saved.status, await saved.clone().text()).toBe(200)
  expect((await deleteRecord(call, `${resource}/${id}`, 1)).status).toBe(200)
  expect(
    await db
      .prepare("SELECT status FROM system_attachments WHERE id=?")
      .bind(proposal.attachment_id)
      .first("status"),
  ).toBe("linked")
  expect(await (await open(1, original.attachment_id)).text()).toBe(signed)
  expect(await (await open(2, annex.attachment_id)).text()).toBe("%PDF-1.7 annex")
})
