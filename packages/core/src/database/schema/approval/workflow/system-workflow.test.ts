import { readColumnNames } from "@open-base/core/lib/database/schema.test-support"
import { openMigratedSqlite } from "@tests/system/start-local-d1.test-support"
import { AccountIdValue } from "@open-base/core/access/identity/domain/values/account-id.value"
import { DecisionTaskEntity } from "@open-base/core/approval/workflow/domain/entities/decision-task.entity"
import { HumanAttestationEntity } from "@open-base/core/approval/workflow/domain/entities/human-attestation.entity"
import * as workflowTables from "@open-base/core/database/schema/approval/workflow/system-workflow"
import { describe, expect, test } from "vitest"
import type { DatabaseSync } from "node:sqlite"
import { getTableConfig } from "drizzle-orm/sqlite-core"

const digest = "a".repeat(64)
const evidenceDigest = "b".repeat(64)

function insertAccount(database: DatabaseSync, id: string): void {
  database
    .prepare(`INSERT INTO system_accounts
       (id, status, token_version, created_at, updated_at)
     VALUES (?, 'active', 0, 100, 100)`)
    .run(id)
  database
    .prepare(`INSERT INTO system_principals
       (id, account_id, kind, name, revision, created_at, updated_at)
     VALUES (?, ?, 'human', 'Operator', 1, 100, 100)`)
    .run(crypto.randomUUID(), id)
}

function insertCase(
  database: DatabaseSync,
  id: string = "9055d4a0-416c-40c4-814b-0c6df2d0f691",
): void {
  database
    .prepare(`INSERT INTO system_cases
       (id, subject_context, subject_kind, subject_id, subject_version,
        proposal_digest, created_by_account_id, status, created_at, updated_at)
     VALUES (?, 'request', 'change', 'resource-1', '1', ?, '3d1063a4-6a8f-4d72-af2a-90c6e9594c0e', 'pending', 100, 100)`)
    .run(id, digest)
}

function insertTask(
  database: DatabaseSync,
  props: Readonly<{
    caseId?: string
    taskKey?: string
    round?: number
    requiredApprovals?: number
    requiredParticipants?: number
    negativeDecisionRule?: "any-reject" | "approval-impossible"
    delegationPolicy?: "allowed" | "forbidden"
    returnPolicy?: "allowed" | "forbidden"
  }> = {},
): void {
  database
    .prepare(`INSERT INTO system_decision_tasks
       (case_id, task_key, round, required_approvals, required_participants,
        negative_decision_rule, delegation_policy, return_policy, proposal_digest, opened_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 100)`)
    .run(
      props.caseId ?? "9055d4a0-416c-40c4-814b-0c6df2d0f691",
      props.taskKey ?? "review",
      props.round ?? 1,
      props.requiredApprovals ?? 1,
      props.requiredParticipants ?? props.requiredApprovals ?? 1,
      props.negativeDecisionRule ?? "any-reject",
      props.delegationPolicy ?? "allowed",
      props.returnPolicy ?? "allowed",
      digest,
    )
}

function insertCandidate(
  database: DatabaseSync,
  props: Readonly<{
    accountId: string
    caseId?: string
    taskKey?: string
    round?: number
    source?: "primary" | "escalation"
    eligibleFrom?: number | null
  }>,
): void {
  database
    .prepare(`INSERT INTO system_decision_task_candidates
       (case_id, task_key, round, candidate_account_id, source,
        evidence_context, evidence_kind, evidence_id, evidence_version,
        eligibility_digest, eligible_from, resolved_at)
     VALUES (?, ?, ?, ?, ?, 'authority', 'qualification', ?, '1', ?, ?, 100)`)
    .run(
      props.caseId ?? "9055d4a0-416c-40c4-814b-0c6df2d0f691",
      props.taskKey ?? "review",
      props.round ?? 1,
      props.accountId,
      props.source ?? "primary",
      `evidence-${props.accountId}`,
      evidenceDigest,
      props.eligibleFrom ?? null,
    )
}

function insertAttestation(
  database: DatabaseSync,
  props: Readonly<{
    id: string
    actorAccountId: string
    representedAccountId?: string
    delegationId?: string | null
    action?: "approve" | "reject" | "return"
    decidedAt?: number
    caseId?: string
    taskKey?: string
    round?: number
  }>,
): void {
  database
    .prepare(`INSERT INTO system_human_attestations
       (id, case_id, task_key, round, actor_account_id, represented_account_id,
        delegation_id, action, proposal_digest, comment, decided_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, ?)`)
    .run(
      props.id,
      props.caseId ?? "9055d4a0-416c-40c4-814b-0c6df2d0f691",
      props.taskKey ?? "review",
      props.round ?? 1,
      props.actorAccountId,
      props.representedAccountId ?? props.actorAccountId,
      props.delegationId ?? null,
      props.action ?? "approve",
      digest,
      props.decidedAt ?? 110,
    )
}

describe("System workflow schema", () => {
  test("Drizzle宣言とDDLのtable・column・indexを一致させ、System外FKを持たない", async () => {
    using database = await openMigratedSqlite()
    const declaredTables = Object.values(workflowTables)
      .map((table) => getTableConfig(table))
      .toSorted((left, right) => left.name.localeCompare(right.name))

    expect(declaredTables.map((table) => table.name)).toEqual([
      "system_cases",
      "system_decision_task_candidates",
      "system_decision_task_exclusions",
      "system_decision_tasks",
      "system_delegations",
      "system_execution_authorizations",
      "system_human_attestations",
    ])

    const liveIndexes = new Set(
      database
        .prepare("SELECT name FROM sqlite_master WHERE type = 'index' AND name NOT LIKE 'sqlite_%'")
        .all()
        .map((index) => index.name),
    )

    for (const table of declaredTables) {
      const columns = readColumnNames(database, table.name)
      const foreignTables = database
        .prepare(`PRAGMA foreign_key_list(${table.name})`)
        .all()
        .map((foreignKey) => foreignKey.table)

      expect(columns).toEqual(table.columns.map((column) => column.name))
      for (const foreignTable of foreignTables) {
        expect(foreignTable).toMatch(/^system_/)
      }
      expect(
        table.indexes
          .map((index) => index.config.name)
          .filter((name): name is string => typeof name === "string" && !liveIndexes.has(name)),
      ).toEqual([])
    }

    expect(database.prepare("PRAGMA foreign_key_check").all()).toEqual([])
  })

  test("自己判断とquorum未達を拒否し、十分なappend-only証明だけで承認する", async () => {
    using database = await openMigratedSqlite()
    for (const accountId of [
      "3d1063a4-6a8f-4d72-af2a-90c6e9594c0e",
      "cd94d0e3-fa4d-4f4a-9bdd-0c8920d7e370",
      "5d54bef5-3b82-48f0-b6ab-fd17d86efaae",
    ]) {
      insertAccount(database, accountId)
    }
    insertCase(database)
    insertTask(database, { requiredApprovals: 2 })
    database
      .prepare(`INSERT INTO system_decision_task_exclusions
         (case_id, task_key, round, excluded_account_id, reason)
       VALUES ('9055d4a0-416c-40c4-814b-0c6df2d0f691', 'review', 1, '3d1063a4-6a8f-4d72-af2a-90c6e9594c0e', 'creator')`)
      .run()

    expect(() =>
      insertCandidate(database, { accountId: "3d1063a4-6a8f-4d72-af2a-90c6e9594c0e" }),
    ).toThrow()
    insertCandidate(database, { accountId: "cd94d0e3-fa4d-4f4a-9bdd-0c8920d7e370" })
    insertCandidate(database, { accountId: "5d54bef5-3b82-48f0-b6ab-fd17d86efaae" })
    expect(() =>
      insertAttestation(database, {
        id: "e8a2de88-6993-4b2c-8a16-f5c965fdaf9a",
        actorAccountId: "3d1063a4-6a8f-4d72-af2a-90c6e9594c0e",
      }),
    ).toThrow()

    insertAttestation(database, {
      id: "179f4e84-128d-4195-8079-ad07689d8214",
      actorAccountId: "cd94d0e3-fa4d-4f4a-9bdd-0c8920d7e370",
    })
    expect(() =>
      database
        .prepare(`UPDATE system_decision_tasks
         SET outcome = 'approved', closed_at = 120
         WHERE case_id = '9055d4a0-416c-40c4-814b-0c6df2d0f691' AND task_key = 'review' AND round = 1`)
        .run(),
    ).toThrow()
    insertAttestation(database, {
      id: "d7d7270f-1273-4385-8785-7416603f95ab",
      actorAccountId: "5d54bef5-3b82-48f0-b6ab-fd17d86efaae",
    })
    database
      .prepare(`UPDATE system_decision_tasks
       SET outcome = 'approved', closed_at = 120
       WHERE case_id = '9055d4a0-416c-40c4-814b-0c6df2d0f691' AND task_key = 'review' AND round = 1`)
      .run()
    database
      .prepare(
        "UPDATE system_cases SET status = 'approved', updated_at = 120 WHERE id = '9055d4a0-416c-40c4-814b-0c6df2d0f691'",
      )
      .run()

    expect(() =>
      database
        .prepare(
          "UPDATE system_human_attestations SET comment = 'changed' WHERE id = '179f4e84-128d-4195-8079-ad07689d8214'",
        )
        .run(),
    ).toThrow()
    expect(() =>
      database
        .prepare(
          "DELETE FROM system_human_attestations WHERE id = '179f4e84-128d-4195-8079-ad07689d8214'",
        )
        .run(),
    ).toThrow()
    expect(
      database
        .prepare(
          "SELECT status FROM system_cases WHERE id = '9055d4a0-416c-40c4-814b-0c6df2d0f691'",
        )
        .get(),
    ).toEqual({
      status: "approved",
    })
  })

  test("合議体の参加定足数と否決成立条件をDB制約でも強制する", async () => {
    using database = await openMigratedSqlite()
    for (const accountId of [
      "3d1063a4-6a8f-4d72-af2a-90c6e9594c0e",
      "27765443-04ad-448d-886f-508bd79e0120",
      "5002cf9e-386b-4e54-9bd4-18c982cd8ffe",
      "3526979d-29e7-4a5d-a366-4c29cec4e661",
    ]) {
      insertAccount(database, accountId)
    }
    insertCase(database)
    insertTask(database, {
      requiredApprovals: 2,
      requiredParticipants: 3,
      negativeDecisionRule: "approval-impossible",
    })
    for (const accountId of [
      "27765443-04ad-448d-886f-508bd79e0120",
      "5002cf9e-386b-4e54-9bd4-18c982cd8ffe",
      "3526979d-29e7-4a5d-a366-4c29cec4e661",
    ]) {
      insertCandidate(database, { accountId })
    }

    insertAttestation(database, {
      id: "f017996c-9c91-427a-8d8f-c17cd881a98d",
      actorAccountId: "27765443-04ad-448d-886f-508bd79e0120",
    })
    insertAttestation(database, {
      id: "410fdfab-e815-4702-8e92-782d7ddd57eb",
      actorAccountId: "5002cf9e-386b-4e54-9bd4-18c982cd8ffe",
    })
    expect(() =>
      database
        .prepare(`UPDATE system_decision_tasks
         SET outcome = 'approved', closed_at = 120
         WHERE case_id = '9055d4a0-416c-40c4-814b-0c6df2d0f691' AND task_key = 'review' AND round = 1`)
        .run(),
    ).toThrow()
    insertAttestation(database, {
      id: "be3b3f5f-8db1-403e-8afc-5fbb589162ef",
      actorAccountId: "3526979d-29e7-4a5d-a366-4c29cec4e661",
      action: "reject",
    })
    database
      .prepare(`UPDATE system_decision_tasks
       SET outcome = 'approved', closed_at = 120
       WHERE case_id = '9055d4a0-416c-40c4-814b-0c6df2d0f691' AND task_key = 'review' AND round = 1`)
      .run()

    expect(
      database
        .prepare(
          "SELECT outcome FROM system_decision_tasks WHERE case_id = '9055d4a0-416c-40c4-814b-0c6df2d0f691'",
        )
        .get(),
    ).toEqual({ outcome: "approved" })
  })

  test("判断の段は、DecisionTaskEntityと同じ結果でだけ閉じられる", async () => {
    using database = await openMigratedSqlite()
    const candidateAccountIds = [
      "27765443-04ad-448d-886f-508bd79e0120",
      "5002cf9e-386b-4e54-9bd4-18c982cd8ffe",
    ]
    for (const accountId of ["3d1063a4-6a8f-4d72-af2a-90c6e9594c0e", ...candidateAccountIds]) {
      insertAccount(database, accountId)
    }
    /** データベースが受け付けた結果。試した変更は残さない。 */
    const closable = (caseId: string) =>
      ["approved", "rejected", "returned"].filter((outcome) => {
        database.exec("SAVEPOINT attempt")
        try {
          database
            .prepare(
              "UPDATE system_decision_tasks SET outcome = ?, closed_at = 120 WHERE case_id = ?",
            )
            .run(outcome, caseId)
          return true
        } catch {
          return false
        } finally {
          database.exec("ROLLBACK TO attempt; RELEASE attempt")
        }
      })

    const votes = [null, "approve", "reject", "return"] as const
    for (const negativeDecisionRule of ["any-reject", "approval-impossible"] as const) {
      for (const requiredApprovals of [1, 2]) {
        for (const actions of votes.flatMap((first) => votes.map((second) => [first, second]))) {
          const caseId = crypto.randomUUID()
          insertCase(database, caseId)
          insertTask(database, { caseId, requiredApprovals, negativeDecisionRule })
          for (const accountId of candidateAccountIds) {
            insertCandidate(database, { caseId, accountId })
          }
          let task = DecisionTaskEntity.open({
            task: {
              key: "review",
              candidates: candidateAccountIds.map((accountId) => ({
                accountId: new AccountIdValue({ value: accountId }).value,
                source: "primary",
                evidenceContext: "authority",
                evidenceKind: "qualification",
                evidenceId: "evidence",
                evidenceVersion: "1",
                eligibilityDigest: null,
                eligibleFrom: null,
                resolvedAt: new Date(100),
              })),
              excludedAccountIds: [],
              requiredApprovals,
              negativeDecisionRule,
              openedAt: new Date(100),
              dueAt: null,
            },
            round: 1,
            createdByAccountId: "3d1063a4-6a8f-4d72-af2a-90c6e9594c0e",
          })
          for (const [index, actorAccountId] of candidateAccountIds.entries()) {
            const action = actions[index]
            if (!action || task instanceof Error) {
              continue
            }
            const id = crypto.randomUUID()
            insertAttestation(database, { id, caseId, actorAccountId, action })
            task = task.attest(
              new HumanAttestationEntity({
                id,
                actorAccountId,
                representedAccountId: actorAccountId,
                delegationId: null,
                action,
                comment: null,
                decidedAt: new Date(110),
              }),
            )
          }
          if (task instanceof Error) {
            throw task
          }
          const terms = { negativeDecisionRule, requiredApprovals, actions }

          expect({ ...terms, closable: closable(caseId) }).toEqual({
            ...terms,
            closable: task.outcome === null ? [] : [task.outcome],
          })
        }
      }
    }

    const short = crypto.randomUUID()
    insertCase(database, short)
    insertTask(database, {
      caseId: short,
      requiredApprovals: 3,
      negativeDecisionRule: "approval-impossible",
    })
    insertCandidate(database, { caseId: short, accountId: candidateAccountIds[0]! })
    expect(closable(short)).toEqual([])
  })

  test("次の回が無いまま取り消した段があれば、ほかの段を承認しても案件を承認できない", async () => {
    using database = await openMigratedSqlite()
    const approver = "cd94d0e3-fa4d-4f4a-9bdd-0c8920d7e370"
    insertAccount(database, "3d1063a4-6a8f-4d72-af2a-90c6e9594c0e")
    insertAccount(database, approver)
    insertCase(database)
    insertTask(database)
    insertTask(database, { taskKey: "final" })
    insertCandidate(database, { taskKey: "final", accountId: approver })
    insertAttestation(database, {
      id: crypto.randomUUID(),
      taskKey: "final",
      actorAccountId: approver,
    })
    const close = database.prepare(
      "UPDATE system_decision_tasks SET outcome = ?, closed_at = 120 WHERE task_key = ?",
    )
    close.run("cancelled", "review")
    close.run("approved", "final")

    expect(() =>
      database.prepare("UPDATE system_cases SET status = 'approved', updated_at = 120").run(),
    ).toThrow("system case approval requires approved tasks")
  })

  test.each([
    ["無ければ", "できる", false],
    ["あれば", "できない", true],
  ] as const)(
    "取り消した回に判断が%s、次の回の承認で案件を承認%s",
    async (_votes, _result, decided) => {
      using database = await openMigratedSqlite()
      const approver = "cd94d0e3-fa4d-4f4a-9bdd-0c8920d7e370"
      insertAccount(database, "3d1063a4-6a8f-4d72-af2a-90c6e9594c0e")
      insertAccount(database, approver)
      insertCase(database)
      const decide = (round: number, action: "approve" | "reject") =>
        insertAttestation(database, {
          id: crypto.randomUUID(),
          round,
          actorAccountId: approver,
          action,
        })
      const close = database.prepare(
        "UPDATE system_decision_tasks SET outcome = ?, closed_at = 120 WHERE round = ?",
      )
      insertTask(database)
      insertCandidate(database, { accountId: approver })
      if (decided) {
        decide(1, "reject")
      }
      close.run("cancelled", 1)
      insertTask(database, { round: 2 })
      insertCandidate(database, { round: 2, accountId: approver })
      decide(2, "approve")
      close.run("approved", 2)

      const approve = () =>
        database.prepare("UPDATE system_cases SET status = 'approved', updated_at = 120").run()
      if (decided) {
        expect(approve).toThrow("system case approval requires approved tasks")
      } else {
        expect(approve().changes).toBe(1)
      }
    },
  )

  test("Taskで禁止した代理判断と差戻しを証明の保存前に拒否する", async () => {
    using database = await openMigratedSqlite()
    for (const accountId of [
      "3d1063a4-6a8f-4d72-af2a-90c6e9594c0e",
      "800004f4-f74e-455c-8f5b-7b8d0fcacb99",
      "70880624-dc0d-4666-920d-25fe6073f6d3",
    ]) {
      insertAccount(database, accountId)
    }
    insertCase(database)
    insertTask(database, { delegationPolicy: "forbidden", returnPolicy: "forbidden" })
    insertCandidate(database, { accountId: "800004f4-f74e-455c-8f5b-7b8d0fcacb99" })
    database
      .prepare(`INSERT INTO system_delegations
         (id, delegator_account_id, delegate_account_id, scope_context, scope_kind,
          scope_id, scope_version, starts_at, ends_at, created_at)
       VALUES ('60155d0b-2209-4fc6-84ce-574b18b3669d', '800004f4-f74e-455c-8f5b-7b8d0fcacb99', '70880624-dc0d-4666-920d-25fe6073f6d3', NULL, NULL, NULL, NULL, 100, 200, 100)`)
      .run()

    expect(() =>
      insertAttestation(database, {
        id: "79ea95b1-db7c-4cbd-85c5-71d4dd0f3962",
        actorAccountId: "70880624-dc0d-4666-920d-25fe6073f6d3",
        representedAccountId: "800004f4-f74e-455c-8f5b-7b8d0fcacb99",
        delegationId: "60155d0b-2209-4fc6-84ce-574b18b3669d",
      }),
    ).toThrow()
    expect(() =>
      insertAttestation(database, {
        id: "ff4b5b01-1013-48e9-8dcf-527f45fd5dc6",
        actorAccountId: "800004f4-f74e-455c-8f5b-7b8d0fcacb99",
        action: "return",
      }),
    ).toThrow()
  })

  test("時点と対象scopeが一致する委任だけを人間の判断証明として受理する", async () => {
    using database = await openMigratedSqlite()
    for (const accountId of [
      "3d1063a4-6a8f-4d72-af2a-90c6e9594c0e",
      "800004f4-f74e-455c-8f5b-7b8d0fcacb99",
      "70880624-dc0d-4666-920d-25fe6073f6d3",
    ]) {
      insertAccount(database, accountId)
    }
    insertCase(database)
    insertTask(database)
    insertCandidate(database, { accountId: "800004f4-f74e-455c-8f5b-7b8d0fcacb99" })
    database
      .prepare(`INSERT INTO system_delegations
         (id, delegator_account_id, delegate_account_id, scope_context, scope_kind,
          scope_id, scope_version, starts_at, ends_at, created_at)
       VALUES
         ('fbf75845-6da4-4232-83a1-1bf2eb7bee85', '800004f4-f74e-455c-8f5b-7b8d0fcacb99', '70880624-dc0d-4666-920d-25fe6073f6d3', 'request', 'change',
          'dbcd34b4-9c95-419a-8fc3-d992cd5566d7', '1', 100, 200, 100),
         ('6478384b-2355-44fc-841b-44e5033523c0', '800004f4-f74e-455c-8f5b-7b8d0fcacb99', '70880624-dc0d-4666-920d-25fe6073f6d3', 'request', 'change',
          'resource-1', '1', 100, 200, 100)`)
      .run()

    expect(() =>
      insertAttestation(database, {
        id: "913d3abc-038c-41b3-8547-da800c90904d",
        actorAccountId: "70880624-dc0d-4666-920d-25fe6073f6d3",
        representedAccountId: "800004f4-f74e-455c-8f5b-7b8d0fcacb99",
        delegationId: "fbf75845-6da4-4232-83a1-1bf2eb7bee85",
      }),
    ).toThrow()
    insertAttestation(database, {
      id: "450f0cfe-4197-4a3c-8b71-6837136cb370",
      actorAccountId: "70880624-dc0d-4666-920d-25fe6073f6d3",
      representedAccountId: "800004f4-f74e-455c-8f5b-7b8d0fcacb99",
      delegationId: "6478384b-2355-44fc-841b-44e5033523c0",
    })
    expect(() =>
      database
        .prepare(
          "UPDATE system_delegations SET revoked_at = 150 WHERE id = '6478384b-2355-44fc-841b-44e5033523c0'",
        )
        .run(),
    ).not.toThrow()
    expect(() =>
      database
        .prepare(
          "UPDATE system_delegations SET revoked_at = 160 WHERE id = '6478384b-2355-44fc-841b-44e5033523c0'",
        )
        .run(),
    ).toThrow()
  })

  test("Taskから除外されたAccountは、他の候補の委任を受けても判断を記録できない", async () => {
    using database = await openMigratedSqlite()
    for (const accountId of [
      "3d1063a4-6a8f-4d72-af2a-90c6e9594c0e",
      "800004f4-f74e-455c-8f5b-7b8d0fcacb99",
      "70880624-dc0d-4666-920d-25fe6073f6d3",
    ]) {
      insertAccount(database, accountId)
    }
    insertCase(database)
    insertTask(database)
    insertCandidate(database, { accountId: "800004f4-f74e-455c-8f5b-7b8d0fcacb99" })
    database
      .prepare(`INSERT INTO system_decision_task_exclusions
         (case_id, task_key, round, excluded_account_id, reason)
       VALUES ('9055d4a0-416c-40c4-814b-0c6df2d0f691', 'review', 1, '70880624-dc0d-4666-920d-25fe6073f6d3', 'policy')`)
      .run()
    database
      .prepare(`INSERT INTO system_delegations
         (id, delegator_account_id, delegate_account_id, scope_context, scope_kind,
          scope_id, scope_version, starts_at, ends_at, created_at)
       VALUES
         ('6478384b-2355-44fc-841b-44e5033523c0', '800004f4-f74e-455c-8f5b-7b8d0fcacb99', '70880624-dc0d-4666-920d-25fe6073f6d3', 'request', 'change',
          'resource-1', '1', 100, 200, 100)`)
      .run()

    expect(() =>
      insertAttestation(database, {
        id: "450f0cfe-4197-4a3c-8b71-6837136cb370",
        actorAccountId: "70880624-dc0d-4666-920d-25fe6073f6d3",
        representedAccountId: "800004f4-f74e-455c-8f5b-7b8d0fcacb99",
        delegationId: "6478384b-2355-44fc-841b-44e5033523c0",
      }),
    ).toThrow("invalid human attestation")
    insertAttestation(database, {
      id: "913d3abc-038c-41b3-8547-da800c90904d",
      actorAccountId: "800004f4-f74e-455c-8f5b-7b8d0fcacb99",
    })
  })

  test("escalation開始前の判断、証拠のない差戻し、未承認実行を拒否する", async () => {
    using database = await openMigratedSqlite()
    for (const accountId of [
      "3d1063a4-6a8f-4d72-af2a-90c6e9594c0e",
      "bb6754f0-9453-43d6-ad7a-7e3620497686",
      "41f77d26-5935-4a9b-ae22-309bbf0a232a",
    ]) {
      insertAccount(database, accountId)
    }
    insertCase(database)
    insertTask(database)
    insertCandidate(database, {
      accountId: "bb6754f0-9453-43d6-ad7a-7e3620497686",
      source: "escalation",
      eligibleFrom: 150,
    })

    expect(() =>
      insertAttestation(database, {
        id: "af839528-bb2d-482b-8a17-fcc3fe68b8a6",
        actorAccountId: "bb6754f0-9453-43d6-ad7a-7e3620497686",
        decidedAt: 149,
      }),
    ).toThrow()
    expect(() =>
      database
        .prepare(`UPDATE system_decision_tasks
         SET outcome = 'returned', closed_at = 150
         WHERE case_id = '9055d4a0-416c-40c4-814b-0c6df2d0f691' AND task_key = 'review' AND round = 1`)
        .run(),
    ).toThrow()
    expect(() =>
      database
        .prepare(`INSERT INTO system_execution_authorizations
           (id, case_id, operation_key, proposal_digest, granted_to_account_id,
            granted_at, expires_at)
         VALUES ('9d6bb95e-846d-46cd-8c1c-93e17a72d6d2', '9055d4a0-416c-40c4-814b-0c6df2d0f691', 'execute', ?, '41f77d26-5935-4a9b-ae22-309bbf0a232a', 150, 200)`)
        .run(digest),
    ).toThrow()

    insertAttestation(database, {
      id: "b03592be-4cc7-4cfd-8152-81c8d6a94c6a",
      actorAccountId: "bb6754f0-9453-43d6-ad7a-7e3620497686",
      action: "return",
      decidedAt: 150,
    })
    database
      .prepare(`UPDATE system_decision_tasks
       SET outcome = 'returned', closed_at = 150
       WHERE case_id = '9055d4a0-416c-40c4-814b-0c6df2d0f691' AND task_key = 'review' AND round = 1`)
      .run()
    database
      .prepare(
        "UPDATE system_cases SET status = 'returned', updated_at = 150 WHERE id = '9055d4a0-416c-40c4-814b-0c6df2d0f691'",
      )
      .run()
    expect(() =>
      database
        .prepare(
          "UPDATE system_cases SET status = 'approved', updated_at = 151 WHERE id = '9055d4a0-416c-40c4-814b-0c6df2d0f691'",
        )
        .run(),
    ).toThrow()
  })

  test("複数Taskの否定判断ではCase全体のrejectをreturnより優先する", async () => {
    using database = await openMigratedSqlite()
    for (const accountId of [
      "3d1063a4-6a8f-4d72-af2a-90c6e9594c0e",
      "25a0eac6-846e-4166-8577-7e0e7c071775",
      "bf3a7fda-132f-43eb-879b-589e4cd67ad7",
    ]) {
      insertAccount(database, accountId)
    }
    insertCase(database)
    insertTask(database, { taskKey: "risk-review" })
    insertTask(database, { taskKey: "content-review" })
    insertCandidate(database, {
      accountId: "25a0eac6-846e-4166-8577-7e0e7c071775",
      taskKey: "risk-review",
    })
    insertCandidate(database, {
      accountId: "bf3a7fda-132f-43eb-879b-589e4cd67ad7",
      taskKey: "content-review",
    })
    insertAttestation(database, {
      id: "f728b04b-0762-4f58-8416-0949e5d69662",
      actorAccountId: "25a0eac6-846e-4166-8577-7e0e7c071775",
      taskKey: "risk-review",
      action: "reject",
    })
    insertAttestation(database, {
      id: "ec974926-f447-4645-8f52-7d29a1787a92",
      actorAccountId: "bf3a7fda-132f-43eb-879b-589e4cd67ad7",
      taskKey: "content-review",
      action: "return",
    })
    database
      .prepare(`UPDATE system_decision_tasks
       SET outcome = 'rejected', closed_at = 120
       WHERE case_id = '9055d4a0-416c-40c4-814b-0c6df2d0f691' AND task_key = 'risk-review' AND round = 1`)
      .run()
    database
      .prepare(`UPDATE system_decision_tasks
       SET outcome = 'returned', closed_at = 120
       WHERE case_id = '9055d4a0-416c-40c4-814b-0c6df2d0f691' AND task_key = 'content-review' AND round = 1`)
      .run()

    expect(() =>
      database
        .prepare(
          "UPDATE system_cases SET status = 'returned', updated_at = 120 WHERE id = '9055d4a0-416c-40c4-814b-0c6df2d0f691'",
        )
        .run(),
    ).toThrow()
    database
      .prepare(
        "UPDATE system_cases SET status = 'rejected', updated_at = 120 WHERE id = '9055d4a0-416c-40c4-814b-0c6df2d0f691'",
      )
      .run()

    expect(
      database
        .prepare(
          "SELECT status FROM system_cases WHERE id = '9055d4a0-416c-40c4-814b-0c6df2d0f691'",
        )
        .get(),
    ).toEqual({
      status: "rejected",
    })
  })

  test("取消時にopen taskを残さず、再割当roundを取消済みroundの次だけに限定する", async () => {
    using database = await openMigratedSqlite()
    insertAccount(database, "3d1063a4-6a8f-4d72-af2a-90c6e9594c0e")
    insertCase(database)
    insertTask(database)

    expect(() =>
      database
        .prepare(
          "UPDATE system_cases SET status = 'cancelled', updated_at = 110 WHERE id = '9055d4a0-416c-40c4-814b-0c6df2d0f691'",
        )
        .run(),
    ).toThrow()
    expect(() =>
      database
        .prepare(`INSERT INTO system_decision_tasks
           (case_id, task_key, round, required_approvals, required_participants,
            negative_decision_rule, proposal_digest, opened_at)
         VALUES ('9055d4a0-416c-40c4-814b-0c6df2d0f691', 'review', 2, 1, 1, 'any-reject', ?, 110)`)
        .run(digest),
    ).toThrow()

    database
      .prepare(`UPDATE system_decision_tasks
       SET outcome = 'cancelled', closed_at = 110
       WHERE case_id = '9055d4a0-416c-40c4-814b-0c6df2d0f691' AND task_key = 'review' AND round = 1`)
      .run()
    database
      .prepare(`INSERT INTO system_decision_tasks
         (case_id, task_key, round, required_approvals, required_participants,
          negative_decision_rule, proposal_digest, opened_at)
       VALUES ('9055d4a0-416c-40c4-814b-0c6df2d0f691', 'review', 2, 1, 1, 'any-reject', ?, 110)`)
      .run(digest)
    database
      .prepare(`UPDATE system_decision_tasks
       SET outcome = 'cancelled', closed_at = 120
       WHERE case_id = '9055d4a0-416c-40c4-814b-0c6df2d0f691' AND task_key = 'review' AND round = 2`)
      .run()
    database
      .prepare(
        "UPDATE system_cases SET status = 'cancelled', updated_at = 120 WHERE id = '9055d4a0-416c-40c4-814b-0c6df2d0f691'",
      )
      .run()

    expect(
      database
        .prepare(
          "SELECT status FROM system_cases WHERE id = '9055d4a0-416c-40c4-814b-0c6df2d0f691'",
        )
        .get(),
    ).toEqual({
      status: "cancelled",
    })
  })

  test("承認digestへ発行した実行許可を期限内に一度だけ消費して実行済みにする", async () => {
    using database = await openMigratedSqlite()
    for (const accountId of [
      "3d1063a4-6a8f-4d72-af2a-90c6e9594c0e",
      "bb6754f0-9453-43d6-ad7a-7e3620497686",
      "41f77d26-5935-4a9b-ae22-309bbf0a232a",
    ]) {
      insertAccount(database, accountId)
    }
    insertCase(database)
    insertTask(database)
    insertCandidate(database, { accountId: "bb6754f0-9453-43d6-ad7a-7e3620497686" })
    insertAttestation(database, {
      id: "065b73d6-94bb-424f-8c91-d5e7b2289ec3",
      actorAccountId: "bb6754f0-9453-43d6-ad7a-7e3620497686",
    })
    database
      .prepare(`UPDATE system_decision_tasks
       SET outcome = 'approved', closed_at = 120
       WHERE case_id = '9055d4a0-416c-40c4-814b-0c6df2d0f691' AND task_key = 'review' AND round = 1`)
      .run()
    database
      .prepare(
        "UPDATE system_cases SET status = 'approved', updated_at = 120 WHERE id = '9055d4a0-416c-40c4-814b-0c6df2d0f691'",
      )
      .run()
    database
      .prepare(`INSERT INTO system_execution_authorizations
         (id, case_id, operation_key, proposal_digest, granted_to_account_id,
          granted_at, expires_at)
       VALUES ('9d6bb95e-846d-46cd-8c1c-93e17a72d6d2', '9055d4a0-416c-40c4-814b-0c6df2d0f691', 'execute', ?, '41f77d26-5935-4a9b-ae22-309bbf0a232a', 120, 200)`)
      .run(digest)

    expect(() =>
      database
        .prepare(
          "UPDATE system_execution_authorizations SET used_at = 200 WHERE id = '9d6bb95e-846d-46cd-8c1c-93e17a72d6d2'",
        )
        .run(),
    ).toThrow()
    expect(() =>
      database
        .prepare(
          "UPDATE system_cases SET status = 'executed', updated_at = 130 WHERE id = '9055d4a0-416c-40c4-814b-0c6df2d0f691'",
        )
        .run(),
    ).toThrow()
    database
      .prepare(
        "UPDATE system_execution_authorizations SET used_at = 130 WHERE id = '9d6bb95e-846d-46cd-8c1c-93e17a72d6d2'",
      )
      .run()
    expect(() =>
      database
        .prepare(
          "UPDATE system_execution_authorizations SET used_at = 140 WHERE id = '9d6bb95e-846d-46cd-8c1c-93e17a72d6d2'",
        )
        .run(),
    ).toThrow()
    database
      .prepare(
        "UPDATE system_cases SET status = 'executed', updated_at = 130 WHERE id = '9055d4a0-416c-40c4-814b-0c6df2d0f691'",
      )
      .run()

    expect(
      database
        .prepare(
          "SELECT status FROM system_cases WHERE id = '9055d4a0-416c-40c4-814b-0c6df2d0f691'",
        )
        .get(),
    ).toEqual({
      status: "executed",
    })
  })
})
