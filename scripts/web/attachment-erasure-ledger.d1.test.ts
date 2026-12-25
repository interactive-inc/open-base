import { appendFileSync, mkdtempSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { createLocalD1Database } from "@tests/system/create-local-d1-database.test-support"
import { insertPendingAttachments } from "@tests/system/insert-pending-attachments.test-support"
import { afterEach, expect, test } from "vitest"
import { exportErasures, reapplyErasures } from "./attachment-erasure-ledger"

const directory = mkdtempSync(join(tmpdir(), "erasure-ledger-"))
const ledgerPath = join(directory, "ledger.jsonl")
afterEach(() => rmSync(directory, { recursive: true, force: true }))

test("1,000件を超える破棄を一つの監査から写し、復元したDBへD1の一文の上限の中で当て直す", async () => {
  const db = await createLocalD1Database()
  const attachments = await insertPendingAttachments(db, {
    count: 1_001,
    ownerAccountId: "0c8a7a52-91f0-4c60-9d6e-000000000001",
    at: new Date(1),
  })
  const attachmentIds = attachments.map((item) => item.attachment_id)
  const requestId = crypto.randomUUID()
  await db
    .prepare(
      `INSERT INTO system_audit_events(event_id,action,target_type,target_id,outcome,after_json,occurred_at)
      VALUES (?1,'system.attachment.key.destroyed','system:attachment-erasure',?2,'succeeded',?3,2)`,
    )
    .bind(
      crypto.randomUUID(),
      requestId,
      JSON.stringify({ requestId, attachmentIds, erasedAt: new Date(2).toISOString() }),
    )
    .run()
  const statements: string[] = []
  const query = async (statement: string) => {
    statements.push(statement)

    return (await db.prepare(statement).all()).results
  }

  const input = { query, ledgerPath, append: appendFileSync }
  expect(await exportErasures(input)).toEqual({ appended: 1 })
  expect(await exportErasures(input)).toEqual({ appended: 0 })
  const reapplied = await reapplyErasures({ query, ledgerPath })
  if (reapplied instanceof Error) {
    throw reapplied
  }
  expect(reapplied.toSorted()).toEqual(attachmentIds)
  expect(await reapplyErasures({ query, ledgerPath })).toEqual([])
  expect(Math.max(...statements.map((statement) => statement.length))).toBeLessThan(100_000)
})
