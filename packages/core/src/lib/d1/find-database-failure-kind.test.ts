import { expect, test } from "vitest"
import { findDatabaseFailureKind } from "@open-base/core/lib/d1/find-database-failure-kind"

test.each([
  ["D1 DB is overloaded", "overloaded"],
  ["storage operation exceeded timeout which caused object to be reset", "timeout"],
  ["exceeded its memory limit", "memory_limit"],
  ["exceeded its CPU time limit", "cpu_limit"],
  ["Replica disconnected from primary", "connection_lost"],
  ["Cannot resolve D1 DB", "connection_lost"],
  ["D1 DB reset because its code was updated", "reset"],
  ["Storage caused object to be reset", "reset"],
  ["Too many API requests by single Worker invocation", "too_many_queries"],
  ["D1 query result exceeded the maximum response size", "response_too_large"],
  ["Exceeded maximum DB size", "storage_full"],
  ["Can't read from request stream because client disconnected", "client_disconnected"],
  ["SQLITE_CONSTRAINT_PRIMARYKEY", "unique_constraint"],
  ["FOREIGN KEY constraint failed", "foreign_key_constraint"],
  ["NOT NULL constraint failed", "other_constraint"],
  ["no such column", "invalid_query"],
  ["not classified", "unknown"],
] as const)("D1 の種類だけを返す　%s", (message, expected) => {
  const failed = new Error("D1_ERROR: " + message)
  expect(findDatabaseFailureKind(new Error("save_failed", { cause: failed }))).toBe(expected)
})

test("問い合わせや入力値に含まれる文言では原因を決めない", () => {
  const query = "Failed query: select ?\nparams: D1_ERROR: Network connection lost"
  expect(findDatabaseFailureKind(new Error(query))).toBe("unknown")
  const wrapped = new Error(query, { cause: new Error("UNIQUE constraint failed: items.code") })
  expect(findDatabaseFailureKind(wrapped)).toBe("unique_constraint")
  expect(findDatabaseFailureKind(new Error("SQLITE_CONSTRAINT: Network connection lost"))).toBe(
    "other_constraint",
  )
})

test("データベースの外の通信と区別し、循環した原因をたどり続けない", () => {
  const lost = new Error("Network connection lost")
  expect(findDatabaseFailureKind(lost)).toBeNull()
  expect(findDatabaseFailureKind(lost, "d1")).toBe("connection_lost")
  expect(findDatabaseFailureKind(new Error("Failed query: select ?", { cause: lost }))).toBe(
    "connection_lost",
  )
  const root = new Error("D1_ERROR")
  root.cause = new Error("wrapped", { cause: root })
  expect(findDatabaseFailureKind(root)).toBe("unknown")
  expect(findDatabaseFailureKind("D1_ERROR")).toBeNull()
  expect(findDatabaseFailureKind(undefined)).toBeNull()
})
