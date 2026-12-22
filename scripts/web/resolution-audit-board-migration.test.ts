import { DatabaseSync } from "node:sqlite"
import { readdirSync, readFileSync } from "node:fs"
import { resolve } from "node:path"
import { expect, test } from "vitest"

const MIGRATIONS_ROOT = resolve(import.meta.dirname, "../../packages/core/migrations")
const TARGET = "0058_resolution_audit_boards.sql"

function migrate(database: DatabaseSync, filter: (file: string) => boolean) {
  for (const file of readdirSync(MIGRATIONS_ROOT)
    .filter((name) => name.endsWith(".sql") && filter(name))
    .sort()) {
    database.exec(readFileSync(resolve(MIGRATIONS_ROOT, file), "utf8"))
  }
}

const id = (n: number) => `00000000-0000-4000-8000-${n.toString().padStart(12, "0")}`
const account = id(900)

function insert(
  database: DatabaseSync,
  table: string,
  recordId: string,
  snapshot: object,
  revision = 1,
) {
  database
    .prepare(
      `INSERT INTO ${table} (record_id, revision, actor_account_id, request_id, idempotency_key, recorded_at, snapshot_json) VALUES (?, ?, ?, 'request', ?, '2027-06-25T00:00:00Z', ?)`,
    )
    .run(recordId, revision, account, crypto.randomUUID(), JSON.stringify(snapshot))
}

const officer = (attendeeId: string, officerId: string, kind: string) => ({
  attendee_id: attendeeId,
  officer_id: officerId,
  officer_revision: 1,
  kind,
  holder_type: "person",
  person_id: `person:${officerId}`,
  employee_id: null,
  outside: false,
  starts_on: "2026-04-01",
  ended_on: null,
  representative: null,
  organization_revision: 1,
})

const meeting = (
  recordId: string,
  body: string,
  attendees: Array<{ id: string; kind: string; officer_id?: string }>,
  agendaId: string,
) => ({
  id: recordId,
  expected_revision: 0,
  body,
  title: "Meeting",
  held_on: "2027-06-25",
  opened_at: "10:00",
  closed_at: "11:00",
  place: "Head office",
  online_method: null,
  chair_attendee_id: null,
  attendees: attendees.map((attendee) => ({ ...attendee, method: "in_person" })),
  agenda: [{ id: agendaId, number: 1, title: "Audit policy", kind: "resolution", proposer: null }],
  status: "held",
  reason: "Held",
  frozen: {
    officers: attendees.flatMap((attendee) =>
      attendee.officer_id ? [officer(attendee.id, attendee.officer_id, attendee.kind)] : [],
    ),
    shareholders: [],
  },
})

const result = (agendaId: string, meetingId: string) => ({
  id: agendaId,
  expected_revision: 0,
  agenda_item_id: agendaId,
  meeting_id: meetingId,
  meeting_revision: 1,
  result: "adopted",
  votes: null,
  special_interest_attendee_ids: [],
  summary: null,
  reason: "Recorded",
})

test("会議の版の表を作り直しても記録した会議を残し、triggerを戻し、監査役会は監査役と台帳の外の出席者だけを受け付ける", () => {
  const database = new DatabaseSync(":memory:")
  migrate(database, (file) => file < TARGET)
  database.exec("PRAGMA foreign_keys = OFF")
  const board = meeting(
    id(1),
    "board",
    [
      { id: id(2), kind: "director", officer_id: "officer:1" },
      { id: id(3), kind: "auditor", officer_id: "officer:2" },
    ],
    id(11),
  )
  insert(database, "resolution_meeting_revisions", id(1), board)
  insert(database, "resolution_item_revisions", id(11), result(id(11), id(1)))
  expect(() =>
    insert(
      database,
      "resolution_meeting_revisions",
      id(4),
      meeting(
        id(4),
        "audit_board",
        [{ id: id(5), kind: "auditor", officer_id: "officer:3" }],
        id(12),
      ),
    ),
  ).toThrow(/CHECK constraint failed/)

  migrate(database, (file) => file === TARGET)

  expect(
    database
      .prepare("SELECT record_id, revision, snapshot_json FROM resolution_meeting_revisions")
      .all(),
  ).toEqual([{ record_id: id(1), revision: 1, snapshot_json: JSON.stringify(board) }])
  expect(() => database.exec("DELETE FROM resolution_meeting_revisions")).toThrow(
    /catalog_revision_retained/,
  )
  expect(() => database.exec("UPDATE resolution_meeting_revisions SET request_id = 'x'")).toThrow(
    /catalog_revision_immutable/,
  )
  // 会議体は版をまたいで変えない。
  expect(() =>
    insert(
      database,
      "resolution_meeting_revisions",
      id(1),
      { ...board, expected_revision: 1, body: "audit_board" },
      2,
    ),
  ).toThrow(/resolution_meeting_fixed|resolution_audit_board_attendee_invalid/)

  const audit = meeting(
    id(4),
    "audit_board",
    [
      { id: id(5), kind: "auditor", officer_id: "officer:3" },
      { id: id(6), kind: "auditor", officer_id: "officer:4" },
    ],
    id(12),
  )
  insert(database, "resolution_meeting_revisions", id(4), audit)
  // 結果の記録は、作り直した表の会議の版を指して確かめる。
  insert(database, "resolution_item_revisions", id(12), result(id(12), id(4)))
  expect(() =>
    insert(database, "resolution_item_revisions", id(13), result(id(13), id(4))),
  ).toThrow(/resolution_agenda_item_not_found/)
  expect(() =>
    insert(
      database,
      "resolution_meeting_revisions",
      id(7),
      meeting(
        id(7),
        "audit_board",
        [
          { id: id(8), kind: "auditor", officer_id: "officer:5" },
          { id: id(9), kind: "director", officer_id: "officer:6" },
        ],
        id(14),
      ),
    ),
  ).toThrow(/resolution_audit_board_attendee_invalid/)
})
