import { expect, test } from "vitest"
import { openMigratedSqlite } from "@tests/system/start-local-d1.test-support"

const ACTION_ID = "3b1f0a52-6a1e-4f0b-8a37-2f9f6f1b7c01"
const EMPLOYEE_ID = "50737555-5956-4b7d-8755-4e3b9660f143"
const ANNOTATION_ID = "7c2f0a52-6a1e-4f0b-8a37-2f9f6f1b7c02"

test("人事発令は更新と削除を拒否し、同じ発令の訂正を一度だけ受け入れる", async () => {
  using database = await openMigratedSqlite()
  const insert = (id: string, kind: string, correctsActionId: string | null) =>
    database
      .prepare(
        `INSERT INTO company_personnel_actions
           (id, employee_id, kind, event_on, recorded_at, source_type, operation_id,
            payload_fingerprint, summary_json, corrects_action_id)
         VALUES (?, ?, ?, '2026-01-01', 1, 'system', ?, ?, '{}', ?)`,
      )
      .run(id, EMPLOYEE_ID, kind, id, "a".repeat(64), correctsActionId)
  insert(ACTION_ID, "initial_state", null)

  expect(() =>
    database.exec("UPDATE company_personnel_actions SET summary_json = '{\"changed\":true}'"),
  ).toThrow("company personnel actions are append only")
  expect(() => database.exec("DELETE FROM company_personnel_actions")).toThrow(
    "company personnel actions are append only",
  )
  insert("3b1f0a52-6a1e-4f0b-8a37-2f9f6f1b7c02", "employment_revised", ACTION_ID)
  expect(() =>
    insert("3b1f0a52-6a1e-4f0b-8a37-2f9f6f1b7c03", "employment_revised", ACTION_ID),
  ).toThrow("UNIQUE constraint failed: company_personnel_actions.corrects_action_id")
})

test("人事注記は不明な日付と孤立した対象も原文のまま残し、更新・削除・置換を拒否する", async () => {
  using database = await openMigratedSqlite()
  const read = () => database.prepare("SELECT * FROM company_personnel_annotations").all()
  database
    .prepare(
      `INSERT INTO company_personnel_annotations
         (id, employee_id, kind, effective_date, from_department_code, to_department_code, note, created_at)
       VALUES (?, 'orphan:source', 'unknown-kind', 'date unknown', ' OLD ', '', '  original note  ', 'original timestamp')`,
    )
    .run(ANNOTATION_ID)
  const before = read()
  expect(before).toMatchObject([
    {
      employee_id: "orphan:source",
      effective_date: "date unknown",
      from_department_code: " OLD ",
      note: "  original note  ",
      created_at: "original timestamp",
    },
  ])

  for (const sql of [
    "UPDATE company_personnel_annotations SET note = 'changed'",
    "DELETE FROM company_personnel_annotations",
    `INSERT OR REPLACE INTO company_personnel_annotations
       (id, employee_id, kind, effective_date, created_at)
     VALUES ('${ANNOTATION_ID}', 'changed', '', '', '')`,
  ]) {
    expect(() => database.exec(sql)).toThrow("company personnel annotations are immutable")
  }
  expect(read()).toEqual(before)
})
