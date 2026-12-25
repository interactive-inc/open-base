import { expect, test } from "vitest"
import {
  completedAfter,
  sentAfter,
  signatureOf,
} from "@open-base/core/commerce/signature/test/signature.test-support"
import { createAttachmentStorage } from "@tests/attachment-storage"
import { employedApiFixture } from "@tests/employed-api"
import { grantPermissions } from "@tests/grant-permissions"
import { execSql } from "@tests/system/exec-sql.test-support"

const root = "commerce/signatures"
/** 送付と締結の日より後の時刻。先の日付は断られる。 */
const now = "2027-04-10T00:00:00Z"
const returned = "%PDF-1.7 returned with signatures"

/** 一版と二版は送った原本、三版は返ってきた原本も持つ署名の記録を用意する。読む人は、預けた人とは別の従業員にする。 */
async function setup() {
  const storage = createAttachmentStorage()
  const api = await employedApiFixture(
    "/",
    "signature",
    ["signature:read", "signature:write"],
    1,
    storage.env,
  )
  const { db, fixture, person } = api
  const reader = fixture.people[2]!
  await grantPermissions(db, reader.accountId, ["signature:read"])
  const upload = async (role: "original" | "signed", content: string) => ({
    role,
    ...(await storage.store(db, {
      ownerAccountId: person.accountId,
      name: `${role}.pdf`,
      content,
      at: fixture.at,
    })),
  })
  const save = (version: ReturnType<typeof signatureOf>) =>
    api.call(root, version, undefined, undefined, undefined, person, now)
  const original = await upload("original", "%PDF-1.7 agreement")
  const signed = await upload("signed", returned)
  const prepared = signatureOf({ documents: [original] })
  const sent = sentAfter(prepared)
  for (const version of [
    prepared,
    sent,
    { ...completedAfter(sent), documents: [original, signed] },
  ]) {
    const saved = await save(version)
    expect(saved.status, await saved.clone().text()).toBe(200)
  }
  const open = (
    revision: number,
    attachmentId: string,
    options: {
      as?: typeof person
      features?: string
      headers?: Record<string, string>
      signature?: string
    } = {},
  ) =>
    api.call(
      `${root}/${options.signature ?? prepared.id}/revisions/${revision}/documents/${attachmentId}`,
      undefined,
      undefined,
      options.features,
      undefined,
      options.as ?? reader,
      now,
      options.headers,
    )
  const reads = async () => {
    const rows = await db
      .prepare(
        "SELECT actor_account_id,target_type,target_id,metadata_json FROM system_audit_events WHERE action='signature.document.read' ORDER BY rowid",
      )
      .all<Record<string, string>>()
    return rows.results.map(({ metadata_json, ...row }) => ({
      ...row,
      metadata: JSON.parse(metadata_json!) as unknown,
    }))
  }
  return { db, fixture, person, reader, upload, save, prepared, original, signed, open, reads }
}

test("署名の記録を読める人は、版が指す書類を保存だけできる見出しで取り出せ、取り出しが監査に残る", async () => {
  const { open, prepared, signed, reader, reads } = await setup()
  const response = await open(3, signed.attachment_id)
  expect(response.status).toBe(200)
  expect(Object.fromEntries(response.headers)).toMatchObject({
    "content-type": "application/octet-stream",
    "content-disposition": "attachment; filename*=UTF-8''signed.pdf",
    "content-security-policy": "sandbox",
    "cache-control": "private, no-store, no-transform",
  })
  expect(await response.text()).toBe(returned)
  const part = await open(3, signed.attachment_id, { headers: { range: "bytes=9-16" } })
  expect(part.status).toBe(206)
  expect(await part.text()).toBe("returned")
  const read = {
    actor_account_id: reader.accountId,
    target_type: "signature",
    target_id: prepared.id,
    metadata: {
      attachmentId: signed.attachment_id,
      sha256: signed.sha256,
      byteSize: returned.length,
      revision: 3,
      request_id: expect.any(String),
    },
  }
  expect(await reads()).toEqual([
    read,
    { ...read, metadata: { ...read.metadata, range: `bytes 9-16/${returned.length}` } },
  ])
})

test("版が指さない書類、無い記録、無い版、結んでいない添付は、同じ404にする", async () => {
  const { open, original, signed, upload, person, reads } = await setup()
  const pending = await upload("signed", "%PDF-1.7 pending")
  for (const answer of [
    await open(2, signed.attachment_id),
    await open(4, original.attachment_id),
    await open(1, original.attachment_id, { signature: crypto.randomUUID() }),
    await open(1, crypto.randomUUID()),
    await open(3, pending.attachment_id, { as: person }),
  ]) {
    expect(answer.status).toBe(404)
    expect(await answer.json()).toEqual({
      error: "attachment not found",
      code: "attachment_not_found",
    })
  }
  expect(await reads()).toEqual([])
})

test("準備の間に外した原本は、外す前の版からだけ取り出せ、もう一度結ぶには預け直す", async () => {
  const { open, save, upload } = await setup()
  const draft = await upload("original", "%PDF-1.7 draft")
  const first = signatureOf({ documents: [draft] })
  const removed = { ...first, expected_revision: 1, documents: [] }
  const restored = { ...first, expected_revision: 2 }
  expect((await save(first)).status).toBe(200)
  expect((await save(removed)).status).toBe(200)
  expect((await open(1, draft.attachment_id, { signature: first.id })).status).toBe(200)
  expect((await open(2, draft.attachment_id, { signature: first.id })).status).toBe(404)

  const refused = await save(restored)
  expect(refused.status).toBe(409)
  expect(await refused.json()).toMatchObject({ error: "signature_document_invalid" })
  const again = await upload("original", "%PDF-1.7 draft")
  expect((await save({ ...restored, documents: [again] })).status).toBe(200)
})

test("署名の記録の参照の権限が無ければ、契約や記録の変更の権限を持つ人にも返さない", async () => {
  const { db, open, original, fixture, reads } = await setup()
  const other = fixture.people[3]!
  await grantPermissions(db, other.accountId, ["contract:read", "contract:write"])
  expect((await open(1, original.attachment_id, { as: other })).status).toBe(403)
  await grantPermissions(db, other.accountId, ["signature:write"])
  expect((await open(1, original.attachment_id, { as: other })).status).toBe(403)
  expect((await open(1, original.attachment_id, { features: "contract" })).status).toBe(404)
  expect(await reads()).toEqual([])
})

test("取り出しを監査に残せなければ、書類を返さない", async () => {
  const { db, open, signed, reads } = await setup()
  await execSql(
    db,
    "CREATE TRIGGER ignore_read BEFORE INSERT ON system_audit_events WHEN NEW.action='signature.document.read' BEGIN SELECT RAISE(IGNORE); END;",
  )
  const response = await open(3, signed.attachment_id)
  expect(response.status).toBe(503)
  expect(await response.text()).not.toContain(returned)
  expect(await reads()).toEqual([])
})
