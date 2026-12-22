import { DatabaseSync } from "node:sqlite"
import { readdirSync, readFileSync } from "node:fs"
import { resolve } from "node:path"
import { expect, test } from "vitest"

const MIGRATIONS_ROOT = resolve(import.meta.dirname, "../../packages/core/migrations")
const TARGET = "0055_resolution_officers.sql"

function migrate(database: DatabaseSync, filter: (file: string) => boolean) {
  for (const file of readdirSync(MIGRATIONS_ROOT)
    .filter((name) => name.endsWith(".sql") && filter(name))
    .sort()) {
    database.exec(readFileSync(resolve(MIGRATIONS_ROOT, file), "utf8"))
  }
}

const id = (n: number) => `00000000-0000-4000-8000-${n.toString().padStart(12, "0")}`
const account = id(900)

function insert(database: DatabaseSync, table: string, recordId: string, snapshot: object) {
  database
    .prepare(
      `INSERT INTO ${table} (record_id, revision, actor_account_id, request_id, idempotency_key, recorded_at, snapshot_json) VALUES (?, 1, ?, 'request', ?, '2026-06-25T00:00:00Z', ?)`,
    )
    .run(recordId, account, crypto.randomUUID(), JSON.stringify(snapshot))
}

const meeting = (
  recordId: string,
  attendees: object[],
  officers: object[],
  agendaId: string = crypto.randomUUID(),
) => ({
  id: recordId,
  expected_revision: 0,
  body: "board",
  title: "Board meeting",
  held_on: "2026-06-25",
  opened_at: "10:00",
  closed_at: "11:00",
  place: "Head office",
  online_method: null,
  chair_attendee_id: null,
  attendees,
  agenda: [{ id: agendaId, number: 1, title: "Budget", kind: "resolution", proposer: null }],
  status: "held",
  reason: "Held",
  frozen: { officers, shareholders: [] },
})

test("役職の任期を指していた会議と提案を関連する記録ごと移し、株主だけの会議は残し、移した後は新しい形だけを受け付ける", () => {
  const database = new DatabaseSync(":memory:")
  migrate(database, (file) => file < TARGET)
  database.exec("PRAGMA foreign_keys = OFF")
  const legacyAttendee = {
    id: id(2),
    kind: "director",
    office_assignment_id: "appointment:1",
    method: "in_person",
  }
  insert(
    database,
    "resolution_meeting_revisions",
    id(1),
    meeting(
      id(1),
      [legacyAttendee],
      [
        {
          attendee_id: id(2),
          office_assignment_id: "appointment:1",
          office_assignment_revision: 1,
        },
      ],
      id(11),
    ),
  )
  insert(database, "resolution_item_revisions", id(11), {
    id: id(11),
    expected_revision: 0,
    agenda_item_id: id(11),
    meeting_id: id(1),
    meeting_revision: 1,
    result: "adopted",
    votes: null,
    special_interest_attendee_ids: [],
    summary: null,
    reason: "Recorded",
  })
  insert(database, "resolution_meeting_revisions", id(3), {
    ...meeting(id(3), [], []),
    body: "shareholders",
  })
  insert(database, "resolution_written_revisions", id(4), {
    id: id(4),
    expected_revision: 0,
    body: "shareholders",
    proposed_on: "2026-06-20",
    proposer: { kind: "director", office_assignment_id: "appointment:1" },
    subject: "Subject",
    content: "Content",
    targets: [{ id: id(5), kind: "shareholder", shareholder_id: id(6) }],
    auditors: [],
    status: "proposed",
    reason: "Proposed",
    frozen: {
      officers: [
        { attendee_id: "00000000-0000-4000-8000-000000000000", office_assignment_revision: 1 },
      ],
      shareholders: [{ attendee_id: id(5), shareholder_id: id(6), shareholder_revision: 1 }],
    },
    articles_revision: null,
  })

  migrate(database, (file) => file === TARGET)

  const moved = database
    .prepare(
      "SELECT source_table, record_id FROM resolution_legacy_revisions ORDER BY source_table",
    )
    .all()
  expect(moved).toEqual([
    { source_table: "resolution_item_revisions", record_id: id(11) },
    { source_table: "resolution_meeting_revisions", record_id: id(1) },
    { source_table: "resolution_written_revisions", record_id: id(4) },
  ])
  const kept = database.prepare("SELECT record_id FROM resolution_meeting_revisions").all()
  expect(kept).toEqual([{ record_id: id(3) }])
  expect(database.prepare("SELECT count(*) AS n FROM resolution_item_revisions").get()).toEqual({
    n: 0,
  })
  expect(() => database.exec("DELETE FROM resolution_legacy_revisions")).toThrow(
    /catalog_revision_retained/,
  )
  expect(() => database.exec("DELETE FROM resolution_meeting_revisions")).toThrow(
    /catalog_revision_retained/,
  )
  // 役職の任期を指す形は、移した後は受け付けない。
  expect(() =>
    insert(
      database,
      "resolution_meeting_revisions",
      id(7),
      meeting(
        id(7),
        [{ ...legacyAttendee, id: id(8) }],
        [
          {
            attendee_id: id(8),
            office_assignment_id: "appointment:1",
            office_assignment_revision: 1,
          },
        ],
      ),
    ),
  ).toThrow(/resolution_meeting_frozen_invalid/)
  const officer = {
    officer_id: "officer:1",
    officer_revision: 1,
    kind: "director",
    holder_type: "person",
    person_id: "person:1",
    employee_id: null,
    outside: true,
    starts_on: "2026-04-01",
    ended_on: null,
    representative: null,
    organization_revision: 1,
  }
  insert(
    database,
    "resolution_meeting_revisions",
    id(9),
    meeting(
      id(9),
      [{ id: id(10), kind: "director", officer_id: "officer:1", method: "in_person" }],
      [{ ...officer, attendee_id: id(10) }],
    ),
  )
  expect(database.prepare("SELECT count(*) AS n FROM resolution_meeting_revisions").get()).toEqual({
    n: 2,
  })
})
