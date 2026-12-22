import { ConflictError } from "@open-base/core/lib/errors"
import { repositoryFake, unitContext } from "@open-base/core/lib/database/context.test-support"
import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import { createContext } from "@open-base/core/lib/database/create-context"
import { expect, test } from "vitest"
import { createLocalD1Database } from "@system/test/local-d1/create-local-d1-database.test-support"
import { RecordAccident } from "@open-base/core/safety/accident/application/record-accident"
import { RecordAccidentReport } from "@open-base/core/safety/accident/application/record-accident-report"
import {
  accidentId,
  accidentOf,
  reportOf,
  today,
} from "@open-base/core/safety/accident/test/accident.test-support"
import { AccidentRepository } from "@open-base/core/safety/accident/infrastructure/repositories/accident.repository"
import { AccidentReportRepository } from "@open-base/core/safety/accident/infrastructure/repositories/accident-report.repository"

async function setup() {
  const db = await createLocalD1Database()
  const accountId = crypto.randomUUID()
  await db
    .prepare(
      "INSERT INTO system_accounts(id,status,token_version,created_at,updated_at) VALUES (?,'active',0,0,0)",
    )
    .bind(accountId)
    .run()
  const context = {
    db,
    guards: [],
    accountId,
    requestId: "request-1",
    now: new Date("2027-04-10T01:00:00Z"),
    disclose: async () => {},
    audit: () => [],
  }
  const accidents = new AccidentRepository(withRevisionAccess(createContext(context.db), context))
  const reports = new AccidentReportRepository(
    withRevisionAccess(createContext(context.db), context),
  )
  return { db, accidents, reports }
}

test("災害と、出した報告の日と参照を版で残し、災害で報告を絞れる", async () => {
  const { accidents, reports } = await setup()
  expect(
    await new RecordAccident(unitContext, {
      accidentsRepository: accidents,
    }).execute({
      ...accidentOf(),
      key: crypto.randomUUID(),
      today,
      isEmployeeRegistered: true,
    }),
  ).toEqual({
    id: accidentId,
    revision: 1,
  })
  expect(
    await new RecordAccidentReport(unitContext, {
      accidentsRepository: accidents,
      reportsRepository: reports,
    }).execute({
      ...reportOf(),
      key: crypto.randomUUID(),
      context: { today },
    }),
  ).toEqual({ id: reportOf().id, revision: 1 })
  const listed = await reports.list({ accidentId, history: false, offset: 0, limit: 10 })
  expect(listed).toEqual([
    expect.objectContaining({ id: reportOf().id, submitted_on: "2027-04-09" }),
  ])
  expect(
    await reports.list({ accidentId: crypto.randomUUID(), history: false, offset: 0, limit: 10 }),
  ).toEqual([])
})

test("同じ冪等キーの再送は、従業員が名簿から消えた後も同じ版を返し、内容が違えば拒否する", async () => {
  const { accidents } = await setup()
  const key = crypto.randomUUID()
  await new RecordAccident(unitContext, { accidentsRepository: accidents }).execute({
    ...accidentOf(),
    key,
    today,
    isEmployeeRegistered: true,
  })
  expect(
    await new RecordAccident(unitContext, {
      accidentsRepository: accidents,
    }).execute({
      ...accidentOf(),
      key,
      today,
      isEmployeeRegistered: false,
    }),
  ).toEqual({
    id: accidentId,
    revision: 1,
  })
  expect(
    await new RecordAccident(unitContext, {
      accidentsRepository: accidents,
    }).execute({
      ...accidentOf({ place: "Elsewhere" }),
      key,
      today,
      isEmployeeRegistered: true,
    }),
  ).toMatchObject({ constructor: ConflictError, code: "idempotency_key_reused" })
})

test("読んだ後に災害が取り消されていれば、報告の記録を残さず競合にする", async () => {
  const { accidents, reports } = await setup()
  await new RecordAccident(unitContext, { accidentsRepository: accidents }).execute({
    ...accidentOf(),
    key: crypto.randomUUID(),
    today,
    isEmployeeRegistered: true,
  })
  const stale = {
    accidentsRepository: repositoryFake(
      AccidentRepository,
      {
        readStates: async (ids: readonly string[]) => {
          const read = await accidents.readStates(ids)
          await new RecordAccident(unitContext, {
            accidentsRepository: accidents,
          }).execute({
            ...accidentOf({ expected_revision: 1, status: "voided", reason: "Entered twice." }),
            key: crypto.randomUUID(),
            today,
            isEmployeeRegistered: true,
          })
          return read
        },
      },
      accidents,
    ),
    reportsRepository: reports,
  }
  expect(
    await new RecordAccidentReport(unitContext, stale).execute({
      ...reportOf(),
      key: crypto.randomUUID(),
      context: { today },
    }),
  ).toMatchObject({ constructor: ConflictError, code: "catalog_write_conflict" })
})

test("triggerは取り消した災害を指す報告、指す災害の変更、更新と削除を拒否する", async () => {
  const { db, accidents, reports } = await setup()
  await new RecordAccident(createContext(db), {
    accidentsRepository: accidents,
  }).execute({
    ...accidentOf(),
    key: crypto.randomUUID(),
    today,
    isEmployeeRegistered: true,
  })
  await new RecordAccidentReport(createContext(db), {
    accidentsRepository: accidents,
    reportsRepository: reports,
  }).execute({
    ...reportOf(),
    key: crypto.randomUUID(),
    context: {
      today,
    },
  })
  const insert = (table: string, recordId: string, revision: number, snapshot: object) =>
    db
      .prepare(
        `INSERT INTO ${table}(record_id,revision,actor_account_id,request_id,idempotency_key,recorded_at,snapshot_json)
        SELECT ?, ?, actor_account_id, 'raw', ?, '2027-04-10T00:00:00Z', ? FROM accident_revisions LIMIT 1`,
      )
      .bind(recordId, revision, crypto.randomUUID(), JSON.stringify(snapshot))
      .run()
  await expect(
    insert("accident_report_revisions", reportOf().id, 2, {
      ...reportOf({ expected_revision: 1, accident_ids: [crypto.randomUUID()], reason: "x" }),
    }),
  ).rejects.toThrow(/catalog_revision_conflict/)
  await insert(
    "accident_revisions",
    accidentId,
    2,
    accidentOf({ expected_revision: 1, status: "voided", reason: "x" }),
  )
  const other = crypto.randomUUID()
  await expect(
    insert("accident_report_revisions", other, 1, reportOf({ id: other })),
  ).rejects.toThrow(/catalog_revision_conflict/)
  await expect(db.prepare("DELETE FROM accident_revisions").run()).rejects.toThrow(
    /catalog_revision_retained/,
  )
})
