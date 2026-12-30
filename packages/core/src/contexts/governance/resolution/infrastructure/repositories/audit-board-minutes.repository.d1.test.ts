import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import { createContext } from "@open-base/core/lib/database/create-context"
import { beforeAll, expect, test } from "vitest"
import { attachFile } from "@tests/attach-file"
import { createLocalD1Database } from "@tests/system/create-local-d1-database.test-support"
import type { RevisionAccess } from "@open-base/core/lib/d1/revision-access"
import { MeetingResolutionEntity } from "@open-base/core/governance/resolution/domain/entities/meeting-resolution.entity"
import { MinutesSignatureEntity } from "@open-base/core/governance/resolution/domain/entities/minutes-signature.entity"
import { MeetingResolutionValue } from "@open-base/core/governance/resolution/domain/values/meeting-resolution.value"
import { MinutesSignatureValue } from "@open-base/core/governance/resolution/domain/values/minutes-signature.value"
import {
  auditBoardMeetingOf,
  changeMeeting,
  changeMinutes,
  frozenOf,
  minutesOf,
  now,
  resolutionOf,
  saved,
  signatureOf as signatureFieldsOf,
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
  const entity = saved(changeMeeting(null, command, { today, frozen: frozenOf(command) }))
  const written = await new MeetingRepository(withRevisionAccess(createContext(db), context)).save(
    entity,
    crypto.randomUUID(),
  )
  expect(written).toEqual({ id: command.id, revision: 1 })
  return { command, version: entity }
}

test("監査役会の議事録は、出席した監査役の全員の検証できた署名がそろうまでデータベースでも確定しない", async () => {
  const { command, version } = await saveAuditBoard()
  const minutes = new MinutesRepository(withRevisionAccess(createContext(db), context))
  const signatures = new MinutesSignatureRepository(withRevisionAccess(createContext(db), context))
  const results = new MeetingResolutionRepository(withRevisionAccess(createContext(db), context))
  for (const index of [0, 1]) {
    const result = saved(
      MeetingResolutionEntity.open(new MeetingResolutionValue(resolutionOf(command, index)), {
        meeting: version,
        minutesConfirmed: false,
        decidedByHuman: true,
      }),
    )
    expect(await results.save(result, crypto.randomUUID())).toMatchObject({ revision: 1 })
  }
  const recordedResults = (await results.readLatestFor(command.id)).map((result) => ({
    agenda_item_id: result.id,
    revision: result.revision,
  }))
  expect(recordedResults).toHaveLength(2)
  // 原本と、監査役の全員が署名した一つの書類。
  const original = await attachFile(db, { accountId, at: now })
  const signed = await attachFile(db, { accountId, at: now })
  const signatureOf = (attendeeId: string) => {
    const fields = signatureFieldsOf(command, attendeeId, 1)
    return { ...fields, verification: { ...fields.verification!, ...signed } }
  }
  const draftCommand = minutesOf(command, { author_attendee_id: null, original })
  const draft = saved(
    changeMinutes(null, draftCommand, {
      meeting: version,
      resolutions: recordedResults,
      signatures: [],
      decidedByHuman: true,
    }),
  )
  expect(await minutes.save(draft, crypto.randomUUID())).toEqual({ id: command.id, revision: 1 })

  const auditors = command.attendees.filter((attendee) => attendee.kind === "auditor")
  for (const auditor of auditors.slice(0, 2)) {
    const signature = saved(
      MinutesSignatureEntity.record(new MinutesSignatureValue(signatureOf(auditor.id)), {
        minutes: draft,
        meeting: version,
        now,
      }),
    )
    expect(await signatures.save(signature, crypto.randomUUID())).toMatchObject({ revision: 1 })
  }

  // 報告のために出席した台帳の外の人の署名は、データベースも受け付けない。
  const reporter = command.attendees.find((attendee) => attendee.kind === "other")!
  const outsider = signatureOf(reporter.id)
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
    ...draft.version,
    meeting_revision: draft.meetingRevision,
    resolution_revisions: draft.resolutionRevisions,
    corrects_revision: draft.correctsRevision,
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

  const last = saved(
    MinutesSignatureEntity.record(new MinutesSignatureValue(signatureOf(auditors[2]!.id)), {
      minutes: draft,
      meeting: version,
      now,
    }),
  )
  await signatures.save(last, crypto.randomUUID())
  const recorded = await signatures.readFor(command.id)
  const entity = saved(
    changeMinutes(
      draft,
      {
        ...draftCommand,
        original: draft.version.original,
        expected_revision: 1,
        status: "confirmed",
      },
      {
        meeting: version,
        resolutions: recordedResults,
        signatures: recorded.map((signature) => signature.version),
        decidedByHuman: true,
      },
    ),
  )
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
