import { ConflictError } from "@open-base/core/lib/errors"
import { repositoryFake, unitContext } from "@open-base/core/lib/database/context.test-support"
import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import { createContext } from "@open-base/core/lib/database/create-context"
import { expect, test } from "vitest"
import { createLocalD1Database } from "@system/test/local-d1/create-local-d1-database.test-support"
import { RecordCommittee } from "@open-base/core/safety/committee/application/record-committee"
import { RecordCommitteeMeeting } from "@open-base/core/safety/committee/application/record-committee-meeting"
import {
  committeeId,
  committeeOf,
  meetingOf,
  today,
} from "@open-base/core/safety/committee/test/committee.test-support"
import { CommitteeRepository } from "@open-base/core/safety/committee/infrastructure/repositories/committee.repository"
import { CommitteeMeetingRepository } from "@open-base/core/safety/committee/infrastructure/repositories/committee-meeting.repository"

async function setup() {
  const db = await createLocalD1Database()
  const accountId = crypto.randomUUID()
  await db
    .prepare(
      "INSERT INTO system_accounts(id,status,token_version,created_at,updated_at) VALUES (?,'active',0,0,0)",
    )
    .bind(accountId)
    .run()
  const disclosed: string[] = []
  const context = {
    db,
    guards: [],
    accountId,
    requestId: "request-1",
    now: new Date("2027-04-10T01:00:00Z"),
    disclose: async (target: string) => {
      disclosed.push(target)
    },
    audit: () => [],
  }
  const committees = new CommitteeRepository(withRevisionAccess(createContext(context.db), context))
  const meetings = new CommitteeMeetingRepository(
    withRevisionAccess(createContext(context.db), context),
  )
  const checkEmployees = async () => []
  return { db, committees, meetings, disclosed, checkEmployees }
}

test("委員会と開催の記録を版で残し、一覧の読み取りを監査に渡す", async () => {
  const { committees, meetings, disclosed, checkEmployees } = await setup()
  expect(
    await new RecordCommittee(unitContext, {
      committeesRepository: committees,
      checkEmployees,
    }).execute({
      ...committeeOf(),
      key: crypto.randomUUID(),
    }),
  ).toEqual({ id: committeeId, revision: 1 })
  expect(
    await new RecordCommitteeMeeting(unitContext, {
      committeesRepository: committees,
      meetingsRepository: meetings,
    }).execute({
      ...meetingOf(),
      key: crypto.randomUUID(),
      context: {
        today,
      },
    }),
  ).toEqual({ id: meetingOf().id, revision: 1 })
  const listed = await meetings.list({ committeeId, history: false, offset: 0, limit: 10 })
  expect(listed).toEqual([expect.objectContaining({ id: meetingOf().id, held_on: "2027-04-08" })])
  expect(disclosed).toEqual(["committee_meeting"])
})

test("読んだ委員会の版が保存の前に変わっていれば、開催の記録を取り消して競合にする", async () => {
  const { committees, meetings, checkEmployees } = await setup()
  await new RecordCommittee(unitContext, {
    committeesRepository: committees,
    checkEmployees,
  }).execute({
    ...committeeOf(),
    key: crypto.randomUUID(),
  })
  const stale = {
    committeesRepository: repositoryFake(
      CommitteeRepository,
      { requireRevision: (id: string) => committees.requireRevision(id, 0) },
      committees,
    ),
    meetingsRepository: meetings,
  }
  expect(
    await new RecordCommitteeMeeting(unitContext, stale).execute({
      ...meetingOf(),
      key: crypto.randomUUID(),
      context: { today },
    }),
  ).toMatchObject({ constructor: ConflictError, code: "reference_unavailable" })
})

test("triggerは議長の無い構成、解散した委員会への開催、更新と削除を拒否する", async () => {
  const { db, committees, checkEmployees } = await setup()
  await new RecordCommittee(createContext(db), {
    committeesRepository: committees,
    checkEmployees,
  }).execute({
    ...committeeOf(),
    key: crypto.randomUUID(),
  })
  const insert = (table: string, recordId: string, revision: number, snapshot: object) =>
    db
      .prepare(
        `INSERT INTO ${table}(record_id,revision,actor_account_id,request_id,idempotency_key,recorded_at,snapshot_json)
        SELECT ?, ?, actor_account_id, 'raw', ?, '2027-04-10T00:00:00Z', ? FROM committee_revisions LIMIT 1`,
      )
      .bind(recordId, revision, crypto.randomUUID(), JSON.stringify(snapshot))
      .run()
  const other = crypto.randomUUID()
  await expect(
    insert("committee_revisions", other, 1, {
      ...committeeOf({ id: other }),
      members: [{ employee_id: crypto.randomUUID(), seat: "other", recommended: false }],
    }),
  ).rejects.toThrow(/committee_members_invalid/)
  await insert("committee_revisions", committeeId, 2, {
    ...committeeOf({ expected_revision: 1, status: "dissolved", reason: "Merged." }),
  })
  await expect(
    insert("committee_meeting_revisions", meetingOf().id, 1, meetingOf()),
  ).rejects.toThrow(/catalog_revision_conflict/)
  await expect(db.prepare("UPDATE committee_revisions SET request_id = 'x'").run()).rejects.toThrow(
    /catalog_revision_immutable/,
  )
  await expect(db.prepare("DELETE FROM committee_revisions").run()).rejects.toThrow(
    /catalog_revision_retained/,
  )
})
