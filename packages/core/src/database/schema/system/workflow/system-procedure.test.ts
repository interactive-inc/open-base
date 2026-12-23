import { readColumnNames } from "@open-base/core/lib/database/schema.test-support"
import { openMigratedSqlite } from "@tests/system/start-local-d1.test-support"
import { describe, expect, test } from "vitest"
import type { DatabaseSync } from "node:sqlite"
import { getTableConfig } from "drizzle-orm/sqlite-core"
import * as procedureTables from "@open-base/core/database/schema/system/workflow/system-procedure"

const digest = "a".repeat(64)

async function createDatabase(): Promise<DatabaseSync> {
  const database = await openMigratedSqlite()
  database
    .prepare(`INSERT INTO system_accounts
       (id, status, token_version, created_at, updated_at)
     VALUES ('3d1063a4-6a8f-4d72-af2a-90c6e9594c0e', 'active', 0, 100, 100)`)
    .run()

  return database
}

function insertDefinition(database: DatabaseSync): void {
  database
    .prepare(`INSERT INTO system_procedure_definitions
       (key, current_revision, status, created_at, updated_at)
     VALUES ('change', 1, 'active', 100, 100)`)
    .run()
  database
    .prepare(`INSERT INTO system_procedure_definition_revisions
       (procedure_key, revision, title, category, input_schema_json,
        decision_policy_json, created_by_account_id, created_at)
     VALUES ('change', 1, 'Change', 'operation', '{}', '{"steps":[]}', '3d1063a4-6a8f-4d72-af2a-90c6e9594c0e', 100)`)
    .run()
}

function insertProposal(database: DatabaseSync): void {
  database
    .prepare(`INSERT INTO system_proposal_series
       (id, procedure_key, created_by_account_id, created_at)
     VALUES ('27ea4b6a-6e22-49b1-8303-ea9e8c5416a9', 'change', '3d1063a4-6a8f-4d72-af2a-90c6e9594c0e', 100)`)
    .run()
  database
    .prepare(`INSERT INTO system_proposals
       (id, series_id, version, procedure_key, procedure_revision, body_json,
        digest, created_by_account_id, created_at)
     VALUES ('e42be528-73db-4ad0-86f3-1083e6a413f2', '27ea4b6a-6e22-49b1-8303-ea9e8c5416a9', 1, 'change', 1, '{"reason":"safe"}', ?, '3d1063a4-6a8f-4d72-af2a-90c6e9594c0e', 100)`)
    .run(digest)
}

describe("System procedure schema", () => {
  test("Drizzle宣言とDDLのtable・column・indexを一致させ、System外FKを持たない", async () => {
    using database = await createDatabase()
    const declaredTables = Object.values(procedureTables)
      .map((table) => getTableConfig(table))
      .toSorted((left, right) => left.name.localeCompare(right.name))

    expect(declaredTables.map((table) => table.name)).toEqual([
      "system_procedure_definition_revisions",
      "system_procedure_definitions",
      "system_procedure_numbers",
      "system_proposal_cases",
      "system_proposal_numbers",
      "system_proposal_series",
      "system_proposals",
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

  test("手続版を追記専用にし、現在版を一段ずつ進める", async () => {
    using database = await createDatabase()
    insertDefinition(database)

    expect(() =>
      database
        .prepare(
          "UPDATE system_procedure_definition_revisions SET title = 'Changed' WHERE procedure_key = 'change'",
        )
        .run(),
    ).toThrow()
    expect(() =>
      database
        .prepare(
          "UPDATE system_procedure_definitions SET current_revision = 2, updated_at = 110 WHERE key = 'change'",
        )
        .run(),
    ).toThrow()
    database
      .prepare(`INSERT INTO system_procedure_definition_revisions
         (procedure_key, revision, title, category, input_schema_json,
          decision_policy_json, created_by_account_id, created_at)
       VALUES ('change', 2, 'Change v2', 'operation', '{}', '{}', '3d1063a4-6a8f-4d72-af2a-90c6e9594c0e', 110)`)
      .run()
    database
      .prepare(
        "UPDATE system_procedure_definitions SET current_revision = 2, updated_at = 110 WHERE key = 'change'",
      )
      .run()
    expect(() =>
      database
        .prepare(
          "UPDATE system_procedure_definitions SET current_revision = 4, updated_at = 120 WHERE key = 'change'",
        )
        .run(),
    ).toThrow()

    expect(
      database.prepare("SELECT current_revision FROM system_procedure_definitions").get(),
    ).toEqual({ current_revision: 2 })
  })

  test("提案のlineageとCaseのversion・digest・作成者を変更不能に固定する", async () => {
    using database = await createDatabase()
    insertDefinition(database)
    insertProposal(database)
    database
      .prepare(`INSERT INTO system_cases
         (id, subject_context, subject_kind, subject_id, subject_version,
          proposal_digest, created_by_account_id, status, created_at, updated_at)
       VALUES ('9055d4a0-416c-40c4-814b-0c6df2d0f691', 'system', 'proposal', '27ea4b6a-6e22-49b1-8303-ea9e8c5416a9', '1', ?, '3d1063a4-6a8f-4d72-af2a-90c6e9594c0e', 'pending', 100, 100)`)
      .run(digest)
    database
      .prepare(
        "INSERT INTO system_proposal_cases (proposal_id, case_id, linked_at) VALUES ('e42be528-73db-4ad0-86f3-1083e6a413f2', '9055d4a0-416c-40c4-814b-0c6df2d0f691', 100)",
      )
      .run()

    expect(() =>
      database
        .prepare(
          "UPDATE system_proposals SET body_json = '{}' WHERE id = 'e42be528-73db-4ad0-86f3-1083e6a413f2'",
        )
        .run(),
    ).toThrow()
    expect(() =>
      database
        .prepare(`INSERT INTO system_proposals
           (id, series_id, version, procedure_key, procedure_revision, body_json,
            digest, created_by_account_id, supersedes_proposal_id, created_at)
         VALUES ('5507637c-810c-4cf0-865f-2c2433bf6b06', '27ea4b6a-6e22-49b1-8303-ea9e8c5416a9', 3, 'change', 1, '{}', ?, '3d1063a4-6a8f-4d72-af2a-90c6e9594c0e', 'e42be528-73db-4ad0-86f3-1083e6a413f2', 120)`)
        .run(digest),
    ).toThrow()
    expect(() =>
      database
        .prepare(
          "UPDATE system_proposal_cases SET linked_at = 101 WHERE proposal_id = 'e42be528-73db-4ad0-86f3-1083e6a413f2'",
        )
        .run(),
    ).toThrow()

    expect(database.prepare("PRAGMA foreign_key_check").all()).toEqual([])
  })

  test("Caseとの不一致を部分的に受理しない", async () => {
    using database = await createDatabase()
    insertDefinition(database)
    insertProposal(database)
    database
      .prepare(`INSERT INTO system_cases
         (id, subject_context, subject_kind, subject_id, subject_version,
          proposal_digest, created_by_account_id, status, created_at, updated_at)
       VALUES ('9055d4a0-416c-40c4-814b-0c6df2d0f691', 'system', 'proposal', 'wrong-series', '1', ?, '3d1063a4-6a8f-4d72-af2a-90c6e9594c0e', 'pending', 100, 100)`)
      .run(digest)

    expect(() =>
      database
        .prepare(
          "INSERT INTO system_proposal_cases (proposal_id, case_id, linked_at) VALUES ('e42be528-73db-4ad0-86f3-1083e6a413f2', '9055d4a0-416c-40c4-814b-0c6df2d0f691', 100)",
        )
        .run(),
    ).toThrow()
  })
})

test("record preservation Case requires the exact operation, subject and body version", async () => {
  for (const scenario of ["allowed", "operation", "record", "version", "missing", "kind"]) {
    using database = await createDatabase()

    insertDefinition(database)
    database
      .prepare(
        "INSERT INTO system_proposal_series(id,procedure_key,created_by_account_id,created_at) VALUES ('27ea4b6a-6e22-49b1-8303-ea9e8c5416a9','change','3d1063a4-6a8f-4d72-af2a-90c6e9594c0e',100)",
      )
      .run()
    const body =
      scenario === "missing"
        ? {}
        : {
            operation: scenario === "operation" ? "other" : "system.record.preserve",
            version: scenario === "version" ? 2 : 1,
            recordId: scenario === "record" ? "other" : "record-1",
          }
    database
      .prepare(
        `INSERT INTO system_proposals(id,series_id,version,procedure_key,procedure_revision,body_json,digest,created_by_account_id,created_at) VALUES ('e42be528-73db-4ad0-86f3-1083e6a413f2','27ea4b6a-6e22-49b1-8303-ea9e8c5416a9',1,'change',1,?,?,'3d1063a4-6a8f-4d72-af2a-90c6e9594c0e',100)`,
      )
      .run(JSON.stringify(body), digest)
    database
      .prepare(
        `INSERT INTO system_cases(id,subject_context,subject_kind,subject_id,subject_version,proposal_digest,created_by_account_id,status,created_at,updated_at) VALUES ('9055d4a0-416c-40c4-814b-0c6df2d0f691','system',?,'record-1','1',?,'3d1063a4-6a8f-4d72-af2a-90c6e9594c0e','pending',100,100)`,
      )
      .run(scenario === "kind" ? "other" : "record-preservation", digest)
    const link = () =>
      database
        .prepare(
          "INSERT INTO system_proposal_cases(proposal_id,case_id,linked_at) VALUES ('e42be528-73db-4ad0-86f3-1083e6a413f2','9055d4a0-416c-40c4-814b-0c6df2d0f691',100)",
        )
        .run()
    if (scenario === "allowed") {
      expect(link).not.toThrow()
    } else {
      expect(link).toThrow()
    }
  }
})
