import { openMigratedSqlite } from "@tests/system/start-local-d1.test-support"
import { expect, test } from "vitest"
import { getTableConfig } from "drizzle-orm/sqlite-core"
import { taskRevisions } from "@open-base/core/database/schema/work/task"

test("work revision declarations match the indexes and unique constraint in canonical SQL", async () => {
  using database = await openMigratedSqlite()
  const definition = getTableConfig(taskRevisions)
  const indexes = database.prepare("PRAGMA index_list(task_revisions)").all()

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
        .all(String(index.name))
        .map((column) => column.name),
    )
  expect(uniqueColumns).toContainEqual(revisionColumns)
})
