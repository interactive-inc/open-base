import { expect, test } from "vitest"
import { parseD1ReadResult } from "./fetch-remote-d1-rows"

const query = "SELECT name FROM d1_migrations ORDER BY id"
const journal = { binding: "DB", query, allowMissingJournal: true } as const

test("初回の履歴照会だけ、標準出力と標準エラーのどちらでも表の不在を判別する", () => {
  const message = "no such table: d1_migrations: SQLITE_ERROR"
  expect(parseD1ReadResult(journal, 1, message, "")).toBeNull()
  expect(parseD1ReadResult(journal, 1, "", "no such table: main.d1_migrations")).toBeNull()
  expect(parseD1ReadResult(journal, 0, '[{"success":true,"results":[]}]', "")).toEqual([])
  expect(() => parseD1ReadResult({ binding: "DB", query }, 1, "", message)).toThrow()
  expect(() =>
    parseD1ReadResult({ ...journal, query: "SELECT name FROM sqlite_schema" }, 1, message, ""),
  ).toThrow()
  for (const other of [
    "permission denied",
    "no such table: d1_migrations_old",
    "no such table: employee",
  ]) {
    expect(() => parseD1ReadResult(journal, 1, other, "")).toThrow()
  }
  expect(() => parseD1ReadResult(journal, 0, '[{"success":false}]', "")).toThrow()
})
