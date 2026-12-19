import { readSchemaSql } from "@/lib/database/schema.test-support"
import { DatabaseSync } from "node:sqlite"
import { expect, test } from "vitest"
import { getTableConfig } from "drizzle-orm/sqlite-core"
import { systemWorkItemRevisions } from "@/database/schema/operations/tasks/system-work-item"

test("work revision declarations match the indexes and unique constraint in canonical SQL", () => {
  using database = new DatabaseSync(":memory:")

  database.exec(readSchemaSql("system-work-item.sql"))
  const definition = getTableConfig(systemWorkItemRevisions)
  const indexes = database.prepare("PRAGMA index_list(system_work_item_revisions)").all()

  for (const declared of definition.indexes) {
    expect(indexes.map((index) => index.name)).toContain(declared.config.name)
  }

  const revisionColumns = ["work_item_id", "revision"]
  expect(
    definition.uniqueConstraints.map((constraint) =>
      constraint.columns.map((column) => column.name),
    ),
  ).toContainEqual(revisionColumns)
  const uniqueColumns = indexes
    .filter((index) => index.unique === 1 && index.origin === "u")
    .map((index) =>
      database
        .prepare("SELECT name FROM pragma_index_info(?) ORDER BY seqno")
        .all(index.name)
        .map((column) => column.name),
    )
  expect(uniqueColumns).toContainEqual(revisionColumns)
})
