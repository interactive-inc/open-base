import { openMigratedSqlite } from "@tests/system/start-local-d1.test-support"
import { describe, expect, test } from "vitest"

describe("canonical Company SQL", () => {
  test("resource revisionとcommand replayをDBでもfail closedにする", async () => {
    using database = await openMigratedSqlite()
    database.exec(
      `INSERT INTO company_organizations (id, revision, created_at, updated_at)
       VALUES ('01900060-0000-7000-8000-e53d7d4223a9', 0, 1, 1)`,
    )

    expect(() =>
      database.exec(
        `INSERT INTO company_command_receipts
           (organization_id, command_id, fingerprint, expected_revision, organization_revision, recorded_at)
         VALUES ('01900060-0000-7000-8000-e53d7d4223a9', 'command:1', '${"a".repeat(64)}', 1, 2, 1)`,
      ),
    ).toThrow("company_revision_conflict")
  })

  test("保存した版の書き換えと削除をDBでもfail closedにする", async () => {
    using database = await openMigratedSqlite()
    database.exec(
      `INSERT INTO company_organizations (id, revision, created_at, updated_at)
       VALUES ('01900060-0000-7000-8000-e53d7d4223a9', 0, 1, 1);
       INSERT INTO company_resource_revisions
         (organization_id, resource_type, resource_id, revision, organization_revision,
          state, effective_from, attributes_json, command_id, actor_account_id, reason, recorded_at)
       VALUES
         ('01900060-0000-7000-8000-e53d7d4223a9', 'job', 'job:1', 1, 1, 'active', '2026-01-01',
          '{"code":"ENGINEER","officialName":"Engineer"}',
          'command:1', 'c0975461-26d2-43a1-86d2-124bd000d9c9', 'create', 1)`,
    )

    expect(() =>
      database.exec("UPDATE company_resource_revisions SET reason = 'rewritten'"),
    ).toThrow()
    expect(() => database.exec("DELETE FROM company_resource_revisions")).toThrow()
  })
})
