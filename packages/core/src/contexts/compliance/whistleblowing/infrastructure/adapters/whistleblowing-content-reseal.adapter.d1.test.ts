import { createContext } from "@open-base/core/lib/database/create-context"
import { expect, test } from "vitest"
import { createLocalD1Database } from "@system/test/local-d1/create-local-d1-database.test-support"
import { WhistleblowingContentReseal } from "@open-base/core/compliance/whistleblowing/interface/operations/open-whistleblowing-content-reseal"
import { JsonSealer, type JsonSealerPort } from "@open-base/core/lib/crypto/json-sealer"
import { openRecord } from "@open-base/core/lib/crypto/open-record"
import { sealRecord } from "@open-base/core/lib/crypto/seal-record"
import { toBase64 } from "@open-base/core/lib/crypto/to-base64"
import { UnavailableError } from "@open-base/core/lib/errors"

/** 試験のたびに作る鍵。実際の鍵をリポジトリに置かない。 */
const keyOf = () => toBase64(crypto.getRandomValues(new Uint8Array(32)))
const NAME = "WHISTLEBLOWING_CONTENT_KEYS"
const DAY = "2027-04-10"

/** 封筒を持つ表と、暗号文を結び付けた行の識別子と版を読む問い合わせ。 */
const TABLES = [
  ["whistleblowing_reports", "content_json", "id", "0"],
  ["whistleblowing_reporter_messages", "content_json", "report_id", "sequence"],
  ["whistleblowing_report_revisions", "snapshot_json", "record_id", "revision"],
  ["whistleblowing_entries", "snapshot_json", "record_id", "revision"],
  ["whistleblowing_exclusion_revisions", "snapshot_json", "record_id", "revision"],
] as const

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
  const seal = async (
    value: Record<string, unknown>,
    plain: string[],
    table: string,
    id: string,
    revision: number,
  ) => {
    const stored = await sealRecord(sealers.old, value, plain, { table, id, revision })
    if (stored instanceof Error) {
      throw stored
    }
    return JSON.stringify(stored)
  }
  const run = (sql: string, ...values: unknown[]) =>
    db
      .prepare(sql)
      .bind(...values)
      .run()
  const revisionRow = (table: string, id: string, revision: number, snapshot: string) =>
    run(
      `INSERT INTO ${table} (record_id, revision, actor_account_id, request_id, idempotency_key, recorded_at, snapshot_json)
        VALUES (?, ?, ?, 'request-raw', ?, '2027-04-10T00:00:00.000Z', ?)`,
      id,
      revision,
      accountId,
      crypto.randomUUID(),
      snapshot,
    )
  const reportIds = [crypto.randomUUID(), crypto.randomUUID()]
  for (const [index, reportId] of reportIds.entries()) {
    await run(
      "INSERT INTO whistleblowing_reports (id, received_on, follow_up_code_sha256, content_json) VALUES (?, ?, ?, ?)",
      reportId,
      DAY,
      String(index).repeat(64),
      await seal(
        {
          kind: "public_interest",
          identity_type: "anonymous",
          identity: { type: "anonymous" },
          subject: `Invented subject ${index}`,
          body: "An invented account.",
        },
        ["kind", "identity_type"],
        "whistleblowing_reports",
        reportId,
        0,
      ),
    )
    await run(
      "INSERT INTO whistleblowing_reporter_messages (report_id, sequence, received_on, content_json) VALUES (?, 1, ?, ?)",
      reportId,
      DAY,
      await seal(
        { message: "An invented follow-up.", personnel_action_ids: [] },
        [],
        "whistleblowing_reporter_messages",
        reportId,
        1,
      ),
    )
  }
  const [reportId] = reportIds as [string, string]
  await revisionRow(
    "whistleblowing_report_revisions",
    reportId,
    1,
    await seal(
      {
        id: reportId,
        expected_revision: 0,
        status: "investigating",
        outcome: null,
        reason: "Invented reason.",
      },
      ["id", "expected_revision", "status", "outcome"],
      "whistleblowing_report_revisions",
      reportId,
      1,
    ),
  )
  const entryId = crypto.randomUUID()
  await revisionRow(
    "whistleblowing_entries",
    entryId,
    1,
    await seal(
      {
        id: entryId,
        expected_revision: 0,
        report_id: reportId,
        kind: "investigation",
        occurred_on: DAY,
        corrects_id: null,
        body: "An invented investigation note.",
      },
      ["id", "expected_revision", "report_id", "kind", "occurred_on", "corrects_id"],
      "whistleblowing_entries",
      entryId,
      1,
    ),
  )
  const exclusionId = crypto.randomUUID()
  await revisionRow(
    "whistleblowing_exclusion_revisions",
    exclusionId,
    1,
    await seal(
      {
        id: exclusionId,
        expected_revision: 0,
        report_id: reportId,
        employee_id: crypto.randomUUID(),
        basis: "recorded",
        status: "excluded",
        reason: "An invented conflict.",
      },
      ["id", "expected_revision", "report_id", "employee_id", "basis", "status"],
      "whistleblowing_exclusion_revisions",
      exclusionId,
      1,
    ),
  )
  const rows = async (sql: string, ...values: unknown[]) =>
    (
      await db
        .prepare(sql)
        .bind(...values)
        .all<Record<string, unknown>>()
    ).results
  /** すべての封筒を表の順に、結び付けた行と元の列のまま読む。 */
  const stored = async () =>
    (
      await Promise.all(
        TABLES.map(async ([table, column, id, revision]) =>
          (
            await rows(
              `SELECT '${table}' AS name, ${id} AS id, ${revision} AS revision, * FROM ${table} ORDER BY ${id}${revision === "0" ? "" : `, ${revision}`}`,
            )
          ).map((row): Record<string, unknown> & { stored: string } => ({
            ...row,
            stored: row[column] as string,
          })),
        ),
      )
    ).flat()
  const actor = {
    accountId,
    requestId: "reseal-1",
    now: new Date("2027-04-10T01:00:00Z"),
    today: DAY,
    decidedByHuman: true,
  }
  return { execution, sealers, rows, stored, actor, run }
}

const resealed = (rows: (sql: string) => Promise<Record<string, unknown>[]>) =>
  rows(
    `SELECT actor, actor_account_id, request_id, occurred_on, action, outcome, report_id, records_json, from_key_id,
      to_key_id, resealed_rows FROM whistleblowing_access_events ORDER BY occurred_at, id`,
  )

test("通報の中身を表の順に今の鍵で暗号化し直し、古い鍵を外しても同じ値で開け、数が0になれば呼び直しても何も書かない", async () => {
  const { execution, sealers, rows, stored, actor } = await setup()
  const reseal = new WhistleblowingContentReseal(execution, sealers.rotated)
  expect(await reseal.count(1)).toEqual([
    { table: "whistleblowing_reports", rows: 2 },
    { table: "whistleblowing_reporter_messages", rows: 2 },
    { table: "whistleblowing_report_revisions", rows: 1 },
    { table: "whistleblowing_entries", rows: 1 },
    { table: "whistleblowing_exclusion_revisions", rows: 1 },
  ])
  const before = await stored()
  const opened = await Promise.all(
    before.map((row) =>
      openRecord(sealers.old, JSON.parse(row.stored), {
        table: row.name as string,
        id: row.id as string,
        revision: Number(row.revision),
      }),
    ),
  )

  const results = []
  for (let round = 0; round < 10; round += 1) {
    const result = await reseal.reseal({ fromKeyId: 1, limit: 3 }, actor)
    if (result instanceof Error) {
      throw result
    }
    results.push(result)
    if (result.toKeyId === null) {
      break
    }
  }
  expect(results).toEqual([
    {
      fromKeyId: 1,
      toKeyId: 2,
      resealed: [
        { table: "whistleblowing_reports", rows: 2 },
        { table: "whistleblowing_reporter_messages", rows: 1 },
      ],
      remaining: 4,
    },
    {
      fromKeyId: 1,
      toKeyId: 2,
      resealed: [
        { table: "whistleblowing_reporter_messages", rows: 1 },
        { table: "whistleblowing_report_revisions", rows: 1 },
        { table: "whistleblowing_entries", rows: 1 },
      ],
      remaining: 1,
    },
    {
      fromKeyId: 1,
      toKeyId: 2,
      resealed: [{ table: "whistleblowing_exclusion_revisions", rows: 1 }],
      remaining: 0,
    },
    { fromKeyId: 1, toKeyId: null, resealed: [], remaining: 0 },
  ])
  expect((await reseal.count(1)).every((table) => table.rows === 0)).toBe(true)
  expect((await reseal.count(2)).reduce((sum, table) => sum + table.rows, 0)).toBe(7)

  // 封筒のほかの列と平文の項目は変わらず、古い鍵の無い一覧で元の値に開ける。
  const after = await stored()
  const without = (row: Record<string, unknown>) => {
    const { content_json: _, snapshot_json: __, stored: value, ...rest } = row
    const { sealed, ...plain } = JSON.parse(value as string) as { sealed: { kid: number } }
    return { rest, plain, kid: sealed.kid }
  }
  expect(after.map((row) => without(row).rest)).toEqual(before.map((row) => without(row).rest))
  expect(after.map((row) => without(row).plain)).toEqual(before.map((row) => without(row).plain))
  expect(after.map((row) => without(row).kid)).toEqual(Array.from({ length: 7 }, () => 2))
  expect(
    await Promise.all(
      after.map((row) =>
        openRecord(sealers.current, JSON.parse(row.stored), {
          table: row.name as string,
          id: row.id as string,
          revision: Number(row.revision),
        }),
      ),
    ),
  ).toEqual(opened)

  // 通報の監査には、通報も記録の参照も指さず、鍵の識別子と行の数だけが残る。
  const events = await resealed(rows)
  expect(events).toHaveLength(3)
  for (const { resealed_rows: _, ...event } of events) {
    expect(event).toEqual({
      actor: "operator",
      actor_account_id: actor.accountId,
      request_id: "reseal-1",
      occurred_on: DAY,
      action: "resealed",
      outcome: "succeeded",
      report_id: null,
      records_json: "[]",
      from_key_id: 1,
      to_key_id: 2,
    })
  }
  expect(events.map((event) => Number(event.resealed_rows)).sort((a, b) => a - b)).toEqual([
    1, 3, 3,
  ])
})

test("暗号化し直した値が元の値と違うか、元の鍵が無いか、今の鍵が新しくなければ、何も書かず監査も残さない", async () => {
  const { execution, sealers, rows, stored, actor } = await setup()
  const altered: JsonSealerPort = {
    open: (envelope, binding) => sealers.rotated.open(envelope, binding),
    seal: (value, binding) =>
      sealers.rotated.seal({ ...(value as object), body: "Altered." }, binding),
  }
  const before = await stored()
  for (const [contents, code] of [
    [altered, "sealed_json_reseal_mismatch"],
    [sealers.current, "sealed_json_key_unknown"],
    [sealers.old, "sealed_json_key_not_newer"],
  ] as const) {
    const result = await new WhistleblowingContentReseal(execution, contents).reseal(
      { fromKeyId: 1, limit: 50 },
      actor,
    )
    expect(result).toBeInstanceOf(UnavailableError)
    expect((result as UnavailableError).code).toBe(code)
  }
  expect(await stored()).toEqual(before)
  expect(await resealed(rows)).toEqual([])
})

test("triggerは封筒だけを大きい識別子の封筒へ替える更新を許し、ほかの列、平文の項目、識別子を下げる更新を拒否する", async () => {
  const { sealers, stored, run } = await setup()
  const immutable = /catalog_revision_immutable/u
  const rows = await stored()
  const report = rows.find((row) => row.name === "whistleblowing_reports")!
  const message = rows.find((row) => row.name === "whistleblowing_reporter_messages")!
  const reportBinding = { table: "whistleblowing_reports", id: report.id as string, revision: 0 }
  const content = JSON.parse(report.stored) as Record<string, unknown> & { sealed: unknown }
  const value = await sealers.rotated.open(content.sealed, reportBinding)
  const newer = await sealers.rotated.seal(value, reportBinding)
  if (newer instanceof Error) {
    throw newer
  }
  const setReport = (next: unknown, extra = "") =>
    run(
      `UPDATE whistleblowing_reports SET content_json = ?${extra} WHERE id = ?`,
      JSON.stringify(next),
      report.id,
    )
  // 平文の種類を変える。
  await expect(setReport({ ...content, kind: "other", sealed: newer })).rejects.toThrow(immutable)
  // 平文の項目を足す。
  await expect(setReport({ ...content, body: "Plaintext.", sealed: newer })).rejects.toThrow(
    immutable,
  )
  // 封筒と一緒にほかの列を変える。
  await expect(
    setReport({ ...content, sealed: newer }, ", received_on = '2027-04-11'"),
  ).rejects.toThrow(immutable)
  await expect(
    run(
      "UPDATE whistleblowing_reports SET follow_up_code_sha256 = ? WHERE id = ?",
      "f".repeat(64),
      report.id,
    ),
  ).rejects.toThrow(immutable)
  // 通報者が足した情報の番号を変える。
  await expect(
    run(
      "UPDATE whistleblowing_reporter_messages SET sequence = 2 WHERE report_id = ? AND sequence = 1",
      message.id,
    ),
  ).rejects.toThrow(immutable)
  // 同じ識別子の封筒へ替える。
  const same = await sealers.old.seal(value, reportBinding)
  await expect(setReport({ ...content, sealed: same })).rejects.toThrow(immutable)

  // 封筒だけを大きい識別子へ替える更新は通り、識別子を下げる向きには戻せない。
  await setReport({ ...content, sealed: newer })
  await expect(setReport(content)).rejects.toThrow(immutable)
  // 消すことは引き続きできない。
  await expect(run("DELETE FROM whistleblowing_reporter_messages")).rejects.toThrow(
    /catalog_revision_retained/u,
  )
})
