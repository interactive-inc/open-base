import { isProcedureRevisionConflict } from "@open-base/core/database/schema/approval/workflow/is-procedure-revision-conflict"
import { expect, test } from "vitest"

test("手続きの重複とトリガーによる版の競合を識別する", () => {
  for (const text of [
    "UNIQUE constraint failed: id",
    "D1_ERROR: invalid system procedure revision: SQLITE_CONSTRAINT",
  ]) {
    expect(isProcedureRevisionConflict(new Error(text))).toBe(true)
  }
})

test("他の障害やガード、包んだ原因や文字列を直接の競合として扱わない", () => {
  const message = "invalid system procedure revision"
  for (const cause of [
    null,
    message,
    { message },
    new Error("outer", { cause: new Error(message) }),
    new Error("malformed JSON"),
    new Error("bad JSON path: 'revision_conflict'"),
    new Error("FOREIGN KEY constraint failed"),
    new Error("unavailable"),
  ]) {
    expect(isProcedureRevisionConflict(cause)).toBe(false)
  }
})
