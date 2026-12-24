import { readFileSync, readdirSync } from "node:fs"
import { join } from "node:path"
import { expect, test } from "vitest"
import { createLocalD1Database } from "@tests/system/create-local-d1-database.test-support"
import { CORE_MIGRATIONS_DIRECTORY } from "@tests/system/core-migrations-directory.test-support"
import { execSql } from "@tests/system/exec-sql.test-support"
import { testAccountId, testLiteralId } from "@tests/system/system-test-id.test-support"

const migrationName = "0081_workflow_scope.sql"
const read = (name: string) => readFileSync(join(CORE_MIGRATIONS_DIRECTORY, name), "utf8")
const prior = readdirSync(CORE_MIGRATIONS_DIRECTORY)
  .filter((name) => name.endsWith(".sql") && name < migrationName)
  .sort()
  .map(read)
  .join("\n")

const [creator, approver, deputy, delegate] = ["creator", "approver", "deputy", "delegate"].map(
  testAccountId,
) as [string, string, string, string]
const [caseId, proposalId, seriesId, delegationId] = ["a", "b", "c", "d"].map(testLiteralId) as [
  string,
  string,
  string,
  string,
]
const digest = "a".repeat(64)
const approvalTables = [
  "system_procedure_definitions",
  "system_procedure_definition_revisions",
  "system_procedure_numbers",
  "system_proposal_series",
  "system_proposal_numbers",
  "system_proposals",
  "system_cases",
  "system_proposal_cases",
  "system_decision_tasks",
  "system_decision_task_exclusions",
  "system_decision_task_candidates",
  "system_human_attestations",
  "system_delegations",
  "system_delegation_procedure_scopes",
  "system_execution_authorizations",
]

/** 代理の承認で一段目が終わり、二段目が判断を待つ案件と、廃止した手続きを入れたDB。 */
async function filled() {
  const db = await createLocalD1Database({ schema: prior })
  const people = [creator, approver, deputy, delegate]
  await execSql(
    db,
    `INSERT INTO system_accounts(id,status,token_version,created_at,updated_at) VALUES
      ${people.map((id) => `('${id}','active',0,10,10)`).join(",")};
    INSERT INTO system_principals(id,account_id,kind,name,revision,created_at,updated_at) VALUES
      ${people.map((id) => `('${id}','${id}','human','Member',1,10,10)`).join(",")};
    INSERT INTO system_procedure_definitions(id,key,current_revision,status,created_at,updated_at) VALUES
      ('${testLiteralId("z")}','retired',1,'active',20,20),('${testLiteralId("y")}','change',1,'active',20,20);
    INSERT INTO system_procedure_definition_revisions
      (id,procedure_key,revision,title,category,input_schema_json,decision_policy_json,created_by_account_id,created_at) VALUES
      ('${testLiteralId("x")}','retired',1,'Retired','operation','{}','{}','${creator}',20),
      ('${testLiteralId("w")}','change',1,'Change','operation','{}','{}','${creator}',20);
    UPDATE system_procedure_definitions SET status='retired',updated_at=30 WHERE key='retired';
    INSERT INTO system_procedure_numbers(number,procedure_key) VALUES (4,'retired'),(9,'change');
    INSERT INTO system_delegations(id,delegator_account_id,delegate_account_id,starts_at,ends_at,created_at)
      VALUES ('${delegationId}','${approver}','${delegate}',50,900,50);
    INSERT INTO system_delegation_procedure_scopes(delegation_id,procedure_key) VALUES ('${delegationId}','change');
    INSERT INTO system_proposal_series(id,procedure_key,created_by_account_id,created_at)
      VALUES ('${seriesId}','change','${creator}',100);
    INSERT INTO system_proposal_numbers(number,series_id) VALUES (7,'${seriesId}');
    INSERT INTO system_proposals
      (id,series_id,version,procedure_key,procedure_revision,body_json,digest,created_by_account_id,created_at)
      VALUES ('${proposalId}','${seriesId}',1,'change',1,'{"reason":"Example"}','${digest}','${creator}',100);
    INSERT INTO system_cases
      (id,subject_context,subject_kind,subject_id,subject_version,proposal_digest,created_by_account_id,status,created_at,updated_at)
      VALUES ('${caseId}','system','proposal','${seriesId}','1','${digest}','${creator}','pending',100,100);
    INSERT INTO system_proposal_cases(proposal_id,case_id,linked_at) VALUES ('${proposalId}','${caseId}',100);
    ${taskSql("review")}
    INSERT INTO system_human_attestations
      (id,case_id,task_key,round,actor_account_id,represented_account_id,delegation_id,action,proposal_digest,comment,decided_at)
      VALUES ('${testLiteralId("e")}','${caseId}','review',1,'${delegate}','${approver}','${delegationId}','approve','${digest}','Checked',200);
    UPDATE system_decision_tasks SET outcome='approved',closed_at=200 WHERE task_key='review';
    ${taskSql("final")}`,
  )
  return db
}

/** 識別子を足した順と逆に付け、候補の行の順が識別子でなく足した順のまま残ることを確かめる。 */
function taskSql(key: "review" | "final") {
  const [first, second] = (key === "review" ? ["v", "u"] : ["t", "s"]).map(testLiteralId)
  return `INSERT INTO system_decision_tasks(id,case_id,task_key,round,required_approvals,proposal_digest,opened_at)
      VALUES ('${testLiteralId(key === "review" ? "r" : "q")}','${caseId}','${key}',1,1,'${digest}',100);
    INSERT INTO system_decision_task_exclusions(id,case_id,task_key,round,excluded_account_id,reason)
      VALUES ('${testLiteralId(key === "review" ? "p" : "o")}','${caseId}','${key}',1,'${creator}','creator');
    INSERT INTO system_decision_task_candidates
      (id,case_id,task_key,round,candidate_account_id,source,evidence_context,evidence_kind,evidence_id,evidence_version,eligibility_digest,eligible_from,resolved_at) VALUES
      ('${first}','${caseId}','${key}',1,'${deputy}','escalation','records','authority','one','1','${digest}',300,100),
      ('${second}','${caseId}','${key}',1,'${approver}','primary','records','authority','one','1','${digest}',NULL,100);`
}

async function contents(db: D1Database) {
  const rows: Record<string, unknown> = {}
  for (const table of approvalTables) {
    rows[table] = (await db.prepare(`SELECT rowid,* FROM ${table} ORDER BY rowid`).all()).results
  }
  return rows
}

async function schemaObjects(db: D1Database) {
  const { results } = await db
    .prepare("SELECT name,sql FROM sqlite_master WHERE sql IS NOT NULL ORDER BY name")
    .all<{ name: string; sql: string }>()
  return new Map(results.map((row) => [row.name, row.sql]))
}

test("行の入った承認の表を作り直しても、行、順番、索引、triggerを失わない", async () => {
  const db = await filled()
  const rows = await contents(db)
  const objects = await schemaObjects(db)
  expect(Object.values(rows).filter((value) => (value as unknown[]).length === 0)).toEqual([
    rows.system_execution_authorizations,
  ])

  await execSql(db, read(migrationName))

  expect(await contents(db)).toEqual(rows)
  expect((await db.prepare("PRAGMA foreign_key_check").all()).results).toEqual([])
  const after = await schemaObjects(db)
  expect([...objects.keys()].filter((name) => !after.has(name))).toEqual([
    "system_delegation_procedure_scopes_valid_insert",
  ])
  expect([...after.keys()].filter((name) => after.get(name) !== objects.get(name))).toEqual([
    "system_decision_task_candidates",
    "system_procedure_definitions",
    "system_proposal_cases_valid_insert",
  ])
})

test("移した案件をそのまま承認し、実行まで進められる", async () => {
  const db = await filled()
  await execSql(db, read(migrationName))
  const attestation = `INSERT INTO system_human_attestations
    (id,case_id,task_key,round,actor_account_id,represented_account_id,action,proposal_digest,decided_at)`
  await expect(
    execSql(
      db,
      `${attestation} VALUES ('${testLiteralId("f")}','${caseId}','final',1,'${deputy}','${deputy}','approve','${digest}',250)`,
    ),
  ).rejects.toThrow("invalid human attestation")
  await execSql(
    db,
    `${attestation} VALUES ('${testLiteralId("f")}','${caseId}','final',1,'${approver}','${approver}','approve','${digest}',250);
    UPDATE system_decision_tasks SET outcome='approved',closed_at=250 WHERE task_key='final';
    UPDATE system_cases SET status='approved',updated_at=250;
    INSERT INTO system_execution_authorizations
      (id,case_id,operation_key,proposal_digest,granted_to_account_id,granted_at,expires_at)
      VALUES ('${testLiteralId("g")}','${caseId}','change','${digest}','${creator}',250,900);
    UPDATE system_execution_authorizations SET used_at=260;
    UPDATE system_cases SET status='executed',updated_at=260;`,
  )
  expect(await db.prepare("SELECT status FROM system_cases").first("status")).toBe("executed")
  await expect(execSql(db, "DELETE FROM system_procedure_definitions")).rejects.toThrow(
    "system procedure is immutable",
  )
  await expect(
    execSql(db, "UPDATE system_decision_task_candidates SET evidence_version='2'"),
  ).rejects.toThrow("decision task candidate is immutable")
})

test("操作の名前の手続きと、二つの範囲を持つ代理を受け取り、提案の対象だけは系列と版を確かめる", async () => {
  const db = await filled()
  await execSql(db, read(migrationName))
  const procedure = (key: string) =>
    execSql(
      db,
      `INSERT INTO system_procedure_definitions(key,current_revision,status,created_at,updated_at) VALUES ('${key}',1,'active',20,20)`,
    )
  await procedure("device.register:matched")
  await expect(procedure("device/register")).rejects.toThrow("CHECK constraint failed")
  await expect(procedure(".device")).rejects.toThrow("CHECK constraint failed")

  const scoped = testLiteralId("h")
  await execSql(
    db,
    `INSERT INTO system_delegations
      (id,delegator_account_id,delegate_account_id,scope_context,scope_kind,scope_id,scope_version,starts_at,ends_at,created_at)
      VALUES ('${scoped}','${approver}','${delegate}','system','proposal','${seriesId}','2',50,900,50);
    INSERT INTO system_delegation_procedure_scopes(delegation_id,procedure_key) VALUES ('${scoped}','change');`,
  )
  await expect(
    execSql(
      db,
      `INSERT INTO system_human_attestations
        (id,case_id,task_key,round,actor_account_id,represented_account_id,delegation_id,action,proposal_digest,decided_at)
        VALUES ('${testLiteralId("i")}','${caseId}','final',1,'${delegate}','${approver}','${scoped}','approve','${digest}',250)`,
    ),
  ).rejects.toThrow("invalid human attestation")

  const link = async (kind: string, subject: string) => {
    const [series, proposal, linked] = [
      crypto.randomUUID(),
      crypto.randomUUID(),
      crypto.randomUUID(),
    ]
    await execSql(
      db,
      `INSERT INTO system_proposal_series(id,procedure_key,created_by_account_id,created_at)
        VALUES ('${series}','change','${creator}',100);
      INSERT INTO system_proposals
        (id,series_id,version,procedure_key,procedure_revision,body_json,digest,created_by_account_id,created_at)
        VALUES ('${proposal}','${series}',1,'change',1,'{}','${digest}','${creator}',100);
      INSERT INTO system_cases
        (id,subject_context,subject_kind,subject_id,subject_version,proposal_digest,created_by_account_id,status,created_at,updated_at)
        VALUES ('${linked}','system','${kind}','${subject}','1','${digest}','${creator}','pending',100,100);
      INSERT INTO system_proposal_cases(proposal_id,case_id,linked_at) VALUES ('${proposal}','${linked}',100);`,
    )
  }
  await link("device", "example")
  await expect(link("proposal", "other")).rejects.toThrow("system proposal case does not match")
})
