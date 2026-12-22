import { ApplicationError } from "@open-base/core/lib/errors"
import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import { createContext } from "@open-base/core/lib/database/create-context"
import { beforeAll, expect, test } from "vitest"
import { createLocalD1Database } from "@system/test/local-d1/create-local-d1-database.test-support"
import type { RevisionAccess } from "@open-base/core/lib/d1/revision-access"
import { MeetingEntity } from "@open-base/core/governance/resolution/domain/entities/meeting.entity"
import { MeetingResolutionEntity } from "@open-base/core/governance/resolution/domain/entities/meeting-resolution.entity"
import { MinutesEntity } from "@open-base/core/governance/resolution/domain/entities/minutes.entity"
import { MinutesSignatureEntity } from "@open-base/core/governance/resolution/domain/entities/minutes-signature.entity"
import {
  auditBoardMeetingOf,
  frozenOf,
  minutesOf,
  now,
  resolutionOf,
  signatureOf,
  today,
} from "@open-base/core/governance/resolution/test/resolution.test-support"
import { MeetingRepository } from "@open-base/core/governance/resolution/infrastructure/repositories/meeting.repository"
import { MeetingResolutionRepository } from "@open-base/core/governance/resolution/infrastructure/repositories/meeting-resolution.repository"
import { MinutesRepository } from "@open-base/core/governance/resolution/infrastructure/repositories/minutes.repository"
import { MinutesSignatureRepository } from "@open-base/core/governance/resolution/infrastructure/repositories/minutes-signature.repository"

const accountId = "0190000a-0000-7000-8000-000000000001"

let db: D1Database
let context: RevisionAccess

beforeAll(async () => {
  db = await createLocalD1Database()
  await db
    .prepare(
      "INSERT INTO system_accounts (id,status,token_version,created_at,updated_at) VALUES (?1,'active',0,100,100)",
    )
    .bind(accountId)
    .run()
  context = {
    guards: [],
    accountId,
    requestId: "audit-board-test",
    now,
    disclose: async () => {},
    audit: () => [],
  }
})

/** 監査役会を開催した版で保存し、保存した版を返す。 */
async function saveAuditBoard() {
  const command = auditBoardMeetingOf()
  const entity = MeetingEntity.change(null, command, { today, frozen: frozenOf(command) })
  if (entity instanceof ApplicationError) {
    throw entity
  }
  const saved = await new MeetingRepository(withRevisionAccess(createContext(db), context)).save(
    entity,
    crypto.randomUUID(),
    [],
  )
  expect(saved).toEqual({ id: command.id, revision: 1 })
  return {
    command,
    version: {
      revision: 1,
      snapshot: {
        frozen: entity.frozen,
        id: entity.id,
        expected_revision: entity.baseRevision,
        body: entity.body,
        title: entity.title,
        held_on: entity.heldOn,
        opened_at: entity.openedAt,
        closed_at: entity.closedAt,
        place: entity.place,
        online_method: entity.onlineMethod,
        chair_attendee_id: entity.chairAttendeeId,
        attendees: entity.attendees,
        agenda: entity.agenda,
        status: entity.status,
        reason: entity.reason,
      },
    },
  }
}

test("監査役会の議事録は、出席した監査役の全員の検証できた署名がそろうまでデータベースでも確定しない", async () => {
  const { command, version } = await saveAuditBoard()
  const minutes = new MinutesRepository(withRevisionAccess(createContext(db), context))
  const signatures = new MinutesSignatureRepository(withRevisionAccess(createContext(db), context))
  const results = new MeetingResolutionRepository(withRevisionAccess(createContext(db), context))
  for (const index of [0, 1]) {
    const result = MeetingResolutionEntity.change(null, resolutionOf(command, index), {
      meeting: version,
      minutesConfirmed: false,
      decidedByHuman: true,
    })
    if (result instanceof ApplicationError) {
      throw result
    }
    expect(await results.save(result, crypto.randomUUID())).toMatchObject({ revision: 1 })
  }
  const recordedResults = (await results.readLatestFor(command.id)).map((result) => ({
    agenda_item_id: result.snapshot.agenda_item_id,
    revision: result.revision,
  }))
  expect(recordedResults).toHaveLength(2)
  const draftCommand = minutesOf(command, { author_attendee_id: null })
  const draft = MinutesEntity.change(null, draftCommand, {
    meeting: version,
    resolutions: recordedResults,
    signatures: [],
    decidedByHuman: true,
  })
  if (draft instanceof ApplicationError) {
    throw draft
  }
  expect(await minutes.save(draft, crypto.randomUUID())).toEqual({ id: command.id, revision: 1 })
  const draftVersion = { revision: 1, snapshot: toMinutesRecord(draft) }

  const auditors = command.attendees.filter((attendee) => attendee.kind === "auditor")
  for (const auditor of auditors.slice(0, 2)) {
    const signature = MinutesSignatureEntity.record(signatureOf(command, auditor.id, 1), {
      minutes: draftVersion,
      meeting: version,
      now,
    })
    if (signature instanceof ApplicationError) {
      throw signature
    }
    expect(await signatures.save(signature, crypto.randomUUID())).toMatchObject({ revision: 1 })
  }

  // 報告のために出席した台帳の外の人の署名は、データベースも受け付けない。
  const reporter = command.attendees.find((attendee) => attendee.kind === "other")!
  const outsider = signatureOf(command, reporter.id, 1)
  await expect(
    db
      .prepare(
        "INSERT INTO resolution_minutes_signatures (record_id,revision,actor_account_id,request_id,idempotency_key,recorded_at,snapshot_json) VALUES (?1,1,?2,'r',?3,'t',?4)",
      )
      .bind(outsider.id, accountId, crypto.randomUUID(), JSON.stringify(outsider))
      .run(),
  ).rejects.toThrow(/resolution_signature_target_invalid/)

  // 署名が二人分だけの確定は、entityを通さずに書いてもtriggerが拒む。
  const confirmed = {
    ...toMinutesRecord(draft),
    id: command.id,
    expected_revision: 1,
    status: "confirmed",
  }
  const insertMinutes = () =>
    db
      .prepare(
        "INSERT INTO resolution_minutes_revisions (record_id,revision,actor_account_id,request_id,idempotency_key,recorded_at,snapshot_json) VALUES (?1,2,?2,'r',?3,'t',?4)",
      )
      .bind(command.id, accountId, crypto.randomUUID(), JSON.stringify(confirmed))
      .run()
  await expect(insertMinutes()).rejects.toThrow(/resolution_minutes_signatures_missing/)

  const last = MinutesSignatureEntity.record(signatureOf(command, auditors[2]!.id, 1), {
    minutes: draftVersion,
    meeting: version,
    now,
  })
  if (last instanceof ApplicationError) {
    throw last
  }
  await signatures.save(last, crypto.randomUUID())
  const recorded = await signatures.readFor(command.id)
  const entity = MinutesEntity.change(
    draftVersion,
    {
      ...draftCommand,
      original: draft.original,
      expected_revision: 1,
      status: "confirmed",
    },
    { meeting: version, resolutions: recordedResults, signatures: recorded, decidedByHuman: true },
  )
  if (entity instanceof ApplicationError) {
    throw entity
  }
  expect(await minutes.save(entity, crypto.randomUUID())).toEqual({ id: command.id, revision: 2 })
})

test("監査役会の出席者に取締役、会計参与、株主の任期は、データベースでも加えられない", async () => {
  const command = auditBoardMeetingOf()
  const director = {
    id: "0190000a-0000-7000-8000-0000000000d1",
    kind: "director",
    officer_id: "officer-31",
    method: "in_person",
  }
  const snapshot = {
    ...command,
    attendees: [...command.attendees, director],
    frozen: frozenOf({ attendees: [...command.attendees, director] as typeof command.attendees }),
  }
  await expect(
    db
      .prepare(
        "INSERT INTO resolution_meeting_revisions (record_id,revision,actor_account_id,request_id,idempotency_key,recorded_at,snapshot_json) VALUES (?1,1,?2,'r',?3,'t',?4)",
      )
      .bind(command.id, accountId, crypto.randomUUID(), JSON.stringify(snapshot))
      .run(),
  ).rejects.toThrow(/resolution_audit_board_attendee_invalid/)
})

function toMinutesRecord(value: MinutesEntity) {
  return {
    meeting_revision: value.meetingRevision,
    resolution_revisions: value.resolutionRevisions,
    corrects_revision: value.correctsRevision,
    meeting_id: value.meetingId,
    expected_revision: value.baseRevision,
    status: value.status,
    form: value.form,
    proceedings: value.proceedings,
    statements: value.statements,
    author_attendee_id: value.authorAttendeeId,
    notes: value.notes,
    original: value.original,
    correction_reason: value.correctionReason,
  }
}
