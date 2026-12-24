import { readFileSync, readdirSync } from "node:fs"
import { join } from "node:path"
import { expect, test } from "vitest"
import { createLocalD1Database } from "@tests/system/create-local-d1-database.test-support"
import { CORE_MIGRATIONS_DIRECTORY } from "@tests/system/core-migrations-directory.test-support"
import { execSql } from "@tests/system/exec-sql.test-support"
import { testAccountId, testLiteralId } from "@tests/system/system-test-id.test-support"

const migrationName = "0079_notification_sender.sql"
const read = (name: string) => readFileSync(join(CORE_MIGRATIONS_DIRECTORY, name), "utf8")
const prior = readdirSync(CORE_MIGRATIONS_DIRECTORY)
  .filter((name) => name.endsWith(".sql") && name < migrationName)
  .sort()
  .map(read)
  .join("\n")

const account = testAccountId("recipient")
// 届いた順と識別子の順を逆にし、行の位置が届いた順のまま残ることを確かめる。
const [later, earlier] = [testLiteralId("a"), testLiteralId("b")].toSorted() as [string, string]

/** 移行の前の版の表に通知を二つ入れ、移行を流したDB。 */
async function migrated() {
  const db = await createLocalD1Database({ schema: prior })
  const message = (id: string, dedupeKey: string | null) =>
    db
      .prepare(
        `INSERT INTO system_notification_messages
          (id,kind,title,body,source_type,source_id,action_type,action_id,action_url,priority,dedupe_key,created_at)
        VALUES (?,'system:test','Title','Body','example:event','source','example:form','action','/unused','high',?,1000)`,
      )
      .bind(id, dedupeKey)
  const delivery = (id: string, readAt: number | null, dismissedAt: number | null) =>
    db
      .prepare(
        `INSERT INTO system_notification_deliveries
          (id,message_id,recipient_account_id,delivered_at,read_at,dismissed_at) VALUES (?,?,?,1000,?,?)`,
      )
      .bind(id, id, account, readAt, dismissedAt)
  await db.batch([
    db
      .prepare(
        "INSERT INTO system_accounts(id,status,token_version,created_at,updated_at) VALUES(?,'active',0,0,0)",
      )
      .bind(account),
    message(earlier, "example:once"),
    message(later, null),
    db
      .prepare(
        "INSERT INTO system_notification_resource_scopes(message_id,resource_type,resource_id) VALUES(?,'example:place','scope')",
      )
      .bind(earlier),
    delivery(earlier, 2000, 3000),
    delivery(later, null, null),
  ])
  await execSql(db, read(migrationName))
  return db
}

test("届いた順、既読、非表示、範囲を残して写し、使っていない列を消し、送り主を空にする", async () => {
  const db = await migrated()
  const rows = async (table: string) =>
    (await db.prepare(`SELECT * FROM ${table} ORDER BY rowid`).all()).results
  const message = {
    kind: "system:test",
    title: "Title",
    body: "Body",
    source_type: "example:event",
    source_id: "source",
    action_type: "example:form",
    action_id: "action",
    priority: "high",
    sender_account_id: null,
    sender_label: null,
    created_at: 1000,
  }
  expect(await rows("system_notification_messages")).toEqual([
    { id: earlier, ...message, dedupe_key: "example:once" },
    { id: later, ...message, dedupe_key: null },
  ])
  expect(await rows("system_notification_resource_scopes")).toEqual([
    { message_id: earlier, resource_type: "example:place", resource_id: "scope" },
  ])
  expect(await rows("system_notification_deliveries")).toEqual(
    [
      { id: earlier, read_at: 2000, dismissed_at: 3000 },
      { id: later, read_at: null, dismissed_at: null },
    ].map((row) => ({
      ...row,
      message_id: row.id,
      recipient_account_id: account,
      delivered_at: 1000,
    })),
  )
  expect((await db.prepare("PRAGMA foreign_key_check").all()).results).toEqual([])
})

test("作り直した表どうしが参照し合い、送り主と長い本文を受け取り、上限と組と不変を守る", async () => {
  const db = await migrated()
  const parents = async (table: string) =>
    (await db.prepare(`PRAGMA foreign_key_list(${table})`).all<{ table: string }>()).results
      .map((row) => row.table)
      .toSorted()
  expect(await parents("system_notification_messages")).toEqual(["system_accounts"])
  expect(await parents("system_notification_resource_scopes")).toEqual([
    "system_notification_messages",
  ])
  expect(await parents("system_notification_deliveries")).toEqual([
    "system_accounts",
    "system_notification_messages",
  ])
  const insert = (columns: string, ...values: (string | null)[]) =>
    db
      .prepare(
        `INSERT INTO system_notification_messages(id,kind,title,created_at,${columns})
        VALUES (?,'system:test','Title',1000,${values.map(() => "?").join(",")})`,
      )
      .bind(crypto.randomUUID(), ...values)
      .run()
  await insert("body,sender_account_id,sender_label", "🙂".repeat(20_000), account, "Example")
  await expect(insert("body", "x".repeat(20_001))).rejects.toThrow("CHECK constraint failed")
  await expect(insert("action_type", "example:form")).rejects.toThrow("CHECK constraint failed")
  await expect(insert("sender_label", "")).rejects.toThrow("CHECK constraint failed")
  await expect(insert("sender_account_id", testAccountId("unknown"))).rejects.toThrow(
    "FOREIGN KEY constraint failed",
  )
  await expect(insert("dedupe_key", "example:once")).rejects.toThrow("UNIQUE constraint failed")
  for (const statement of [
    "UPDATE system_notification_messages SET title = 'Changed'",
    "DELETE FROM system_notification_messages",
    "UPDATE system_notification_deliveries SET read_at = 4000 WHERE read_at IS NOT NULL",
  ]) {
    await expect(db.prepare(statement).run()).rejects.toThrow(/immutable/)
  }
})
