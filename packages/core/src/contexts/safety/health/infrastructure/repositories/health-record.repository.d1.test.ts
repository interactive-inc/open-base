import { expect, test } from "vitest"
import { createLocalD1Database } from "@system/test/local-d1/create-local-d1-database.test-support"
import { recordHealthRecord } from "@open-base/core/safety/health/application/record-health-record"
import type { HealthRecord, HealthScope } from "@open-base/core/safety/health/domain/health-command"
import {
  checkupOf,
  interviewOf,
  resultOf,
  roundOf,
  today,
  worker,
} from "@open-base/core/safety/health/domain/health.test-support"
import {
  HealthAccessEventRepository,
  type HealthHandlerContext,
} from "@open-base/core/safety/health/infrastructure/repositories/health-access-event.repository"
import { HealthRecordRepository } from "@open-base/core/safety/health/infrastructure/repositories/health-record.repository"
import { openHealthErasure } from "@open-base/core/safety/health/interface/operations/open-health-erasure"

async function setup() {
  const db = await createLocalD1Database()
  const accountId = crypto.randomUUID()
  await db
    .prepare(
      "INSERT INTO system_accounts(id,status,token_version,created_at,updated_at) VALUES (?,'active',0,0,0)",
    )
    .bind(accountId)
    .run()
  const events = new HealthAccessEventRepository({ db })
  const handler = (scopes: HealthScope[]): HealthHandlerContext => ({
    db,
    guards: [],
    accountId,
    employeeId: crypto.randomUUID(),
    requestId: "request-1",
    now: new Date("2027-04-10T01:00:00Z"),
    scopes,
    record: (action, scope, subjectEmployeeId, records) =>
      events.prepare({
        accountId,
        requestId: "request-1",
        occurredAt: new Date("2027-04-10T01:00:00Z"),
        action,
        outcome: "succeeded",
        scope,
        subjectEmployeeId,
        records,
      }),
  })
  const all = handler(["checkup", "interview", "stress_check"])
  const preparation = {
    today,
    decidedByHuman: true,
    scopes: new Set<HealthScope>(["checkup", "interview", "stress_check"]),
    checkEmployee: async () => [],
    checkWorkingTime: async () => [],
  }
  const record = (input: HealthRecord, context = all) =>
    recordHealthRecord(
      { records: new HealthRecordRepository(context) },
      input,
      crypto.randomUUID(),
      preparation,
    )
  const rows = async (sql: string, ...values: unknown[]) =>
    (
      await db
        .prepare(sql)
        .bind(...values)
        .all<Record<string, unknown>>()
    ).results
  /** 保存の期限の確認のために、domainを通さず版を書く。 */
  const insert = (input: HealthRecord, revision: number) =>
    db
      .prepare(
        `INSERT INTO health_record_revisions(record_id,revision,actor_account_id,request_id,idempotency_key,recorded_at,snapshot_json)
        VALUES (?,?,?,?,?,?,?)`,
      )
      .bind(
        input.id,
        revision,
        accountId,
        "request-raw",
        crypto.randomUUID(),
        "2020-01-01T00:00:00.000Z",
        JSON.stringify({ ...input, expected_revision: revision - 1 }),
      )
      .run()
  return { db, accountId, handler, all, record, rows, insert, events }
}

test("記録と読み取りを閲覧の記録に識別子と版だけで残し、中身と原本を写さない", async () => {
  const { record, all, rows } = await setup()
  expect(await record(checkupOf())).toEqual({ id: checkupOf().id, revision: 1 })
  const repository = new HealthRecordRepository(all)
  const listed = await repository.list({ type: "checkup", offset: 0, limit: 10 })
  expect(listed).toEqual([
    expect.objectContaining({ id: checkupOf().id, employee_id: worker, kind: "periodic" }),
  ])
  expect(listed[0]).not.toHaveProperty("result")
  const read = await repository.read(checkupOf().id)
  expect(read?.versions).toHaveLength(1)
  const events = await rows(
    "SELECT action, scope, subject_employee_id, records_json FROM health_access_events ORDER BY action",
  )
  expect(events.map((event) => event.action)).toEqual(["listed", "read", "recorded"])
  for (const event of events) {
    expect(event.records_json).not.toContain(checkupOf().result.sha256)
    expect(event.records_json).not.toContain(checkupOf().result.attachment_id)
  }
  expect(events.find((event) => event.action === "read")).toMatchObject({
    scope: "checkup",
    subject_employee_id: worker,
  })
})

test("受け持たない範囲の記録は一覧に出ず、読んでも無い記録と同じく null", async () => {
  const { record, handler } = await setup()
  await record(checkupOf())
  const other = new HealthRecordRepository(handler(["stress_check"]))
  expect(await other.read(checkupOf().id)).toBeNull()
  expect(await other.list({ type: "checkup", offset: 0, limit: 10 })).toEqual([])
  expect(await other.readState(checkupOf().id)).toBeNull()
})

test("同意を得た結果は取り消していない実施の記録を指し、取り消した後は記録できない", async () => {
  const { record } = await setup()
  expect(await record(resultOf())).toBe("stress_check_round_not_found")
  await record(roundOf())
  expect(await record(resultOf())).toEqual({ id: resultOf().id, revision: 1 })
  await record(roundOf({ expected_revision: 1, status: "voided", reason: "Entered by mistake." }))
  expect(await record(resultOf({ id: crypto.randomUUID() }))).toBe("stress_check_round_not_found")
})

test("triggerは更新、消去の行の無い削除、同意の無い結果、意見の無い措置、項目の変更を拒否する", async () => {
  const { db, record, insert } = await setup()
  await record(checkupOf())
  await expect(
    db.prepare("UPDATE health_record_revisions SET request_id = 'x'").run(),
  ).rejects.toThrow(/catalog_revision_immutable/)
  await expect(db.prepare("DELETE FROM health_record_revisions").run()).rejects.toThrow(
    /catalog_revision_retained/,
  )
  await insert(roundOf(), 1)
  await expect(
    insert({ ...resultOf({ id: crypto.randomUUID() }), consent: null } as never, 1),
  ).rejects.toThrow(/CHECK/)
  await expect(
    insert(
      checkupOf({
        id: crypto.randomUUID(),
        measure: { decided_on: today, measures: [], reported_to_committee: false },
      }),
      1,
    ),
  ).rejects.toThrow(/CHECK/)
  await expect(insert(checkupOf({ kind: "hiring", reason: "Changed." }), 2)).rejects.toThrow(
    /health_record_content_fixed/,
  )
})

test("書き込みは読んだ版が保存の時にも最新であることを確かめ、後の方を競合にする", async () => {
  const { record } = await setup()
  await record(interviewOf())
  const next = interviewOf({ expected_revision: 1, reason: "Result attached again." })
  expect(await record(next)).toEqual({ id: next.id, revision: 2 })
  expect(await record({ ...next, reason: "Another change." })).toBe("catalog_write_conflict")
})

test("保存の期間を過ぎた記録だけを消し、消した記録には版を足せない", async () => {
  const { db, accountId, insert, rows, record } = await setup()
  const old = checkupOf({ id: crypto.randomUUID(), recorded_on: "2020-04-01" })
  await insert(old, 1)
  await record(checkupOf())
  const erasure = openHealthErasure({
    db,
    guards: [],
    accountId,
    requestId: "request-2",
    now: new Date("2027-04-10T02:00:00Z"),
  })
  const command = { employee_id: worker, privacy_action_id: crypto.randomUUID() }
  expect(await erasure.erase(command, { today, decidedByHuman: true })).toEqual({
    erased: 1,
    retained: 1,
    retained_until: "2032-04-10",
  })
  expect(
    await rows("SELECT record_id FROM health_record_revisions WHERE record_id = ?", old.id),
  ).toEqual([])
  expect(
    await rows(
      "SELECT record_type, retain_until, erased_on FROM health_erasures WHERE record_id = ?",
      old.id,
    ),
  ).toEqual([{ record_type: "checkup", retain_until: "2025-04-01", erased_on: today }])
  expect(
    (await rows("SELECT records_json FROM health_access_events WHERE action = 'erased'"))[0]
      ?.records_json,
  ).toContain(old.id)
  await expect(insert(old, 1)).rejects.toThrow(/health_record_content_fixed/)
  expect(await erasure.erase(command, { today, decidedByHuman: true })).toEqual({
    erased: 0,
    retained: 1,
    retained_until: "2032-04-10",
  })
})

test("triggerは保存の期間の中の記録の消去の行を拒否する", async () => {
  const { db, accountId, record } = await setup()
  await record(checkupOf())
  await expect(
    db
      .prepare(
        `INSERT INTO health_erasures(record_id,record_type,employee_id,privacy_action_id,retain_until,erased_on,actor_account_id,request_id,erased_at)
        VALUES (?,?,?,?,?,?,?,?,?)`,
      )
      .bind(
        checkupOf().id,
        "checkup",
        worker,
        crypto.randomUUID(),
        "2026-01-01",
        today,
        accountId,
        "request-3",
        "2027-04-10T00:00:00Z",
      )
      .run(),
  ).rejects.toThrow(/health_retention_not_over/)
})

test("担当者は受け持つ範囲の閲覧の記録を読み、読んだことも残る", async () => {
  const { record, all, handler, rows } = await setup()
  await record(checkupOf())
  await record(roundOf())
  const events = new HealthAccessEventRepository({ db: all.db })
  const checkupOnly = await events.list({ offset: 0, limit: 10 }, handler(["checkup"]))
  expect(checkupOnly.map((event) => event.scope)).toEqual(["checkup"])
  expect(
    (await rows("SELECT action FROM health_access_events WHERE action = 'audit_read'")).length,
  ).toBe(1)
})
