import { expect, test } from "vitest"
import { fileOf } from "@open-base/core/knowledge/file/test/file.test-support"
import { createAttachmentStorage } from "@tests/attachment-storage"
import { deleteRecord } from "@tests/delete-record"
import { employedApiFixture } from "@tests/employed-api"
import { recordExternalOrganization } from "@tests/external-subject"
import { grantPermissions } from "@tests/grant-permissions"
import { execSql } from "@tests/system/exec-sql.test-support"

const root = "knowledge/files"
const contents = ["%PDF-1.7 first proposal", "%PDF-1.7 second proposal"] as const

/** 社外の組織に付けたファイルの二つの版を用意する。読む人は、預けた人とは別の従業員にする。 */
async function setup() {
  const storage = createAttachmentStorage()
  const api = await employedApiFixture(
    "/",
    "file,organization,person",
    ["organization:read", "organization:write"],
    1,
    storage.env,
  )
  const { db, fixture, person } = api
  const reader = fixture.people[2]!
  await grantPermissions(db, reader.accountId, ["organization:read"])
  const upload = (content: string) =>
    storage.store(db, {
      ownerAccountId: person.accountId,
      name: "proposal.pdf",
      content,
      at: fixture.at,
    })
  const [first, second] = [await upload(contents[0]), await upload(contents[1])]
  const file = fileOf({ ...first, links: [await recordExternalOrganization(db, person.accountId)] })
  for (const version of [file, { ...file, ...second, expected_revision: 1, links: [] }]) {
    const saved = await api.call(root, version)
    expect(saved.status, await saved.clone().text()).toBe(200)
  }
  const open = (
    revision: number,
    attachmentId: string,
    options: {
      as?: typeof person
      features?: string
      headers?: Record<string, string>
      file?: string
    } = {},
  ) =>
    api.call(
      `${root}/${options.file ?? file.id}/revisions/${revision}/attachments/${attachmentId}`,
      undefined,
      undefined,
      options.features,
      undefined,
      options.as ?? reader,
      undefined,
      options.headers,
    )
  const reads = async () => {
    const rows = await db
      .prepare(
        "SELECT actor_account_id,target_type,target_id,metadata_json FROM system_audit_events WHERE action='file.attachment.read' ORDER BY rowid",
      )
      .all<Record<string, string>>()
    return rows.results.map(({ metadata_json, ...row }) => ({
      ...row,
      metadata: JSON.parse(metadata_json!) as unknown,
    }))
  }
  return { ...api, reader, upload, file, first, second, open, reads }
}

test("付いた記録を読める人は、前の版の本体も保存だけできる見出しで取り出せ、取り出しが監査に残る", async () => {
  const { open, file, first, second, reader, reads } = await setup()
  const latest = await open(2, second.attachment_id)
  expect(latest.status).toBe(200)
  expect(Object.fromEntries(latest.headers)).toMatchObject({
    "content-type": "application/octet-stream",
    "content-disposition": "attachment; filename*=UTF-8''proposal.pdf",
    "content-security-policy": "sandbox",
    "cache-control": "private, no-store, no-transform",
  })
  expect(await latest.text()).toBe(contents[1])
  const part = await open(1, first.attachment_id, { headers: { range: "bytes=9-13" } })
  expect(part.status).toBe(206)
  expect(await part.text()).toBe("first")
  const read = { actor_account_id: reader.accountId, target_type: "file", target_id: file.id }
  expect(await reads()).toMatchObject([
    { ...read, metadata: { attachmentId: second.attachment_id, revision: 2 } },
    {
      ...read,
      metadata: { attachmentId: first.attachment_id, revision: 1, range: "bytes 9-13/23" },
    },
  ])
})

test("版が指さない添付と無い版は添付が無いと答え、見えないファイルと消したファイルは無いファイルと答える", async () => {
  const { db, fixture, call, open, upload, file, first, second, person, reads } = await setup()
  const pending = await upload("%PDF-1.7 pending")
  for (const answer of [
    await open(1, second.attachment_id),
    await open(3, second.attachment_id),
    await open(2, pending.attachment_id, { as: person }),
    await open(2, crypto.randomUUID()),
  ]) {
    expect(answer.status).toBe(404)
    expect(await answer.json()).toMatchObject({ code: "attachment_not_found" })
  }
  const outsider = fixture.people[3]!
  await grantPermissions(db, outsider.accountId, ["person:read", "person:write"])
  const invisible = [
    await open(1, first.attachment_id, { as: outsider }),
    await open(1, first.attachment_id, { features: "file,person" }),
    await open(1, first.attachment_id, { file: crypto.randomUUID() }),
  ]
  expect((await deleteRecord(call, `${root}/${file.id}`, 2)).status).toBe(200)
  for (const answer of [...invisible, await open(1, first.attachment_id)]) {
    expect(answer.status).toBe(404)
    expect(await answer.json()).toEqual({ error: "file_not_found" })
  }
  expect(await reads()).toEqual([])
})

test("取り出しを監査に残せなければ、本体を返さない", async () => {
  const { db, open, second, reads } = await setup()
  await execSql(
    db,
    "CREATE TRIGGER ignore_read BEFORE INSERT ON system_audit_events WHEN NEW.action='file.attachment.read' BEGIN SELECT RAISE(IGNORE); END;",
  )
  const response = await open(2, second.attachment_id)
  expect(response.status).toBe(503)
  expect(await response.text()).not.toContain(contents[1])
  expect(await reads()).toEqual([])
})

test("本体の最初の読み取り後に付け先が変わったら、本文も閲覧記録も残さない", async () => {
  const { db, open, second, reads } = await setup()
  await execSql(
    db,
    `CREATE TRIGGER change_link AFTER INSERT ON system_audit_events
    WHEN NEW.action='file.attachment.read'
    BEGIN UPDATE file_links SET type='person' WHERE file_id=NEW.target_id; END;`,
  )
  const response = await open(2, second.attachment_id)
  expect(response.status).toBe(503)
  expect(await response.text()).not.toContain(contents[1])
  expect(await reads()).toEqual([])
})
