import { createContext } from "@open-base/core/lib/database/create-context"
import { expect, test } from "vitest"
import { createLocalD1Database } from "@tests/system/create-local-d1-database.test-support"
import { AttachmentAdapter } from "@open-base/core/system/attachment/infrastructure/adapters/attachment.adapter"
import { SystemAttachmentEvidence } from "@open-base/core/system/attachment/interface/operations/system-attachment-evidence"

const FIRST_ID = "0b8a7a52-91f0-4c60-9d6e-000000000001"
const SECOND_ID = "0b8a7a52-91f0-4c60-9d6e-000000000002"
const OWNER_ID = "0c8a7a52-91f0-4c60-9d6e-000000000001"

async function fixture() {
  const database = await createLocalD1Database()
  const context = createContext(database)
  const attachments = new AttachmentAdapter(context)
  const at = new Date("2026-01-01T00:00:00Z")
  for (const id of [FIRST_ID, SECOND_ID]) {
    const reserved = await attachments.reserve({
      id,
      ownerAccountId: OWNER_ID,
      objectKey: `att/${id}`,
      contentType: "application/pdf",
      byteSize: 100,
      fileName: `${id}.pdf`,
      plaintextSha256: "a".repeat(64),
      wrappedDek: "test-key",
      wrappedDekIv: "test-key-iv",
      contentIv: "test-content-iv",
      kekVersion: 1,
      createdAt: at,
    })
    if (reserved instanceof Error) {
      throw reserved
    }
    const pending = await attachments.markPending(id)
    if (pending instanceof Error) {
      throw pending
    }
    await database
      .prepare(
        "UPDATE system_attachment_scans SET state = 'clean', revision = 2 WHERE attachment_id = ?",
      )
      .bind(id)
      .run()
  }
  const adapter = new SystemAttachmentEvidence(context)
  const input = {
    attachmentIds: [SECOND_ID, FIRST_ID],
    ownerAccountId: OWNER_ID,
    linkedAttachmentIds: new Set<string>(),
    at,
  }
  return { database, attachments, adapter, input }
}

test("添付二件を業務保存と一緒に巻き戻し、同じ準備から再試行できる", async () => {
  const c = await fixture()
  const prepared = await c.adapter.prepare(c.input)
  if (prepared instanceof Error) {
    throw prepared
  }
  expect(prepared.evidence.map((item) => item.id)).toEqual([FIRST_ID, SECOND_ID])
  expect(
    await c.database
      .batch([
        ...prepared.guards,
        ...prepared.effects,
        c.database.prepare("SELECT abs(-9223372036854775808)"),
      ])
      .catch((cause: unknown) => cause),
  ).toBeInstanceOf(Error)
  for (const id of c.input.attachmentIds) {
    expect(await c.attachments.findById(id)).toMatchObject({ status: "pending", linkedAt: null })
  }
  await c.database.batch([...prepared.guards, ...prepared.effects])
  for (const id of c.input.attachmentIds) {
    expect(await c.attachments.findById(id)).toMatchObject({ status: "linked" })
  }
  const linked = await c.adapter.prepare({
    ...c.input,
    linkedAttachmentIds: new Set(c.input.attachmentIds),
    expected: prepared.evidence,
  })
  if (linked instanceof Error) {
    throw linked
  }
  expect(linked.effects).toEqual([])
  await c.database.batch([...linked.guards])
})

test("準備後の添付差し替えを保存時の検査で拒否する", async () => {
  const c = await fixture()
  const prepared = await c.adapter.prepare(c.input)
  if (prepared instanceof Error) {
    throw prepared
  }
  await c.database
    .prepare(`UPDATE system_attachments SET plaintext_sha256 = ?1 WHERE id = '${SECOND_ID}'`)
    .bind("b".repeat(64))
    .run()
  expect(
    await c.database
      .batch([...prepared.guards, ...prepared.effects])
      .catch((cause: unknown) => cause),
  ).toBeInstanceOf(Error)
  expect(await c.attachments.findById(FIRST_ID)).toMatchObject({ status: "pending" })
  expect(await c.adapter.prepare({ ...c.input, expected: prepared.evidence })).toBeInstanceOf(Error)
})

test("重複・他人・未来の添付と欠けた確認対象を拒否する", async () => {
  const c = await fixture()
  expect(
    await c.adapter.prepare({ ...c.input, attachmentIds: [FIRST_ID, FIRST_ID] }),
  ).toBeInstanceOf(Error)
  expect(
    await c.adapter.prepare({ ...c.input, ownerAccountId: "0c8a7a52-91f0-4c60-9d6e-000000000002" }),
  ).toBeInstanceOf(Error)
  expect(
    await c.adapter.prepare({ ...c.input, at: new Date(c.input.at.getTime() - 1) }),
  ).toBeInstanceOf(Error)
  expect(await c.adapter.prepare({ ...c.input, expected: [] })).toBeInstanceOf(Error)
})
