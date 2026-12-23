import { foreignKey, integer, sqliteTable, text } from "drizzle-orm/sqlite-core"
import type { CatalogStorage } from "@open-base/core/lib/d1/catalog-storage"

/**
 * 版の表に、記録ごとに最新の版を一行で持つ表を定義する。記録の識別子が主キーで、`(record_id, revision)` は版の表の
 * 行を指す。表と trigger は migration が作り、この定義は読み取りと検査の SQL を組むために使う。
 */
export function catalogHeadTable<Name extends string>(
  name: Name,
  revisions: CatalogStorage["table"],
) {
  return sqliteTable(
    name,
    {
      recordId: text("record_id").primaryKey(),
      revision: integer("revision").notNull(),
    },
    (t) => [
      foreignKey({
        columns: [t.recordId, t.revision],
        foreignColumns: [revisions.recordId, revisions.revision],
      }),
    ],
  )
}
