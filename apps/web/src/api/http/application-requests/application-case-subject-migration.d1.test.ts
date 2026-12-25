import { readFileSync, readdirSync } from "node:fs"
import { join } from "node:path"
import { createContext } from "@open-base/core/lib/database/create-context"
import { AccountIdValue } from "@open-base/core/system/identity/domain/values/account-id.value"
import { ProposalDigestValue } from "@open-base/core/system/workflow/domain/values/proposal-digest.value"
import { expect, test } from "vitest"
import { systemProposalQuery } from "@/api/http/application-requests/system-proposal-query"
import { CORE_MIGRATIONS_DIRECTORY } from "@tests/system/core-migrations-directory.test-support"
import { createLocalD1Database } from "@tests/system/create-local-d1-database.test-support"
import { createWorkflowDriver } from "@tests/system/create-workflow-driver.test-support"
import { execSql } from "@tests/system/exec-sql.test-support"
import { testAccountId } from "@tests/system/system-test-id.test-support"

const names = readdirSync(CORE_MIGRATIONS_DIRECTORY)
  .filter((name) => name.endsWith(".sql"))
  .sort()
const read = (name: string) => readFileSync(join(CORE_MIGRATIONS_DIRECTORY, name), "utf8")
const subjectMigration = names.find((name) => name.endsWith("_application_case_subject.sql"))!
const permissionMigration = names.find((name) =>
  name.endsWith("_remove_proposal_history_permissions.sql"),
)!
const before = (migration: string) =>
  names
    .filter((name) => name < migration)
    .map(read)
    .join("\n")

const [applicant, approver] = ["applicant", "approver"].map(
  (name) => new AccountIdValue({ value: testAccountId(name) }).value,
) as [AccountIdValue["value"], AccountIdValue["value"]]
const companyPolicy = '{"schemaVersion":1,"qualificationContext":"company"}'

/** 前の形の対象を指す案件を、状態を変えて入れたDB。 */
async function filled() {
  const db = await createLocalD1Database({ schema: before(subjectMigration) })
  await execSql(
    db,
    `INSERT INTO system_accounts(id,status,token_version,created_at,updated_at) VALUES
      ('${applicant}','active',0,10,10),('${approver}','active',0,10,10);
    INSERT INTO system_principals(id,account_id,kind,name,revision,created_at,updated_at) VALUES
      ('${applicant}','${applicant}','human','Applicant',1,10,10),
      ('${approver}','${approver}','human','Approver',1,10,10);
    INSERT INTO system_procedure_definitions(key,current_revision,status,created_at,updated_at) VALUES
      ('request',1,'active',20,20),('personnel',1,'active',20,20),('sheet',1,'active',20,20),
      ('other',1,'active',20,20);
    INSERT INTO system_procedure_definition_revisions
      (procedure_key,revision,title,category,input_schema_json,decision_policy_json,created_by_account_id,created_at) VALUES
      ('request',1,'Request','operation','{}','${companyPolicy}','${applicant}',20),
      ('personnel',1,'Personnel','operation','{}','${companyPolicy}','${applicant}',20),
      ('sheet',1,'Sheet','operation','{}','${companyPolicy}','${applicant}',20),
      ('other',1,'Other','operation','{}','{}','${applicant}',20);
    INSERT INTO system_procedure_numbers(procedure_key) VALUES ('request'),('personnel'),('sheet'),('other');`,
  )
  const driver = createWorkflowDriver(createContext(db))
  const start = async (
    procedureKey: string,
    at: number,
    subject: Readonly<{ context: string; kind: string; id: string; version: string }> | null,
    previousCaseId?: string,
  ) => {
    const seriesId = crypto.randomUUID()
    const previous = previousCaseId === undefined ? null : await driver.find(previousCaseId)
    const started = await driver.start({
      seriesId,
      previousCaseId,
      procedureKey,
      procedureRevision: 1,
      body: { reason: "Example" },
      subject: subject ?? {
        context: "system",
        kind: "proposal",
        id: previous?.proposal.seriesId ?? seriesId,
        version: String((previous?.proposal.version ?? 0) + 1),
      },
      createdByAccountId: applicant,
      createdAt: new Date(at),
      firstTask: {
        key: "review",
        requiredApprovals: 1,
        openedAt: new Date(at),
        dueAt: null,
        candidates: [
          {
            accountId: approver,
            source: "primary",
            evidenceContext: "authority",
            evidenceKind: "qualification",
            evidenceId: "qualification:1",
            evidenceVersion: "1",
            eligibilityDigest: new ProposalDigestValue({ value: "a".repeat(64) }).value,
            eligibleFrom: null,
            resolvedAt: new Date(at),
          },
        ],
        excludedAccountIds: [],
      },
    })
    if (started instanceof Error) {
      throw started
    }
    return started
  }
  const decide = async (caseId: string, action: "approve" | "return", at: number) => {
    const decided = await driver.decide({
      caseId,
      taskKey: "review",
      round: 1,
      actorAccountId: approver,
      representedAccountId: approver,
      delegationId: null,
      action,
      comment: null,
      decidedAt: new Date(at),
      nextTask: null,
    })
    if (decided instanceof Error) {
      throw decided
    }
  }

  const approved = await start("request", 100, null)
  await decide(approved.workflowCase.id, "approve", 150)
  const returned = await start("request", 200, null)
  await decide(returned.workflowCase.id, "return", 250)
  const resubmitted = await start("request", 300, null, returned.workflowCase.id)
  const personnel = await start("personnel", 400, {
    context: "company",
    kind: "personnel-action-request",
    id: "example-request",
    version: "1",
  })
  const sheet = await start("sheet", 500, {
    context: "performance-review",
    kind: "review-sheet",
    id: "example-sheet",
    version: "2",
  })
  const other = await start("other", 600, null)
  return { db, driver, approved, returned, resubmitted, personnel, sheet, other }
}

const cases = async (db: D1Database) =>
  (await db.prepare("SELECT * FROM system_cases ORDER BY created_at").all()).results

const triggers = async (db: D1Database) =>
  (
    await db
      .prepare("SELECT name,sql FROM sqlite_schema WHERE type IN ('trigger','index') ORDER BY name")
      .all()
  ).results

test("申請の案件だけを同じ形の対象へ書き直し、ほかの列と制約は変えない", async () => {
  const f = await filled()
  const rows = await cases(f.db)
  const constraints = await triggers(f.db)
  // 当ててから新しい版を配備するまでに出された申請を直すために、もう一度流しても同じ結果になる。
  await execSql(f.db, read(subjectMigration))
  await execSql(f.db, read(subjectMigration))

  const subjects = [
    { subject_id: f.approved.proposal.seriesId, subject_version: "1" },
    { subject_id: f.returned.proposal.seriesId, subject_version: "1" },
    { subject_id: f.returned.proposal.seriesId, subject_version: "2" },
    { subject_id: f.personnel.proposal.seriesId, subject_version: "1" },
  ].map((subject) => ({ subject_context: "company", subject_kind: "application", ...subject }))
  expect(rows).toHaveLength(6)
  expect(await cases(f.db)).toEqual(
    rows.map((row, index) => ({ ...row, ...(subjects[index] ?? {}) })),
  )
  expect(await triggers(f.db)).toEqual(constraints)
  expect((await f.db.prepare("PRAGMA foreign_key_check").all()).results).toEqual([])
  await expect(execSql(f.db, "UPDATE system_cases SET subject_version='9'")).rejects.toThrow(
    "system case lifecycle is not monotonic",
  )

  // 申請として読めるのは申請の案件だけで、前の版も読める。
  const query = systemProposalQuery(createContext(f.db))
  for (const started of [f.approved, f.returned, f.personnel]) {
    expect(await query.findByNumber(started.number)).toMatchObject({
      seriesId: started.proposal.seriesId,
    })
  }
  expect(await query.findByNumber(f.returned.number, 1)).toMatchObject({ status: "returned" })
  expect(await query.findByNumber(f.sheet.number)).toBeNull()
  expect(await query.findByNumber(f.other.number)).toBeNull()
})

test("判断を待つ申請は、書き直した後もそのまま判断と取り下げができる", async () => {
  const f = await filled()
  await execSql(f.db, read(subjectMigration))
  expect(
    await f.driver.decide({
      caseId: f.resubmitted.workflowCase.id,
      taskKey: "review",
      round: 1,
      actorAccountId: approver,
      representedAccountId: approver,
      delegationId: null,
      action: "approve",
      comment: null,
      decidedAt: new Date(700),
      nextTask: null,
    }),
  ).toEqual({ caseStatus: "approved", taskOutcome: "approved" })
  expect(await f.driver.cancel(f.personnel.workflowCase.id, new Date(700))).toBe(true)
})

test("無くした権限の行だけを、ロールから取り除く", async () => {
  const db = await createLocalD1Database({ schema: before(permissionMigration) })
  await execSql(
    db,
    `INSERT INTO system_iam_roles(id,key,kind,name,created_at,updated_at)
      VALUES ('${crypto.randomUUID()}','custom:reader','custom','Reader',10,10);
    INSERT INTO system_iam_role_permissions(role_id,permission_key)
      SELECT system_iam_roles.id,permission.value FROM system_iam_roles
      JOIN json_each('["system:procedure:read","system:procedure:read:all","application:read:all"]') AS permission
      WHERE system_iam_roles.key='custom:reader';`,
  )
  const count = "SELECT count(*) FROM system_iam_role_permissions"
  const total = await db.prepare(count).first<number>("count(*)")
  await execSql(db, read(permissionMigration))
  expect(await db.prepare(count).first<number>("count(*)")).toBe(total! - 2)
  expect(
    (
      await db
        .prepare(
          "SELECT permission_key FROM system_iam_role_permissions WHERE role_id=(SELECT id FROM system_iam_roles WHERE key='custom:reader')",
        )
        .all()
    ).results,
  ).toEqual([{ permission_key: "application:read:all" }])
})
