import { readFileSync, readdirSync } from "node:fs"
import { join } from "node:path"
import { expect, test } from "vitest"
import { CORE_MIGRATIONS_DIRECTORY } from "@tests/system/core-migrations-directory.test-support"
import { createLocalD1Database } from "@tests/system/create-local-d1-database.test-support"
import { execSql } from "@tests/system/exec-sql.test-support"

const target = "0086_task_revision_checks.sql"
const read = (name: string) => readFileSync(join(CORE_MIGRATIONS_DIRECTORY, name), "utf8")
const prior = readdirSync(CORE_MIGRATIONS_DIRECTORY)
  .filter((name) => name.endsWith(".sql") && name < target)
  .sort()
  .map(read)
  .join("\n")

const id = (suffix: string) => `0f0e0d0c-0b0a-4908-8706-${suffix.padStart(12, "0")}`
const [account, principal, first, second] = [id("a1"), id("a2"), id("b1"), id("b2")]
const commands = [id("c1"), id("c2"), id("c3")]
const tables = ["tasks", "task_revisions", "task_evidence"]

/** 前の作業の版を指す依頼と、証拠の付いた版。版を確かめるtriggerは、入れる間だけ外す。 */
async function filled() {
  const db = await createLocalD1Database({ schema: prior })
  await execSql(
    db,
    `DROP TRIGGER task_revision_insert; DROP TRIGGER task_submit_evidence; DROP TRIGGER task_evidence_insert;
    INSERT INTO system_accounts(id,status,token_version,created_at,updated_at) VALUES ('${account}','active',0,1,1);
    INSERT INTO system_principals(id,account_id,kind,name,revision,created_at,updated_at)
      VALUES ('${principal}','${account}','human','Member',1,1,1);
    INSERT INTO system_attachments(id,owner_account_id,object_key,status,content_type,byte_size,file_name,plaintext_sha256,
      wrapped_dek,wrapped_dek_iv,content_iv,kek_version,created_at)
      VALUES ('${id("d1")}','${account}','att/1','pending','text/plain',5,'evidence.txt','${"b".repeat(64)}','dek','iv','iv',1,1);
    INSERT INTO system_audit_events(event_id,action,target_type,outcome,occurred_at) VALUES
      ${commands.map((command) => `('${command}','system.work.create','system:work-item','succeeded',2)`).join(",")};
    INSERT INTO tasks VALUES ('${first}','First','Do','Done','${account}','${principal}',2,3,NULL);
    ${revision(first, 1, commands[0]!, "submit")}
    ${revision(first, 2, commands[1]!, "approve")}
    INSERT INTO tasks VALUES ('${second}','Second','Do','Done','${account}','${principal}',2,NULL,'${commands[1]}');
    ${revision(second, 1, commands[2]!, "create")}
    INSERT INTO task_evidence VALUES ('${id("d1")}','${first}','${"b".repeat(64)}','${account}','${commands[0]}',2);`,
  )

  return db
}

function revision(task: string, number: number, command: string, action: string) {
  const actor = `'${account}','${principal}'`

  return `INSERT INTO task_revisions VALUES ('${command}','${task}',${number},'${command}','${action}','active',
    ${actor},${actor},${actor},2,'{}','${command}');`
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

test("行、索引、triggerを保ち、ほかの持ち主の表への参照だけを外す", async () => {
  const db = await filled()
  const rows = await rowsOf(db)
  const complete = await objectsOf(await createLocalD1Database({ schema: prior }))

  await execSql(db, read(target))

  expect(await rowsOf(db)).toEqual(rows)
  expect(await objectsOf(db)).toEqual(complete)
  expect((await db.prepare("PRAGMA foreign_key_check").all()).results).toEqual([])
  const references = await Promise.all(
    tables.map(
      async (table) =>
        (
          await db
            .prepare(`SELECT DISTINCT "table" AS name FROM pragma_foreign_key_list('${table}')`)
            .all<{ name: string }>()
        ).results,
    ),
  )
  expect(new Set(references.flat().map((reference) => reference.name))).toEqual(
    new Set(["system_accounts", "system_attachments", "tasks", "task_revisions"]),
  )
  await expect(execSql(db, "UPDATE tasks SET title = 'Changed'")).rejects.toThrow(/immutable/)
  await expect(execSql(db, "DELETE FROM task_revisions")).rejects.toThrow(/work_item_approved/)
  await expect(
    execSql(db, `DELETE FROM task_revisions WHERE work_item_id = '${second}'`),
  ).resolves.toBeUndefined()
})
