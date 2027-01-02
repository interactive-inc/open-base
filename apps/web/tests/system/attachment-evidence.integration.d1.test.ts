import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import { createContext } from "@open-base/core/lib/database/create-context"
import { expect, test } from "vitest"
import { createLocalD1Database } from "@tests/system/create-local-d1-database.test-support"
import { countLocalD1Queries } from "@tests/system/count-local-d1-queries.test-support"
import { insertPendingAttachment } from "@tests/system/insert-pending-attachment.test-support"
import { insertPendingAttachments } from "@tests/system/insert-pending-attachments.test-support"
import { sql } from "drizzle-orm"
import { AttachmentRepository } from "@open-base/core/attachment/attachment/infrastructure/repositories/attachment.repository"
import { SystemAttachmentEvidence } from "@open-base/core/attachment/attachment/interface/operations/system-attachment-evidence"

const FIRST_ID = "0b8a7a52-91f0-4c60-9d6e-000000000001"
const SECOND_ID = "0b8a7a52-91f0-4c60-9d6e-000000000002"
const OWNER_ID = "0c8a7a52-91f0-4c60-9d6e-000000000001"

async function fixture() {
  const database = await createLocalD1Database()
  const context = createContext(database)
  const attachments = new AttachmentRepository(context)
  const at = new Date("2026-01-01T00:00:00Z")
  for (const id of [FIRST_ID, SECOND_ID]) {
    await insertPendingAttachment(database, {
      id,
      ownerAccountId: OWNER_ID,
      fileName: `${id}.pdf`,
      plaintextSha256: "a".repeat(64),
      at: at,
    })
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

test("30件も、2件の時と同じ数の文で読み、確かめ、結ぶ", async () => {
  const c = await fixture()
  const counted = countLocalD1Queries(c.database)
  const adapter = new SystemAttachmentEvidence(createContext(counted.database))
  const many = await insertPendingAttachments(c.database, {
    count: 30,
    ownerAccountId: OWNER_ID,
    at: c.input.at,
  })
  const link = async (attachmentIds: ReadonlyArray<string>) => {
    counted.reset()
    const prepared = await adapter.prepare({ ...c.input, attachmentIds })
    if (prepared instanceof Error) {
      throw prepared
    }
    await counted.database.batch([...prepared.guards, ...prepared.effects])
    return counted.count()
  }

  expect(await link(c.input.attachmentIds)).toBe(3)
  expect(await link(many.map((item) => item.attachment_id))).toBe(3)
  expect(
    await c.database
      .prepare("SELECT count(*) AS linked FROM system_attachments WHERE status = 'linked'")
      .first("linked"),
  ).toBe(32)
})

test("同じ添付を同時に結ぶと、後の保存を断る", async () => {
  const c = await fixture()
  const [first, second] = await Promise.all([
    c.adapter.prepare(c.input),
    c.adapter.prepare({ ...c.input, attachmentIds: [SECOND_ID] }),
  ])
  if (first instanceof Error || second instanceof Error) {
    throw new Error("prepare failed")
  }
  await c.database.batch([...first.guards, ...first.effects])
  await expect(c.database.batch([...second.guards, ...second.effects])).rejects.toThrow()
  expect(await c.adapter.prepare(c.input)).toMatchObject({ code: "attachment_changed" })
})

test("一件でも行の無い添付があれば、どれも結ばない", async () => {
  const c = await fixture()
  expect(
    await c.adapter.prepare({ ...c.input, attachmentIds: [FIRST_ID, OWNER_ID] }),
  ).toMatchObject({ code: "attachment_not_found" })
})

test("確かめる文は、添付を主キーで引く", async () => {
  const c = await fixture()
  const attachment = await c.attachments.findById(FIRST_ID)
  if (attachment === null || attachment instanceof Error) {
    throw new Error("attachment missing")
  }
  const plan = await toD1Statement(
    c.database,
    sql`EXPLAIN QUERY PLAN SELECT ${c.attachments.currentCondition([attachment])}`,
  ).all<{ detail: string }>()
  expect(
    plan.results.map((row) => row.detail).filter((detail) => detail.includes("system_attachments")),
  ).toEqual([expect.stringMatching(/^SEARCH system_attachments USING INDEX \S+ \(id=\?\)/)])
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
