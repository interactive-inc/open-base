import { ConflictError, NotFoundError, UnavailableError } from "@open-base/core/lib/errors"
import type { HealthRecordEntity } from "@open-base/core/safety/health/domain/entities/health-record.entity"
import type { HealthRecordValue } from "@open-base/core/safety/health/domain/values/health-record.value"
import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import { createContext } from "@open-base/core/lib/database/create-context"
import { expect, test } from "vitest"
import { attachFile } from "@tests/attach-file"
import { createLocalD1Database } from "@tests/system/create-local-d1-database.test-support"
import { RecordHealthRecord } from "@open-base/core/safety/health/application/record-health-record"
import {
  checkupOf,
  interviewOf,
  resultOf,
  roundOf,
  today,
  worker,
} from "@open-base/core/safety/health/test/health.test-support"
import { HealthAccessEventRepository } from "@open-base/core/safety/health/infrastructure/repositories/health-access-event.repository"
import { HealthRecordRepository } from "@open-base/core/safety/health/infrastructure/repositories/health-record.repository"
import { HealthErasure } from "@open-base/core/safety/health/interface/operations/health-erasure"
import { JsonSealer } from "@open-base/core/lib/crypto/json-sealer"
import { toBase64 } from "@open-base/core/lib/crypto/to-base64"

type HealthRecord = ConstructorParameters<typeof HealthRecordValue>[0]

/** 試験のたびに作る鍵の一覧。実際の鍵をリポジトリに置かない。 */
const keysOf = (...ids: number[]) =>
  JSON.stringify(
    Object.fromEntries(
      ids.map((id) => [String(id), toBase64(crypto.getRandomValues(new Uint8Array(32)))]),
    ),
  )
const SEALED = ["stress_timeline", "reason", "abnormal_finding", "opinion", "measure"]

async function setup(keys = keysOf(1)) {
  const db = await createLocalD1Database()
  const contents = JsonSealer.fromEnv(keys, "HEALTH_RECORD_KEYS")
  const accountId = crypto.randomUUID()
  await db
    .prepare(
      "INSERT INTO system_accounts(id,status,token_version,created_at,updated_at) VALUES (?,'active',0,0,0)",
    )
    .bind(accountId)
    .run()
  const attach = (file?: ReturnType<typeof checkupOf>["result"]) =>
    attachFile(db, { accountId, at: new Date("2027-04-10T00:00:00Z") }, file)
  // 架空の原本を、記録する担当者が預けた添付にする。
  await attach(checkupOf().result)
  await attach(interviewOf().result)
  await attach(resultOf().result)
  await attach(resultOf().consent.evidence)
  const audited: string[] = []
  /** 主体、資格を確かめる文、要求を持つ実行環境。Systemの監査を求められたら記録する。 */
  const c = withRevisionAccess(createContext(db), {
    guards: [],
    accountId,
    requestId: "request-1",
    now: new Date("2027-04-10T01:00:00Z"),
    disclose: async (target: string) => {
      audited.push(target)
    },
    audit: (change) => {
      audited.push(change.targetType)
      return []
    },
  })
  const handler = (scopes: HealthRecordEntity["scope"][], sealer = contents) => ({
    scopes: new Set(scopes),
    contents: sealer,
  })
  const all = handler(["checkup", "interview", "stress_check"])
  const record = (
    input: HealthRecord,
    access = all,
    key: string = crypto.randomUUID(),
    registered = true,
  ) =>
    new RecordHealthRecord(c, {
      contents: access.contents,
      recordsRepository: new HealthRecordRepository(c),
    }).execute({
      ...input,
      key,
      today,
      decidedByHuman: true,
      scopes: access.scopes,
      isEmployeeRegistered: registered,
      areWorkingTimeRecordsOwned: true,
    })
  const rows = async (sql: string, ...values: unknown[]) =>
    (
      await db
        .prepare(sql)
        .bind(...values)
        .all<Record<string, unknown>>()
    ).results
  /** 保存の期限の確認のために、domainを通さず版を書く。理由、所見、意見、措置は同じ鍵で暗号化する。 */
  const insert = async (input: HealthRecord, revision: number) => {
    const snapshot = { ...input, expected_revision: revision - 1 }
    const stored = await contents.sealRecord(
      snapshot,
      Object.keys(snapshot).filter((name) => !SEALED.includes(name)),
      { table: "health_record_revisions", id: input.id, revision },
    )
    if (stored instanceof Error) {
      throw stored
    }
    return insertRaw(input.id, revision, JSON.stringify(stored))
  }
  /** domainも暗号化も通さず、保存する値をそのまま書く。 */
  const insertRaw = (id: string, revision: number, snapshotJson: string) =>
    db
      .prepare(
        `INSERT INTO health_record_revisions(record_id,revision,actor_account_id,request_id,idempotency_key,recorded_at,snapshot_json)
        VALUES (?,?,?,?,?,?,?)`,
      )
      .bind(
        id,
        revision,
        accountId,
        "request-raw",
        crypto.randomUUID(),
        "2020-01-01T00:00:00.000Z",
        snapshotJson,
      )
      .run()
  return { c, db, accountId, attach, audited, handler, all, record, rows, insert, insertRaw }
}

test("記録と読み取りを閲覧の記録に識別子と版だけで残し、中身と原本を写さない", async () => {
  const { c, record, all, rows, audited } = await setup()
  expect(await record(checkupOf())).toEqual({ id: checkupOf().id, revision: 1 })
  const repository = new HealthRecordRepository(c)
  const listed = await repository.list({ type: "checkup", offset: 0, limit: 10 }, all)
  expect(listed).toEqual([
    expect.objectContaining({ id: checkupOf().id, employee_id: worker, kind: "periodic" }),
  ])
  expect(listed[0]).not.toHaveProperty("result")
  const read = await repository.read(checkupOf().id, all)
  if (read instanceof Error) {
    throw read
  }
  expect(read?.versions).toHaveLength(1)
  const events = await rows(
    "SELECT action, scope, subject_employee_id, records_json FROM health_access_events ORDER BY action",
  )
  expect(events.map((event) => event.action)).toEqual(["listed", "read", "recorded"])
  for (const event of events) {
    expect(event.records_json).not.toContain(checkupOf().result.sha256)
    expect(event.records_json).not.toContain(checkupOf().result.attachment_id)
  }
  // Systemの監査には残さない。
  expect(audited).toEqual([])
  expect(events.find((event) => event.action === "read")).toMatchObject({
    scope: "checkup",
    subject_employee_id: worker,
  })
})

test("受け持たない範囲の記録は一覧に出ず、読んでも無い記録と同じく null", async () => {
  const { c, record, handler } = await setup()
  await record(checkupOf())
  const other = new HealthRecordRepository(c)
  expect(await other.read(checkupOf().id, handler(["stress_check"]))).toBeNull()
  expect(
    await other.list({ type: "checkup", offset: 0, limit: 10 }, handler(["stress_check"])),
  ).toEqual([])
  expect(await other.readState(checkupOf().id, handler(["stress_check"]))).toBeNull()
})

test("同意を得た結果は取り消していない実施の記録を指し、取り消した後は記録できない", async () => {
  const { record } = await setup()
  expect(await record(resultOf())).toMatchObject({
    constructor: NotFoundError,
    code: "stress_check_round_not_found",
  })
  await record(roundOf())
  expect(
    await record(
      resultOf({
        stress_timeline: {
          ...resultOf().stress_timeline!,
          conducted_at: "2027-01-31T09:00:00.000+09:00",
        },
      }),
    ),
  ).toMatchObject({ code: "stress_check_round_not_found" })
  expect(await record(resultOf())).toEqual({ id: resultOf().id, revision: 1 })
  await record(roundOf({ expected_revision: 1, status: "voided", reason: "Entered by mistake." }))
  expect(await record(resultOf({ id: crypto.randomUUID() }))).toMatchObject({
    constructor: NotFoundError,
    code: "stress_check_round_not_found",
  })
})

test("triggerは更新、消去の行の無い削除、同意の無い結果、平文の意見と措置、項目の変更を拒否する", async () => {
  const { db, record, insert, insertRaw } = await setup()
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
  // 意見と措置を平文のまま書くことも、封筒を持たずに書くこともできない。意見の無い措置はdomainが拒否する。
  const plain = checkupOf({
    id: crypto.randomUUID(),
    measure: { decided_on: today, measures: [], reported_to_committee: false },
  })
  await expect(
    insertRaw(
      plain.id,
      1,
      JSON.stringify({
        ...plain,
        sealed: { v: 1, kid: 1, iv: "A".repeat(16), ct: "A".repeat(24) },
      }),
    ),
  ).rejects.toThrow(/health_record_plaintext_rejected/)
  const { reason: _, abnormal_finding: __, opinion: ___, measure: ____, ...unsealed } = plain
  await expect(insertRaw(plain.id, 1, JSON.stringify(unsealed))).rejects.toThrow(/CHECK/)
  await expect(insert(checkupOf({ kind: "hiring", reason: "Changed." }), 2)).rejects.toThrow(
    /health_record_content_fixed/,
  )
})

test("書き込みは読んだ版が保存の時にも最新であることを確かめ、後の方を競合にする", async () => {
  const { record } = await setup()
  await record(interviewOf())
  const next = interviewOf({ expected_revision: 1, reason: "Result attached again." })
  expect(await record(next)).toEqual({ id: next.id, revision: 2 })
  expect(await record({ ...next, reason: "Another change." })).toMatchObject({
    constructor: ConflictError,
    code: "catalog_write_conflict",
  })
})

test("暗号化した記録の再送は、従業員が名簿から消えた後も開いて比べ、保存済みの版を返す", async () => {
  const { record, all, rows } = await setup()
  const key = crypto.randomUUID()
  expect(await record(checkupOf(), all, key)).toEqual({ id: checkupOf().id, revision: 1 })
  expect(await record(checkupOf(), all, key, false)).toEqual({ id: checkupOf().id, revision: 1 })
  expect(await record(checkupOf({ abnormal_finding: false }), all, key, false)).toMatchObject({
    constructor: ConflictError,
    code: "idempotency_key_reused",
  })
  expect(await rows("SELECT count(*) AS total FROM health_record_revisions")).toEqual([
    { total: 1 },
  ])
  expect(
    await record(checkupOf({ id: crypto.randomUUID() }), all, crypto.randomUUID(), false),
  ).toMatchObject({ constructor: NotFoundError, code: "employee_not_found" })
})

test("保存の期間を過ぎた記録だけを消し、消した記録には版を足せない", async () => {
  const { c, insert, rows, record } = await setup()
  const old = checkupOf({ id: crypto.randomUUID(), recorded_on: "2020-04-01" })
  await insert(old, 1)
  await record(checkupOf())
  const erasure = new HealthErasure(c)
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
  const { c, record, rows } = await setup()
  await record(checkupOf())
  await record(roundOf())
  const events = new HealthAccessEventRepository(c)
  const checkupOnly = await events.list({ offset: 0, limit: 10 }, new Set(["checkup"]))
  expect(checkupOnly.map((event) => event.scope)).toEqual(["checkup"])
  expect(
    (await rows("SELECT action FROM health_access_events WHERE action = 'audit_read'")).length,
  ).toBe(1)
})

test("保存した版は理由、所見、意見、措置を平文で持たず、表の外の項目と封筒だけを持つ", async () => {
  const { record, rows } = await setup()
  const checkup = checkupOf({
    abnormal_finding: true,
    opinion: { heard_on: today, given_by: "physician", category: "restricted", document: null },
    measure: { decided_on: today, measures: ["hours_reduction"], reported_to_committee: true },
  })
  expect(await record(checkup)).toEqual({ id: checkup.id, revision: 1 })
  const reason = "Invented correction reason."
  expect(await record({ ...checkup, expected_revision: 1, reason })).toEqual({
    id: checkup.id,
    revision: 2,
  })
  const stored = await rows(
    "SELECT snapshot_json FROM health_record_revisions WHERE record_id = ?",
    checkup.id,
  )
  expect(stored).toHaveLength(2)
  for (const row of stored) {
    const text = String(row.snapshot_json)
    for (const secret of [
      reason,
      "restricted",
      "hours_reduction",
      "abnormal_finding",
      "opinion",
      "measure",
    ]) {
      expect(text).not.toContain(secret)
    }
    expect(JSON.parse(text).sealed).toMatchObject({ v: 1, kid: 1 })
  }
})

test("ほかの行の封筒を移した版は開けず、読み取りも書き込みも断る", async () => {
  const { c, record, all, db, accountId, attach } = await setup()
  const first = checkupOf({ abnormal_finding: true })
  const second = checkupOf({
    id: crypto.randomUUID(),
    employee_id: crypto.randomUUID(),
    result: await attach(),
  })
  await record(first)
  await record(second)
  const [source] = (
    await db
      .prepare("SELECT snapshot_json FROM health_record_revisions WHERE record_id = ?")
      .bind(first.id)
      .all<{ snapshot_json: string }>()
  ).results
  // 二つ目の記録の平文の項目に、一つ目の記録の封筒を付けた版を足す。
  const moved = {
    ...JSON.parse(
      (await db
        .prepare("SELECT snapshot_json FROM health_record_revisions WHERE record_id = ?")
        .bind(second.id)
        .first<{ snapshot_json: string }>())!.snapshot_json,
    ),
    expected_revision: 1,
    sealed: JSON.parse(source!.snapshot_json).sealed,
  }
  await db
    .prepare(
      `INSERT INTO health_record_revisions(record_id,revision,actor_account_id,request_id,idempotency_key,recorded_at,snapshot_json)
      VALUES (?,2,?,'request-raw',?,'2027-04-10T00:00:00.000Z',?)`,
    )
    .bind(second.id, accountId, crypto.randomUUID(), JSON.stringify(moved))
    .run()
  const repository = new HealthRecordRepository(c)
  const read = await repository.read(second.id, all)
  expect(read).toBeInstanceOf(Error)
  expect((read as Error & { code?: string }).code).toBe("health_record_content_unavailable")
  expect(JSON.stringify(read)).not.toContain("abnormal")
  expect(await repository.readState(second.id, all)).toBeInstanceOf(Error)
  // 動かしていない記録は読める。
  expect(await repository.read(first.id, all)).toMatchObject({ id: first.id, revision: 1 })
})

test("鍵が無いか違えば、書き込みを断り、読み取りは平文を返さず失敗を返す", async () => {
  const { c, record, handler, rows, attach } = await setup()
  const checkup = checkupOf({ abnormal_finding: true })
  await record(checkup)
  const before = await rows("SELECT count(*) AS total FROM health_access_events")
  for (const sealer of [
    JsonSealer.fromEnv(undefined, "HEALTH_RECORD_KEYS"),
    JsonSealer.fromEnv(keysOf(1), "HEALTH_RECORD_KEYS"),
    JsonSealer.fromEnv(keysOf(2), "HEALTH_RECORD_KEYS"),
  ]) {
    const repository = new HealthRecordRepository(c)
    expect(
      await repository.read(checkup.id, handler(["checkup", "interview", "stress_check"], sealer)),
    ).toBeInstanceOf(Error)
    expect(
      await record(
        { ...checkup, expected_revision: 1, reason: "Changed." },
        handler(["checkup", "interview", "stress_check"], sealer),
      ),
    ).toMatchObject({ constructor: UnavailableError, code: "health_record_content_unavailable" })
  }
  // 開けなかった読み取りは閲覧の記録に残さない。
  expect(await rows("SELECT count(*) AS total FROM health_access_events")).toEqual(before)
  // 鍵が無ければ、新しい記録も書かない。形の正しい別の鍵は今の鍵と見分けられないので、新しい記録はその鍵で書かれる。
  expect(
    await record(
      checkupOf({ id: crypto.randomUUID(), result: await attach() }),
      handler(["checkup"], JsonSealer.fromEnv(undefined, "HEALTH_RECORD_KEYS")),
    ),
  ).toMatchObject({ constructor: UnavailableError, code: "health_record_content_unavailable" })
  expect(await rows("SELECT count(*) AS total FROM health_record_revisions")).toEqual([
    { total: 1 },
  ])
})

test("鍵を替えた後も古い識別子の鍵で読め、新しい版は新しい鍵で書く", async () => {
  const old = keysOf(1)
  const { c, record, handler, rows } = await setup(old)
  const checkup = checkupOf()
  await record(checkup)
  const rotated = JsonSealer.fromEnv(
    JSON.stringify({ ...JSON.parse(old), ...JSON.parse(keysOf(2)) }),
    "HEALTH_RECORD_KEYS",
  )
  const repository = new HealthRecordRepository(c)
  expect(await repository.read(checkup.id, handler(["checkup"], rotated))).toMatchObject({
    revision: 1,
  })
  expect(
    await record(
      { ...checkup, expected_revision: 1, reason: "Rotated." },
      handler(["checkup"], rotated),
    ),
  ).toEqual({ id: checkup.id, revision: 2 })
  const kids = (
    await rows(
      "SELECT json_extract(snapshot_json, '$.sealed.kid') AS kid FROM health_record_revisions ORDER BY revision",
    )
  ).map((row) => row.kid)
  expect(kids).toEqual([1, 2])
})
