import { describe, expect, test } from "vitest"
import { eq, sql } from "drizzle-orm"
import { QueryBuilder, integer, sqliteTable, text } from "drizzle-orm/sqlite-core"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"

const records = sqliteTable("example_records", {
  recordId: text("record_id").notNull(),
  revision: integer("revision").notNull(),
})

function capture() {
  const calls: Array<{ sql: string; params: unknown[] }> = []
  const db = {
    prepare: (query: string) => ({
      bind: (...params: unknown[]) => {
        calls.push({ sql: query, params })
        return {} as D1PreparedStatement
      },
    }),
  } as unknown as D1Database
  return { db, calls }
}

describe("toD1Statement", () => {
  test("組んだ問い合わせを列名のまま D1 の文にする", () => {
    const { db, calls } = capture()
    toD1Statement(
      db,
      new QueryBuilder()
        .select({ id: records.recordId })
        .from(records)
        .where(eq(records.revision, 2)),
    )
    expect(calls).toEqual([
      {
        sql: 'select "record_id" from "example_records" where "example_records"."revision" = ?',
        params: [2],
      },
    ])
  })

  test("sql の断片は値を順に束縛する", () => {
    const { db, calls } = capture()
    toD1Statement(
      db,
      sql`SELECT ${records.recordId} FROM ${records} WHERE ${records.revision} = ${3} OR ${"a"} = ${"b"}`,
    )
    expect(calls[0]?.params).toEqual([3, "a", "b"])
    expect(calls[0]?.sql).toBe(
      'SELECT "example_records"."record_id" FROM "example_records" WHERE "example_records"."revision" = ? OR ? = ?',
    )
  })
})
