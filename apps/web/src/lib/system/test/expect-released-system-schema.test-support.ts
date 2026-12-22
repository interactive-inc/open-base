import { z } from "zod"
import { expect } from "vitest"
import { DatabaseSync } from "node:sqlite"

/** UUID の主キーへの作り直しで足した列と trigger。作成時の migration には無い。 */
const REBUILD_COLUMNS = new Set(["id", "legacy_id"])
const REBUILD_TRIGGER = /_(identity_update|legacy_id_insert)$/u

/**
 * 作成時に公開した migration と canonical DDL が、後の UUID の主キーへの作り直しを除いて同じ
 * table・列・index・trigger を作ることを確かめる。作り直した table は主キーの列と識別子を守る trigger
 * だけが変わり、旧来の主キーは一意な属性として残る。
 */
export function expectReleasedSystemSchema(
  props: Readonly<{
    released: ReadonlyArray<string>
    canonical: ReadonlyArray<string>
    rebuiltTables: ReadonlyArray<string>
  }>,
): void {
  const rebuilt = new Set(props.rebuiltTables)
  using released = new DatabaseSync(":memory:")
  using canonical = new DatabaseSync(":memory:")

  for (const sql of props.released) {
    released.exec(sql)
  }
  for (const sql of props.canonical) {
    canonical.exec(sql)
  }
  const shape = (database: DatabaseSync) => {
    const tables = database
      .prepare(
        "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name",
      )
      .all()
      .map((table) => z.string().parse(table.name))
    return {
      tables: Object.fromEntries(
        tables.map((table) => [
          table,
          database
            .prepare(`SELECT name, type, "notnull", dflt_value, pk FROM pragma_table_info(?)`)
            .all(table)
            .filter(
              (column) =>
                !(rebuilt.has(table) && REBUILD_COLUMNS.has(z.string().parse(column.name))),
            )
            .map((column) => (rebuilt.has(table) ? { ...column, pk: 0 } : column)),
        ]),
      ),
      objects: database
        .prepare(
          "SELECT type, name, tbl_name, sql FROM sqlite_master WHERE type IN ('index', 'trigger') AND sql IS NOT NULL ORDER BY type, name",
        )
        .all()
        .filter(
          (object) =>
            !(object.type === "trigger" && REBUILD_TRIGGER.test(z.string().parse(object.name))),
        ),
    }
  }
  expect(shape(canonical)).toEqual(shape(released))
  for (const table of rebuilt) {
    expect(
      canonical
        .prepare("SELECT name FROM sqlite_master WHERE type = 'trigger' AND tbl_name = ?")
        .all(table)
        .map((trigger) => trigger.name),
    ).toContain(`${table}_identity_update`)
  }
}
