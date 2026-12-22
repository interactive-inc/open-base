import { ForbiddenError, UnavailableError } from "@open-base/core/lib/errors"
import { type HealthScope } from "@open-base/core/safety/health/lib/health-designation-rules"
import { createContext } from "@open-base/core/lib/database/create-context"
import { expect, test } from "vitest"
import { createLocalD1Database } from "@system/test/local-d1/create-local-d1-database.test-support"
import { RecordHealthRecord } from "@open-base/core/safety/health/application/record-health-record"
import { checkupOf, today } from "@open-base/core/safety/health/test/health.test-support"
import {
  HealthAccessEventRepository,
  type HealthHandlerContext,
} from "@open-base/core/safety/health/infrastructure/repositories/health-access-event.repository"
import { HealthRecordRepository } from "@open-base/core/safety/health/infrastructure/repositories/health-record.repository"
import { HealthRecordReseal } from "@open-base/core/safety/health/interface/operations/open-health-record-reseal"
import { JsonSealer, type JsonSealerPort } from "@open-base/core/lib/crypto/json-sealer"
import { toBase64 } from "@open-base/core/lib/crypto/to-base64"

/** 試験のたびに作る鍵。実際の鍵をリポジトリに置かない。 */
const keyOf = () => toBase64(crypto.getRandomValues(new Uint8Array(32)))
const NAME = "HEALTH_RECORD_KEYS"

async function setup() {
  const keys = { "1": keyOf(), "2": keyOf() }
  const sealers = {
    old: JsonSealer.fromEnv(JSON.stringify({ "1": keys["1"] }), NAME),
    rotated: JsonSealer.fromEnv(JSON.stringify(keys), NAME),
    current: JsonSealer.fromEnv(JSON.stringify({ "2": keys["2"] }), NAME),
  }
  const db = await createLocalD1Database()
  const execution = createContext(db)
  const accountId = crypto.randomUUID()
  await db
    .prepare(
      "INSERT INTO system_accounts(id,status,token_version,created_at,updated_at) VALUES (?,'active',0,0,0)",
    )
    .bind(accountId)
    .run()
  const events = new HealthAccessEventRepository(execution)
  const now = new Date("2027-04-10T01:00:00Z")
  const handler = (
    contents: JsonSealerPort,
  ): HealthHandlerContext & { contents: JsonSealerPort } => ({
    db,
    contents,
    guards: [],
    accountId,
    employeeId: crypto.randomUUID(),
    requestId: "request-1",
    now,
    scopes: ["checkup", "interview", "stress_check"] satisfies HealthScope[],
    record: (action, scope, subjectEmployeeId, records) =>
      events.prepare({
        accountId,
        requestId: "request-1",
        occurredAt: now,
        action,
        outcome: "succeeded",
        scope,
        subjectEmployeeId,
        records,
      }),
  })
  const preparation = {
    today,
    decidedByHuman: true,
    scopes: new Set<HealthScope>(["checkup", "interview", "stress_check"]),
    checkEmployee: async () => [],
    checkWorkingTime: async () => [],
  }
  const ids = [crypto.randomUUID(), crypto.randomUUID(), crypto.randomUUID()].sort()
  for (const id of ids) {
    expect(
      await new RecordHealthRecord(execution, {
        access: handler(sealers.old),
        recordsRepository: new HealthRecordRepository(execution),
        ...preparation,
      }).execute({
        ...checkupOf({ id, reason: null, abnormal_finding: true }),
        key: crypto.randomUUID(),
      }),
    ).toEqual({ id, revision: 1 })
  }
  // 二つ目の版も古い鍵で書く。
  expect(
    await new RecordHealthRecord(execution, {
      access: handler(sealers.old),
      recordsRepository: new HealthRecordRepository(execution),
      ...preparation,
    }).execute({
      ...checkupOf({ id: ids[0]!, expected_revision: 1, reason: "Invented correction." }),
      key: crypto.randomUUID(),
    }),
  ).toEqual({ id: ids[0]!, revision: 2 })
  const rows = async (sql: string, ...values: unknown[]) =>
    (
      await db
        .prepare(sql)
        .bind(...values)
        .all<Record<string, unknown>>()
    ).results
  const actor = { accountId, requestId: "reseal-1", now, decidedByHuman: true }
  return { db, execution, ids, sealers, handler, rows, actor }
}

const resealedEvents = (rows: (sql: string) => Promise<Record<string, unknown>[]>) =>
  rows(
    `SELECT actor_account_id, request_id, action, outcome, scope, subject_employee_id, records_json,
      from_key_id, to_key_id, resealed_rows FROM health_access_events WHERE action = 'resealed' ORDER BY occurred_at, id`,
  )

test("古い鍵の版を今の鍵で暗号化し直し、古い鍵を外しても読め、数が0になれば呼び直しても何も書かない", async () => {
  const { execution, ids, sealers, handler, rows, actor } = await setup()
  const reseal = new HealthRecordReseal(execution, sealers.rotated)
  expect(await reseal.count(1)).toEqual([{ table: "health_record_revisions", rows: 4 }])
  expect(await reseal.count(2)).toEqual([{ table: "health_record_revisions", rows: 0 }])
  const before = await rows(
    "SELECT record_id, revision, actor_account_id, request_id, idempotency_key, recorded_at, snapshot_json FROM health_record_revisions ORDER BY record_id, revision",
  )

  expect(await reseal.reseal({ fromKeyId: 1, limit: 3 }, actor)).toEqual({
    fromKeyId: 1,
    toKeyId: 2,
    resealed: [{ table: "health_record_revisions", rows: 3 }],
    remaining: 1,
  })
  expect(await reseal.reseal({ fromKeyId: 1, limit: 3 }, actor)).toEqual({
    fromKeyId: 1,
    toKeyId: 2,
    resealed: [{ table: "health_record_revisions", rows: 1 }],
    remaining: 0,
  })
  expect(await reseal.count(1)).toEqual([{ table: "health_record_revisions", rows: 0 }])
  expect(await reseal.count(2)).toEqual([{ table: "health_record_revisions", rows: 4 }])
  // 呼び直しても何も書かず、閲覧の記録も足さない。
  expect(await reseal.reseal({ fromKeyId: 1, limit: 3 }, actor)).toEqual({
    fromKeyId: 1,
    toKeyId: null,
    resealed: [],
    remaining: 0,
  })

  // 封筒のほかの列と平文の項目は変わらない。
  const after = await rows(
    "SELECT record_id, revision, actor_account_id, request_id, idempotency_key, recorded_at, snapshot_json FROM health_record_revisions ORDER BY record_id, revision",
  )
  expect(after.map(({ snapshot_json: _, ...row }) => row)).toEqual(
    before.map(({ snapshot_json: _, ...row }) => row),
  )
  const plainOf = (row: Record<string, unknown>) => {
    const { sealed, ...plain } = JSON.parse(row.snapshot_json as string) as {
      sealed: { kid: number }
    }
    return { plain, kid: sealed.kid }
  }
  expect(after.map((row) => plainOf(row).plain)).toEqual(before.map((row) => plainOf(row).plain))
  expect(after.map((row) => plainOf(row).kid)).toEqual([2, 2, 2, 2])

  // 古い鍵を外した一覧でも、すべての版を元の値で読める。
  const repository = new HealthRecordRepository(execution)
  const read = await repository.read(ids[0]!, handler(sealers.current))
  if (read instanceof Error || read === null) {
    throw new Error("read failed")
  }
  expect(read.versions.map((version) => version.reason)).toEqual(["Invented correction.", null])
  for (const id of ids.slice(1)) {
    expect(await repository.read(id, handler(sealers.current))).toMatchObject({ revision: 1 })
  }

  // 閲覧の記録には鍵の識別子と行の数だけが残る。同じ時刻に並ぶため、行の数の順に比べる。
  const events = (await resealedEvents(rows)).toSorted(
    (a, b) => Number(b.resealed_rows) - Number(a.resealed_rows),
  )
  expect(events).toEqual([
    {
      actor_account_id: actor.accountId,
      request_id: "reseal-1",
      action: "resealed",
      outcome: "succeeded",
      scope: null,
      subject_employee_id: null,
      records_json: "[]",
      from_key_id: 1,
      to_key_id: 2,
      resealed_rows: 3,
    },
    expect.objectContaining({ from_key_id: 1, to_key_id: 2, resealed_rows: 1 }),
  ])
})

test("暗号化し直した値が元の値と違うか、元の鍵が無ければ、何も書かず閲覧の記録も残さない", async () => {
  const { execution, sealers, rows, actor } = await setup()
  const altered: JsonSealerPort = {
    open: (envelope, binding) => sealers.rotated.open(envelope, binding),
    seal: (value, binding) =>
      sealers.rotated.seal({ ...(value as object), reason: "Altered." }, binding),
  }
  const before = await rows(
    "SELECT snapshot_json FROM health_record_revisions ORDER BY record_id, revision",
  )
  const mismatch = await new HealthRecordReseal(execution, altered).reseal(
    { fromKeyId: 1, limit: 10 },
    actor,
  )
  expect(mismatch).toBeInstanceOf(UnavailableError)
  expect((mismatch as UnavailableError).code).toBe("sealed_json_reseal_mismatch")
  const missing = await new HealthRecordReseal(execution, sealers.current).reseal(
    { fromKeyId: 1, limit: 10 },
    actor,
  )
  expect((missing as UnavailableError).code).toBe("sealed_json_key_unknown")
  const notNewer = await new HealthRecordReseal(execution, sealers.old).reseal(
    { fromKeyId: 1, limit: 10 },
    actor,
  )
  expect((notNewer as UnavailableError).code).toBe("sealed_json_key_not_newer")
  expect(
    await rows("SELECT snapshot_json FROM health_record_revisions ORDER BY record_id, revision"),
  ).toEqual(before)
  expect(await resealedEvents(rows)).toEqual([])
  // 人の本人でなければ暗号化し直さない。
  expect(
    await new HealthRecordReseal(execution, sealers.rotated).reseal(
      { fromKeyId: 1, limit: 10 },
      { ...actor, decidedByHuman: false },
    ),
  ).toMatchObject({ constructor: ForbiddenError, code: "health_human_required" })
})

test("triggerは封筒を鍵の識別子が大きい封筒へ替える更新だけを許し、ほかの列、平文の項目、鍵の識別子を下げる更新を拒否する", async () => {
  const { db, ids, sealers, rows } = await setup()
  const id = ids[1]!
  const [row] = await rows(
    "SELECT snapshot_json FROM health_record_revisions WHERE record_id = ? AND revision = 1",
    id,
  )
  const stored = JSON.parse(row!.snapshot_json as string) as Record<string, unknown> & {
    sealed: Record<string, unknown>
  }
  const binding = { table: "health_record_revisions", id, revision: 1 }
  const opened = await sealers.rotated.open(stored.sealed, binding)
  const newer = await sealers.rotated.seal(opened, binding)
  if (newer instanceof Error) {
    throw newer
  }
  const update = (sql: string, ...values: unknown[]) =>
    db
      .prepare(sql)
      .bind(...values)
      .run()
  const set = (snapshot: unknown) =>
    update(
      "UPDATE health_record_revisions SET snapshot_json = ? WHERE record_id = ? AND revision = 1",
      JSON.stringify(snapshot),
      id,
    )
  const immutable = /catalog_revision_immutable/u
  // 封筒のほかの平文の項目を変える。
  await expect(set({ ...stored, sealed: newer, recorded_on: "2027-04-11" })).rejects.toThrow(
    immutable,
  )
  // 平文の項目を足す。
  await expect(set({ ...stored, sealed: newer, reason: "Plaintext." })).rejects.toThrow(immutable)
  // 鍵の識別子が同じ封筒へ替える。
  const same = await sealers.old.seal(opened, binding)
  await expect(set({ ...stored, sealed: same })).rejects.toThrow(immutable)
  // 封筒に項目を足す。
  await expect(set({ ...stored, sealed: { ...newer, extra: 1 } })).rejects.toThrow(immutable)
  // 封筒と一緒にほかの列を変える。
  await expect(
    update(
      "UPDATE health_record_revisions SET snapshot_json = ?, recorded_at = '2030-01-01T00:00:00.000Z' WHERE record_id = ? AND revision = 1",
      JSON.stringify({ ...stored, sealed: newer }),
      id,
    ),
  ).rejects.toThrow(immutable)
  await expect(
    update(
      "UPDATE health_record_revisions SET request_id = 'other' WHERE record_id = ? AND revision = 1",
      id,
    ),
  ).rejects.toThrow(immutable)
  // 封筒の形が崩れていれば、CHECKが拒否する。
  await expect(set({ ...stored, sealed: { ...newer, iv: "short" } })).rejects.toThrow()

  // 封筒だけを大きい識別子へ替える更新は通り、元の値で開ける。
  await set({ ...stored, sealed: newer })
  const [moved] = await rows(
    "SELECT snapshot_json FROM health_record_revisions WHERE record_id = ? AND revision = 1",
    id,
  )
  const current = JSON.parse(moved!.snapshot_json as string) as { sealed: unknown }
  expect(await sealers.current.open(current.sealed, binding)).toEqual(opened)
  // 鍵の識別子を下げる向きには戻せない。
  await expect(set(stored)).rejects.toThrow(immutable)
  // 閲覧の記録は更新できないまま。
  await expect(update("UPDATE health_access_events SET request_id = 'other'")).rejects.toThrow(
    immutable,
  )
})
