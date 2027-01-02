import { createContext } from "@open-base/core/lib/database/create-context"
import { expect, test } from "vitest"
import { runScheduledWhistleblowingIntakeNotice } from "@/api/scheduled/run-whistleblowing-intake-notice"
import { WhistleblowingExclusionReadAdapter } from "@open-base/core/whistleblowing/whistleblowing/infrastructure/adapters/whistleblowing-exclusion-read.adapter"
import {
  accessEvents,
  contents,
  entries,
  exclusions,
  reports,
  revisions,
  setup,
  submissionOf,
  summaries,
  type Json,
  type Person,
} from "@tests/whistleblowing-fixture"

type Fixture = Awaited<ReturnType<typeof setup>>

/** 二人の担当者を指定して受諾させる。 */
async function twoHandlers(fixture: Fixture) {
  await (await fixture.designate(fixture.designee)).acknowledge()
  await (await fixture.designate(fixture.approverB)).acknowledge()
}

const exclusionOf = (report: string, employee: Person, extra: Json = {}) => ({
  id: crypto.randomUUID(),
  expected_revision: 0,
  report_id: report,
  employee_id: String(employee.employeeId),
  basis: "recorded",
  status: "excluded",
  reason: "Invented close relation to the matter.",
  ...extra,
})

const revisionOf = (report: string, extra: Json = {}) => ({
  id: report,
  expected_revision: 0,
  status: "investigating",
  outcome: null,
  reason: "Started.",
  ...extra,
})

const entryOf = (report: string, extra: Json = {}) => ({
  id: crypto.randomUUID(),
  expected_revision: 0,
  report_id: report,
  kind: "investigation",
  occurred_on: "2020-01-01",
  body: "Interviewed someone.",
  corrects_id: null,
  ...extra,
})

test("外された担当者はその通報をどの経路でも読み書きできず、拒否は通報の監査に識別子だけで残る", async () => {
  const fixture = await setup()
  const { ok, failure, submit, designee, approverB, rows } = fixture
  const target = await submit()
  const kept = await submit(submissionOf({ subject: "Another invented subject" }))
  await twoHandlers(fixture)
  const exclusion = exclusionOf(target.id, designee)
  const key = crypto.randomUUID()
  expect(await ok(exclusions, exclusion, { as: approverB, stepUp: true, key })).toEqual({
    id: exclusion.id,
    revision: 1,
  })
  // 同じ冪等キーの再送は同じ版を返し、内容が違えば拒否する。
  expect(await ok(exclusions, exclusion, { as: approverB, stepUp: true, key })).toEqual({
    id: exclusion.id,
    revision: 1,
  })
  expect(
    await failure(
      exclusions,
      { ...exclusion, reason: "Other." },
      { as: approverB, stepUp: true, key },
    ),
  ).toEqual({ status: 409, message: "idempotency_key_reused" })

  // 一覧からは外された通報が消え、ほかの通報は残る。
  const listed = await ok<{ data: Array<{ id: string }> }>(reports, undefined, { as: designee })
  expect(listed.data.map((row) => row.id)).toEqual([kept.id])
  const before = (await rows("whistleblowing_access_events")).length
  const attempts: Array<[string, unknown, string]> = [
    [`${contents}?report=${target.id}`, undefined, "read"],
    [revisions, revisionOf(target.id), "revised"],
    [entries, entryOf(target.id), "entry_appended"],
    [`${accessEvents}?report=${target.id}`, undefined, "audit_read"],
    [`${exclusions}?report=${target.id}`, undefined, "exclusions_listed"],
    [
      exclusions,
      { ...exclusion, expected_revision: 1, status: "lifted", reason: "Lifting myself." },
      "exclusion_lifted",
    ],
    [exclusions, exclusionOf(target.id, approverB), "excluded"],
  ]
  for (const [path, body] of attempts) {
    expect(await failure(path, body, { as: designee, stepUp: true })).toEqual({
      status: 404,
      message: "whistleblowing_report_not_found",
    })
  }
  const denied = (await rows("whistleblowing_access_events")).slice(before)
  expect(denied).toHaveLength(attempts.length)
  expect(denied.map((row) => [row.action, row.actor, row.outcome, row.report_id])).toEqual(
    expect.arrayContaining(
      attempts.map(([, , action]) => [action, "handler", "denied", target.id]),
    ),
  )
  expect(denied.every((row) => row.actor_account_id === String(designee.accountId))).toBe(true)
  expect(denied.every((row) => row.records_json === "[]")).toBe(true)

  // 監査の一覧にも、外された通報の行は出ない。
  const audit = await ok<{ data: Array<{ report_id: string | null }> }>(accessEvents, undefined, {
    as: designee,
    stepUp: true,
  })
  expect(audit.data.some((row) => row.report_id === target.id)).toBe(false)
  expect(audit.data.some((row) => row.report_id === kept.id)).toBe(true)

  // 外したことは、外した人、外された人、記録の識別子と版だけで残り、理由は残らない。
  const excluded = (await rows("whistleblowing_access_events")).find(
    (row) => row.action === "excluded" && row.outcome === "succeeded",
  )!
  expect(excluded).toMatchObject({
    actor: "handler",
    actor_account_id: String(approverB.accountId),
    report_id: target.id,
  })
  expect(excluded.occurred_at).toEqual(expect.any(String))
  expect(JSON.parse(excluded.records_json as string)).toEqual([
    { type: "exclusion", id: exclusion.id, revision: 1 },
    { type: "employee", id: String(designee.employeeId), revision: 0 },
  ])
  expect(JSON.stringify(await rows("whistleblowing_access_events"))).not.toContain("close relation")

  // ほかの担当者は記録を読め、外した記録を取り消すと、外された人はまた読める。
  const history = await ok<{ data: Array<{ status: string; basis: string; reason: string }> }>(
    `${exclusions}?report=${target.id}`,
    undefined,
    { as: approverB, stepUp: true },
  )
  expect(history.data).toEqual([
    expect.objectContaining({ status: "excluded", basis: "recorded", revision: 1 }),
  ])
  await ok(
    exclusions,
    { ...exclusion, expected_revision: 1, status: "lifted", reason: "Mistaken." },
    { as: approverB, stepUp: true },
  )
  await ok(`${contents}?report=${target.id}`, undefined, { as: designee, stepUp: true })
  expect(
    (await rows("whistleblowing_access_events")).some(
      (row) => row.action === "exclusion_lifted" && row.outcome === "succeeded",
    ),
  ).toBe(true)
})

test("本人が申し出た除外は誰も取り消せず、根拠の食い違いと担当者でない人は拒否する", async () => {
  const fixture = await setup()
  const { ok, failure, submit, designee, approverB, proposer, db } = fixture
  const report = await submit()
  await twoHandlers(fixture)
  const self = exclusionOf(report.id, designee, { basis: "self_declared" })
  // 根拠は外す人と記録する人の関係で決まる。
  expect(await failure(exclusions, self, { as: approverB, stepUp: true })).toEqual({
    status: 409,
    message: "whistleblowing_exclusion_basis_mismatch",
  })
  expect(
    await failure(exclusions, exclusionOf(report.id, designee), { as: designee, stepUp: true }),
  ).toEqual({ status: 409, message: "whistleblowing_exclusion_basis_mismatch" })
  // 除外の書き込みには直前の再認証が要り、担当者でない人は拒否する。
  expect((await fixture.send(exclusions, self, { as: designee })).status).toBe(403)
  expect(await failure(exclusions, self, { as: proposer, stepUp: true })).toEqual({
    status: 403,
    message: "whistleblowing_handler_required",
  })
  // 指定を持たない人は、ほかの担当者の記録で外す相手にならない。
  expect(
    await failure(exclusions, exclusionOf(report.id, proposer), { as: approverB, stepUp: true }),
  ).toEqual({ status: 409, message: "whistleblowing_exclusion_target_not_handler" })

  await ok(exclusions, self, { as: designee, stepUp: true })
  expect(
    await failure(exclusions, exclusionOf(report.id, designee), { as: approverB, stepUp: true }),
  ).toEqual({ status: 409, message: "whistleblowing_exclusion_exists" })
  expect(
    await failure(
      exclusions,
      { ...self, expected_revision: 1, status: "lifted", reason: "Undo." },
      { as: approverB, stepUp: true },
    ),
  ).toEqual({ status: 409, message: "whistleblowing_exclusion_self_declared_permanent" })
  // 外した記録を直接書き換えても、外したままの記録を並べても、triggerが拒否する。封筒の形だけは整えて、triggerの判定を確かめる。
  const plainOf = ({ reason: _, ...rest }: typeof self) => ({
    ...rest,
    sealed: { v: 1, kid: 1, iv: "A".repeat(16), ct: "A".repeat(24) },
  })
  await expect(db.prepare("DELETE FROM whistleblowing_exclusion_revisions").run()).rejects.toThrow()
  await expect(
    db
      .prepare(
        `INSERT INTO whistleblowing_exclusion_revisions
          (record_id, revision, actor_account_id, request_id, idempotency_key, recorded_at, snapshot_json)
          VALUES (?1, 2, ?2, 'request', ?3, '2020-01-01T00:00:00.000Z', ?4)`,
      )
      .bind(
        self.id,
        String(approverB.accountId),
        crypto.randomUUID(),
        JSON.stringify({ ...plainOf(self), expected_revision: 1, status: "lifted" }),
      )
      .run(),
  ).rejects.toThrow()
  const duplicate = exclusionOf(report.id, designee)
  await expect(
    db
      .prepare(
        `INSERT INTO whistleblowing_exclusion_revisions
          (record_id, revision, actor_account_id, request_id, idempotency_key, recorded_at, snapshot_json)
          VALUES (?1, 1, ?2, 'request', ?3, '2020-01-01T00:00:00.000Z', ?4)`,
      )
      .bind(
        duplicate.id,
        String(approverB.accountId),
        crypto.randomUUID(),
        JSON.stringify(plainOf(duplicate)),
      )
      .run(),
  ).rejects.toThrow(/whistleblowing_exclusion_exists/u)
})

test("年度ごとの件数は小さな件数と差から求まる件数を伏せ、外された通報を数えず、中身も日も返さない", async () => {
  const fixture = await setup({ WHISTLEBLOWING_SUMMARY_MINIMUM_COUNT: "2" })
  const { ok, failure, submit, designee, approverB, proposer, rows } = fixture
  const submitted = []
  for (let index = 0; index < 4; index += 1) {
    submitted.push(await submit(submissionOf({ subject: `Invented subject ${index}` })))
  }
  await submit(submissionOf({ kind: "other", subject: "Unhandled kind" }))
  await twoHandlers(fixture)
  for (const report of submitted.slice(0, 2)) {
    await ok(
      revisions,
      revisionOf(report.id, { status: "closed", outcome: "corrected", reason: "Corrected." }),
      { as: designee, stepUp: true },
    )
  }
  const received = submitted[0]!.received_on
  const year = Number(received.slice(0, 4))
  type Summary = {
    minimum_count: number
    periods: Array<Json & { year: number; from: string; to: string }>
  }
  /** 受け付けた年度とその前の年度。受け付けた日を含む年度を後に並べる。 */
  const read = async (as: Person) => {
    const summary = await ok<Summary>(
      `${summaries}?from_year=${year - 2}&to_year=${year}`,
      undefined,
      { as },
    )
    const index = summary.periods.findIndex(
      (period) => period.from <= received && received <= period.to,
    )
    return { ...summary, periods: summary.periods.slice(index - 1, index + 1) }
  }
  const summary = await read(designee)
  expect(summary.minimum_count).toBe(2)
  expect(summary.periods).toHaveLength(2)
  expect(summary.periods[0]).toMatchObject({
    received: null,
    in_progress: null,
    closed: null,
    corrected: null,
    suppressed: true,
  })
  // 受け持たない種類の通報は数えない。
  expect(summary.periods[1]).toMatchObject({
    received: 4,
    in_progress: 2,
    closed: 2,
    corrected: 2,
    suppressed: false,
  })
  const text = JSON.stringify(summary)
  for (const report of submitted) {
    expect(text).not.toContain(report.id)
  }
  expect(text).not.toContain("Invented subject")
  // 年度の初日と最終日は、受け付けた日と重なることがある。
  const counts = summary.periods.map((period) => ({ ...period, from: null, to: null }))
  expect(JSON.stringify(counts)).not.toContain(received)

  // 外された通報は数えない。対応中が下限を下回ると、差から求まる終了も伏せる。
  await ok(exclusions, exclusionOf(submitted[3]!.id, designee), { as: approverB, stepUp: true })
  expect((await read(designee)).periods[1]).toMatchObject({
    received: 3,
    in_progress: null,
    closed: null,
    corrected: 2,
    suppressed: true,
  })
  expect((await read(approverB)).periods[1]).toMatchObject({ received: 4 })
  expect(
    (await rows("whistleblowing_access_events")).filter((row) => row.action === "summary_read")
      .length,
  ).toBeGreaterThan(0)

  // 担当者でない人は読めず、年度の範囲は10年まで。
  expect(
    await failure(`${summaries}?from_year=2020&to_year=2021`, undefined, { as: proposer }),
  ).toEqual({ status: 403, message: "whistleblowing_handler_required" })
  expect(
    (await fixture.send(`${summaries}?from_year=2000&to_year=2020`, undefined, { as: designee }))
      .status,
  ).toBe(400)
})

test("件数を伏せる下限は既定で5、壊れた設定では集計を断る", async () => {
  const fixture = await setup()
  for (let index = 0; index < 3; index += 1) {
    await fixture.submit(submissionOf({ subject: `Invented subject ${index}` }))
  }
  await (await fixture.designate(fixture.designee)).acknowledge()
  const year = Number((await fixture.submit()).received_on.slice(0, 4))
  const summary = await fixture.ok<{ minimum_count: number; periods: Array<Json> }>(
    `${summaries}?from_year=${year - 1}&to_year=${year}`,
    undefined,
    { as: fixture.designee },
  )
  expect(summary.minimum_count).toBe(5)
  expect(summary.periods.every((period) => period.received === null)).toBe(true)

  const broken = await setup({ WHISTLEBLOWING_SUMMARY_MINIMUM_COUNT: "1" })
  await (await broken.designate(broken.designee)).acknowledge()
  expect(
    await broken.failure(`${summaries}?from_year=2020&to_year=2021`, undefined, {
      as: broken.designee,
    }),
  ).toEqual({ status: 503, message: "whistleblowing_summary_configuration_invalid" })
})

test("新しい受付の知らせは前の日までの受付だけを、中身も種類も識別子も載せずに担当者へ一度だけ送る", async () => {
  const fixture = await setup()
  const { submit, designee, approverB, db, now, fixture: base } = fixture
  const report = await submit()
  await submit(submissionOf({ kind: "other", subject: "Unhandled kind" }))
  await twoHandlers(fixture)
  const env = {
    DB: db,
    COMPANY_TIME_ZONE: "Asia/Tokyo",
    ENABLED_OPT_IN_APPS: "whistleblowing",
  }
  const at = (days: number) => () => new Date(now.getTime() + days * 86400000)
  const messages = async () =>
    (
      await db
        .prepare(
          `SELECT message.*, delivery.recipient_account_id FROM system_notification_messages message
            JOIN system_notification_deliveries delivery ON delivery.message_id = message.id
            WHERE message.kind = 'whistleblowing:intake_received'`,
        )
        .all<Json>()
    ).results

  // 受け付けた日のうちは知らせない。機能が無効なら何もしない。
  expect(await runScheduledWhistleblowingIntakeNotice({ env, clock: at(0) })).toEqual([])
  expect(
    await runScheduledWhistleblowingIntakeNotice({
      env: { ...env, ENABLED_OPT_IN_APPS: "" },
      clock: at(1),
    }),
  ).toEqual([])
  expect(await messages()).toEqual([])

  // 外された担当者には、外された通報の受付を知らせない。
  await fixture.ok(exclusions, exclusionOf(report.id, designee), { as: approverB, stepUp: true })
  expect(await runScheduledWhistleblowingIntakeNotice({ env, clock: at(1) })).toEqual([
    String(approverB.accountId),
  ])
  // 何度起動しても、日と担当者ごとに一度だけ。
  await runScheduledWhistleblowingIntakeNotice({ env, clock: at(1) })
  const sent = await messages()
  expect(sent).toHaveLength(1)
  expect(sent[0]).toMatchObject({
    title: "新しい受付があります",
    source_type: null,
    source_id: null,
    action_type: null,
    action_id: null,
    recipient_account_id: String(approverB.accountId),
  })
  const text = JSON.stringify(sent)
  expect(text).not.toContain(report.id)
  expect(text).not.toContain("public_interest")
  expect(text).not.toContain("Invented subject")
  for (const person of base.people.filter((person) => person !== approverB)) {
    expect(text).not.toContain(String(person.accountId))
  }
})

test("全員が自ら除外を申し出た後でも、別の指定を承認して本人が受諾すれば引き継げる", async () => {
  const { designee, approverB, submit, designate, ok, db, now } = await setup()
  const report = await submit()
  await (await designate(designee)).acknowledge()
  await ok(exclusions, exclusionOf(report.id, designee, { basis: "self_declared" }), {
    as: designee,
    stepUp: true,
  })
  const notice = () =>
    runScheduledWhistleblowingIntakeNotice({
      env: { DB: db, COMPANY_TIME_ZONE: "Asia/Tokyo", ENABLED_OPT_IN_APPS: "whistleblowing" },
      clock: () => new Date(now.getTime() + 86400000),
    })
  expect(await notice()).toEqual([])
  const backup = await designate(approverB)
  expect(await notice()).toEqual([])
  await backup.acknowledge()
  expect(await notice()).toEqual([String(approverB.accountId)])
  expect(await ok(reports, undefined, { as: designee })).toMatchObject({ data: [] })
  expect(await ok(reports, undefined, { as: approverB })).toMatchObject({
    data: [{ id: report.id }],
  })
})

test("読み書きの間に外されたときは、同じバッチの文が読み書きを取り消す", async () => {
  const fixture = await setup()
  const { ok, submit, designee, approverB, db } = fixture
  const report = await submit()
  await twoHandlers(fixture)
  const adapter = new WhistleblowingExclusionReadAdapter(createContext(db))
  const guard = adapter.requireNotExcluded(report.id, String(designee.employeeId))
  expect(await db.batch([guard])).toHaveLength(1)
  await ok(exclusions, exclusionOf(report.id, designee), { as: approverB, stepUp: true })
  expect(await adapter.isExcluded(report.id, String(designee.employeeId))).toBe(true)
  await expect(
    db.batch([adapter.requireNotExcluded(report.id, String(designee.employeeId))]),
  ).rejects.toThrow()
  expect(await adapter.isExcluded(report.id, String(approverB.employeeId))).toBe(false)
})
