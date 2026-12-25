import { readFileSync, readdirSync } from "node:fs"
import { join } from "node:path"
import { expect, test } from "vitest"
import { CORE_MIGRATIONS_DIRECTORY } from "@tests/system/core-migrations-directory.test-support"
import { createLocalD1Database } from "@tests/system/create-local-d1-database.test-support"
import { execSql } from "@tests/system/exec-sql.test-support"
import { insertPendingAttachments } from "@tests/system/insert-pending-attachments.test-support"

const read = (name: string) => readFileSync(join(CORE_MIGRATIONS_DIRECTORY, name), "utf8")
const names = readdirSync(CORE_MIGRATIONS_DIRECTORY)
  .filter((name) => name.endsWith(".sql"))
  .sort()
const target = names.findIndex((name) => name.endsWith("_task_evidence_counts.sql"))
const prior = names.slice(0, target).map(read).join("\n")
const migration = read(names[target]!)

const id = (suffix: string) => `0f0e0d0c-0b0a-4908-8706-${suffix.padStart(12, "0")}`
const requester = { accountId: id("a1"), principalId: id("a2"), kind: "human" }
const worker = { accountId: id("a3"), principalId: id("a4"), kind: "human" }
const [first, second] = [id("b1"), id("b2")]
const tables = ["tasks", "task_revisions", "task_evidence"]
const at = (time: number) => new Date(time).toISOString()

type Evidence = ReadonlyArray<Readonly<{ attachment_id: string; sha256: string }>>
type Step = Readonly<{
  task: string
  revision: number
  command: string
  action: string
  state: string
  /** 成果を出した版の指示の番号と、その証拠。後の版は、同じ成果を引き継ぐ。 */
  result: Readonly<{ id: string; evidence: Evidence }> | null
  previous: string | null
}>

/** 依頼の一つの版を、業務が書くのと同じ文で足す。 */
async function append(db: D1Database, step: Step) {
  const actor = step.action === "accept" || step.action === "submit" ? worker : requester
  const snapshot = {
    id: step.task,
    revision: step.revision,
    commandId: step.command,
    requestDigest: "c".repeat(64),
    action: step.action,
    title: "Inspect",
    instructions: "Do",
    acceptanceCriteria: "Done",
    dueAt: null,
    previousRevisionId: step.previous,
    createdBy: requester,
    createdAt: at(10),
    assignee: worker,
    accountable: requester,
    state: step.state,
    result:
      step.result === null
        ? null
        : {
            summary: "Inspected",
            evidence: step.result.evidence.map((item) => ({
              attachmentId: item.attachment_id,
              sha256: item.sha256,
            })),
            id: step.result.id,
            digest: "d".repeat(64),
            submittedAt: at(10),
            submittedBy: worker,
          },
    handover: null,
    actor,
    authentication: { tokenVersion: 0, credentialId: null, stepUpGrantId: null },
    recovery: false,
    reason: "Proceed",
    recordedAt: at(10),
    auditEventId: step.command,
  }
  await db.batch([
    db
      .prepare(
        "INSERT INTO system_audit_events(event_id,action,target_type,outcome,occurred_at) VALUES (?,'system.work.record','system:work-item','succeeded',10)",
      )
      .bind(step.command),
    ...(step.revision === 1
      ? [
          db
            .prepare("INSERT INTO tasks VALUES (?,'Inspect','Do','Done',?,?,10,NULL,?)")
            .bind(step.task, requester.accountId, requester.principalId, step.previous),
        ]
      : []),
    db
      .prepare(
        "INSERT INTO task_revisions VALUES (?1,?2,?3,?1,?4,?5,?6,?7,?8,?9,?10,?11,10,?12,?1)",
      )
      .bind(
        step.command,
        step.task,
        step.revision,
        step.action,
        step.state,
        actor.accountId,
        actor.principalId,
        requester.accountId,
        requester.principalId,
        worker.accountId,
        worker.principalId,
        JSON.stringify(snapshot),
      ),
  ])
}

/** 証拠の付いた成果を出した依頼と、その版を前の依頼として指す、進行中の依頼。 */
async function filled() {
  const db = await createLocalD1Database({ schema: prior })
  for (const person of [requester, worker]) {
    await execSql(
      db,
      `INSERT INTO system_accounts(id,status,token_version,created_at,updated_at) VALUES ('${person.accountId}','active',0,1,1);
      INSERT INTO system_principals(id,account_id,kind,name,revision,created_at,updated_at)
        VALUES ('${person.principalId}','${person.accountId}','human','Member',1,1,1);`,
    )
  }
  const owned = { ownerAccountId: worker.accountId, at: new Date(1) }
  const evidence = await insertPendingAttachments(db, { ...owned, count: 2 })
  const steps = [
    { task: first, revision: 1, command: id("c1"), action: "create", state: "offered" },
    { task: first, revision: 2, command: id("c2"), action: "accept", state: "active" },
    { task: first, revision: 3, command: id("c3"), action: "submit", state: "review_pending" },
    { task: first, revision: 4, command: id("c4"), action: "cancel", state: "cancelled" },
    { task: second, revision: 1, command: id("c5"), action: "create", state: "offered" },
    { task: second, revision: 2, command: id("c6"), action: "accept", state: "active" },
  ]
  for (const step of steps) {
    await append(db, {
      ...step,
      result: step.task === first && step.revision > 2 ? { id: id("c3"), evidence } : null,
      previous: step.task === second ? id("c4") : null,
    })
  }

  return { db, owned }
}

const rowsOf = async (db: D1Database) =>
  Object.fromEntries(
    await Promise.all(
      tables.map(async (table) => [
        table,
        (await db.prepare(`SELECT rowid, * FROM ${table} ORDER BY rowid`).all()).results,
      ]),
    ),
  )

const objectsOf = async (db: D1Database) =>
  (
    await db
      .prepare(
        "SELECT type, name FROM sqlite_master WHERE tbl_name LIKE 'task%' AND sql IS NOT NULL ORDER BY type, name",
      )
      .all<{ type: string; name: string }>()
  ).results.map((object) => `${object.type} ${object.name}`)

test("行、索引、triggerを保ったまま、20件を超える証拠と10万文字を超える版を受け付ける", async () => {
  const { db, owned } = await filled()
  const evidence = await insertPendingAttachments(db, { ...owned, count: 800 })
  const submit = (items: Evidence) =>
    append(db, {
      task: second,
      revision: 3,
      command: id("c7"),
      action: "submit",
      state: "review_pending",
      result: { id: id("c7"), evidence: items },
      previous: id("c4"),
    })
  await expect(submit(evidence.slice(0, 21))).rejects.toThrow(/work_item_shape_invalid/)
  const rows = await rowsOf(db)
  const objects = await objectsOf(db)
  expect(rows.task_evidence).toHaveLength(2)

  await execSql(db, migration)

  expect(await rowsOf(db)).toEqual(rows)
  expect(await objectsOf(db)).toEqual(objects)
  expect((await db.prepare("PRAGMA foreign_key_check").all()).results).toEqual([])
  await expect(execSql(db, "UPDATE tasks SET title = 'Changed'")).rejects.toThrow(/immutable/)
  await expect(submit([...evidence, evidence[0]!])).rejects.toThrow(/work_item_shape_invalid/)

  await submit(evidence)
  expect(
    await db
      .prepare(
        `SELECT count(*) AS linked FROM task_evidence claim JOIN system_attachments attachment
        ON attachment.id = claim.attachment_id AND attachment.status = 'linked' WHERE claim.work_item_id = ?`,
      )
      .bind(second)
      .first("linked"),
  ).toBe(evidence.length)
})
