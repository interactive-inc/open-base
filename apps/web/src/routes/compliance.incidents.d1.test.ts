import { addMigratedEmployee } from "@tests/company/add-migrated-employee.test-support"
import { expect, test } from "vitest"
import { attachFile } from "@tests/attach-file"
import { employedApiFixture } from "@tests/employed-api"
import { interruptLocalD1 } from "@tests/system/interrupt-local-d1.test-support"
import { suspend } from "@open-base/core/messaging/notification/test/notification.test-support"
import { requestChannel } from "@/lib/request-channel"

const root = "compliance/incidents"
const deadlines = "compliance/incident-deadlines"
const everything = ["incident:read", "incident:write", "incident:judge", "incident:report"]

type Json = Record<string, unknown>

/** 日本の時刻で2025年4月12日（土曜）の10時。確報の30日目は5月11日（日曜）。 */
const discoveredAt = "2025-04-12T01:00:00.000Z"

const noCategories = {
  special_care: false,
  financial_damage: false,
  unlawful_purpose: false,
  over_thousand: false,
}

async function setup(
  permissions = everything,
  directory: Parameters<typeof employedApiFixture>[4] = {},
) {
  const api = await employedApiFixture("/", "incident", permissions, 0, directory)
  const { call, db, fixture } = api
  const at = fixture.at
  type Options = { key?: string; enabled?: string }
  const send = (path: string, body?: unknown, options: Options = {}) =>
    call(path, body, options.key, options.enabled)
  const failure = async (path: string, body?: unknown, options: Options = {}) => {
    const response = await send(path, body, options)
    const { error } = (await response.json()) as { error?: string }
    return { status: response.status, message: error }
  }
  const ok = async <T = Json>(path: string, body?: unknown, options: Options = {}) => {
    const response = await send(path, body, options)
    if (response.status !== 200) {
      throw new Error(`${path} ${response.status} ${await response.text()}`)
    }
    return (await response.json()) as T
  }
  const employeeId = String(api.person.employeeId)
  /** 事故を登録し、版を進める関数を返す。 */
  const register = async (extra: Json = {}) => {
    let record: Json = {
      id: crypto.randomUUID(),
      expected_revision: 0,
      title: "Misdirected email",
      summary: "An order confirmation was sent to the wrong address.",
      kind: "mis_sending",
      discovered_at: discoveredAt,
      discoverer: { type: "text", description: "Reported by the recipient" },
      assignee_employee_id: null,
      affected_records: [{ owner: "external/person", id: crypto.randomUUID(), revision: 3 }],
      affected_people: { estimate: 1, basis: "One recipient" },
      categories: noCategories,
      status: "open",
      reason: "Discovered",
      ...extra,
    }
    await ok(root, record)
    const id = record.id as string
    const move = (change: Json) => ({
      ...record,
      expected_revision: (record.expected_revision as number) + 1,
      reason: "Update",
      ...change,
    })
    const advance = async (change: Json) => {
      const next = move(change)
      await ok(root, next)
      record = next
      return record
    }
    return { id, record: () => record, move, advance }
  }
  const entryOf = (incidentId: string, extra: Json = {}) => ({
    id: crypto.randomUUID(),
    expected_revision: 0,
    incident_id: incidentId,
    kind: "containment",
    occurred_at: new Date(at.getTime() - 60_000).toISOString(),
    body: "Asked the recipient to delete the email.",
    evidence: [{ type: "audit_event", id: crypto.randomUUID() }],
    corrects_id: null,
    ...extra,
  })
  const judgmentOf = (incidentId: string, extra: Json = {}) => ({
    incident_id: incidentId,
    expected_revision: 0,
    incident_revision: 1,
    result: "not_reportable",
    judged_at: new Date(at.getTime() - 60_000).toISOString(),
    facts: "One recipient, no special-care data.",
    evidence: [],
    reason: null,
    ...extra,
  })
  const reportOf = (incidentId: string, extra: Json = {}) => ({
    id: crypto.randomUUID(),
    expected_revision: 0,
    incident_id: incidentId,
    kind: "preliminary_report",
    recipient: { type: "regulator", description: null },
    sent_at: new Date(at.getTime() - 60_000).toISOString(),
    content: { type: "text_hash", sha256: "b".repeat(64) },
    note: null,
    corrects_id: null,
    ...extra,
  })
  const audited = async (action: string) =>
    (
      await db
        .prepare("SELECT metadata_json FROM system_audit_events WHERE action = ?")
        .bind(action)
        .all<{ metadata_json: string }>()
    ).results.map((row) => row.metadata_json)
  return {
    ...api,
    at,
    employeeId,
    send,
    failure,
    ok,
    register,
    entryOf,
    judgmentOf,
    reportOf,
    audited,
  }
}

test("事故は機能と参照の権限を求め、書き込みは参照の権限と各操作の権限を求める", async () => {
  const { send, failure, grant, register } = await setup(["incident:read"])
  expect((await send(root)).status).toBe(200)
  expect((await send(root, undefined, { enabled: "inquiry" })).status).toBe(404)
  expect((await send(deadlines)).status).toBe(200)
  const record = {
    id: crypto.randomUUID(),
    expected_revision: 0,
    title: "Lost laptop",
    summary: "A laptop was left on a train.",
    kind: "loss",
    discovered_at: discoveredAt,
    discoverer: { type: "text", description: "The owner" },
    assignee_employee_id: null,
    affected_records: [],
    affected_people: null,
    categories: noCategories,
    status: "open",
    reason: "Discovered",
  }
  expect(await failure(root, record)).toEqual({ status: 403, message: "permission_required" })
  await grant("incident:write").run()
  expect((await send(root, record)).status).toBe(200)
  const incident = await register()
  const judgment = {
    incident_id: incident.id,
    expected_revision: 0,
    incident_revision: 1,
    result: "reportable",
    judged_at: discoveredAt,
    facts: "Facts",
    evidence: [],
    reason: null,
  }
  expect((await send(`${root}/${incident.id}/judgments`, judgment)).status).toBe(403)
  expect(
    (
      await send(`${root}/${incident.id}/reports`, {
        id: crypto.randomUUID(),
        expected_revision: 0,
        incident_id: incident.id,
        kind: "final_report",
        recipient: { type: "regulator", description: null },
        sent_at: discoveredAt,
        content: { type: "text_hash", sha256: "c".repeat(64) },
        note: null,
        corrects_id: null,
      })
    ).status,
  ).toBe(403)
})

test("参照の権限が無ければ書き込みの権限があっても拒否する", async () => {
  const { failure } = await setup(["incident:write", "incident:judge"])
  expect(await failure(root)).toEqual({ status: 403, message: "permission_required" })
  expect(
    await failure(root, {
      id: crypto.randomUUID(),
      expected_revision: 0,
      title: "Lost laptop",
      summary: "A laptop was left on a train.",
      kind: "loss",
      discovered_at: discoveredAt,
      discoverer: { type: "text", description: "The owner" },
      assignee_employee_id: null,
      affected_records: [],
      affected_people: null,
      categories: noCategories,
      status: "open",
      reason: "Discovered",
    }),
  ).toEqual({ status: 403, message: "permission_required" })
})

test("追加の閉庁日は確報だけに適用し、詳細・一覧・通知が同じ日を示す", async () => {
  const { ok, register, employeeId } = await setup(everything, {
    INCIDENT_CLOSED_DATES: "2025-04-15, 2025-05-12,2025-05-13",
    INCIDENT_GDPR_APPLIES: "true",
  })
  const incident = await register({ assignee_employee_id: employeeId })
  const detail = await ok(`${root}/${incident.id}`)
  expect(detail).toMatchObject({
    deadlines: {
      final: {
        statutory_on: "2025-05-11",
        due_on: "2025-05-14",
        additional_closed_dates: ["2025-05-12", "2025-05-13"],
      },
      gdpr: { due_on: "2025-04-15" },
      preliminary: { from_on: "2025-04-15" },
    },
  })
  expect(await ok(deadlines)).toMatchObject({
    data: [{ deadlines: { final: { due_on: "2025-05-14" } } }],
  })
  expect(await ok(`${root}/${incident.id}/reminders`, { deadline: "final" })).toMatchObject({
    due_on: "2025-05-14",
  })
  const orphan = await register()
  const pending = deadlines + "?needs_assignment=true"
  expect(await ok(pending)).toMatchObject({
    data: [
      {
        id: orphan.id,
        assignment: "unassigned",
        next: "assign_employee",
        deadlines: { final: { due_on: "2025-05-14" } },
      },
    ],
  })
  await ok(root, orphan.move({ assignee_employee_id: employeeId }))
  expect(await ok(pending)).toMatchObject({ data: [] })
  expect(await ok(`${root}/${orphan.id}/reminders`, { deadline: "final" })).toMatchObject({
    due_on: "2025-05-14",
  })
  const broken = await setup(everything, { INCIDENT_CLOSED_DATES: "2025-02-30" })
  expect(await broken.failure(deadlines)).toEqual({
    status: 503,
    message: "incident_closed_dates_invalid",
  })
})

test("期限は発見した日時から判定の前でも求め、規則の版と出典を示し、送った記録で満たす", async () => {
  const { ok, register, reportOf, send } = await setup()
  const incident = await register()
  type Detail = { deadlines: Json; reports: Json[]; judgments: Json[] }
  const before = await ok<Detail>(`${root}/${incident.id}`)
  expect(before.judgments).toEqual([])
  expect(before.deadlines).toMatchObject({
    rule: { id: "2024-04-01" },
    candidates: { may_need_report: false },
    preliminary: {
      basis: "guidance",
      from_on: "2025-04-15",
      to_on: "2025-04-17",
      met_at: null,
    },
    final: {
      basis: "law",
      days: 30,
      statutory_on: "2025-05-11",
      due_on: "2025-05-12",
      met_at: null,
    },
    gdpr: null,
  })
  // 不正の目的のおそれを記録すると60日目になる。区分は判定ではなく目印を立てるだけ。
  await incident.advance({ categories: { ...noCategories, unlawful_purpose: true } })
  const unlawful = await ok<Detail>(`${root}/${incident.id}`)
  expect(unlawful.deadlines).toMatchObject({
    candidates: { unlawful_purpose: true, may_need_report: true },
    final: { days: 60, statutory_on: "2025-06-10", due_on: "2025-06-10" },
  })
  expect(unlawful.judgments).toEqual([])
  const preliminary = reportOf(incident.id)
  expect((await send(`${root}/${incident.id}/reports`, preliminary)).status).toBe(200)
  const met = await ok<Detail>(`${root}/${incident.id}`)
  expect(met.deadlines).toMatchObject({
    preliminary: { met_at: preliminary.sent_at },
    final: { met_at: null },
  })
  expect(met.reports).toMatchObject([{ id: preliminary.id, kind: "preliminary_report" }])
})

test("GDPRの72時間は設定したときだけ示し、読めない設定では止める", async () => {
  const enabled = await setup(everything, { INCIDENT_GDPR_APPLIES: "true" })
  const incident = await enabled.register()
  const detail = await enabled.ok<{ deadlines: Json }>(`${root}/${incident.id}`)
  expect(detail.deadlines.gdpr).toEqual({
    basis: "law",
    rule: "2018-05-25",
    due_at: "2025-04-15T01:00:00.000Z",
    due_on: "2025-04-15",
    met_at: null,
  })
  const broken = await setup(everything, { INCIDENT_GDPR_APPLIES: "yes" })
  expect(await broken.failure(root)).toEqual({
    status: 503,
    message: "incident_gdpr_setting_invalid",
  })
})

test("期限の近い一覧は対応中の事故の未了の期限を、判定にかかわらず日数の範囲で返す", async () => {
  const { ok, register, at, judgmentOf, send } = await setup()
  const old = await register()
  const fresh = await register({ discovered_at: new Date(at.getTime() - 3_600_000).toISOString() })
  const closed = await register()
  await closed.advance({ status: "closed" })
  // 報告を要しないと判定しても、期限は示し続ける。
  expect((await send(`${root}/${old.id}/judgments`, judgmentOf(old.id))).status).toBe(200)
  type Due = { data: Array<{ id: string; due: Array<{ deadline: string }> }> }
  const now = await ok<Due>(`${deadlines}?within_days=0`)
  expect(now.data.map((item) => item.id)).toEqual([old.id])
  expect(now.data[0]!.due.map((item) => item.deadline)).toEqual(["preliminary", "final"])
  const soon = await ok<Due>(`${deadlines}?within_days=5`)
  expect(soon.data.map((item) => item.id).sort()).toEqual([old.id, fresh.id].sort())
})

test("経過は追記だけで、訂正は元の記録を残して同じ種類を一度だけ指し、終了した事故には足さない", async () => {
  const { ok, failure, register, entryOf, db, audited } = await setup()
  const incident = await register()
  const entries = `${root}/${incident.id}/entries`
  const original = entryOf(incident.id)
  await ok(entries, original)
  const correction = entryOf(incident.id, {
    corrects_id: original.id,
    body: "Asked the recipient by phone to delete the email.",
  })
  expect(await failure(entries, { ...correction, kind: "recovery" })).toEqual({
    status: 409,
    message: "incident_correction_kind_mismatch",
  })
  await ok(entries, correction)
  expect(await failure(entries, entryOf(incident.id, { corrects_id: original.id }))).toEqual({
    status: 409,
    message: "incident_already_corrected",
  })
  const listed = await ok<{ data: Json[] }>(entries)
  expect(listed.data).toHaveLength(2)
  expect(new Set(listed.data.map((row) => row.id))).toEqual(new Set([original.id, correction.id]))
  expect(listed.data.find((row) => row.id === original.id)).toMatchObject({
    body: original.body,
    corrects_id: null,
  })
  expect(await audited("incident_entry.records.read")).toHaveLength(1)
  await expect(
    db
      .prepare("UPDATE incident_entries SET snapshot_json = snapshot_json WHERE record_id = ?")
      .bind(original.id)
      .run(),
  ).rejects.toThrow(/catalog_revision_immutable/)
  await expect(
    db.prepare("DELETE FROM incident_entries WHERE record_id = ?").bind(original.id).run(),
  ).rejects.toThrow(/catalog_revision_retained/)
  await incident.advance({ status: "closed" })
  expect(await failure(entries, entryOf(incident.id))).toEqual({
    status: 409,
    message: "incident_closed",
  })
  expect(await failure(`${root}/${crypto.randomUUID()}/entries`)).toEqual({
    status: 404,
    message: "incident_not_found",
  })
})

test("判定は人の本人が使った事実とともに記録し、変えるときは理由を求めて前の版を残す", async () => {
  const { ok, failure, register, judgmentOf, send } = await setup()
  const incident = await register()
  const judgments = `${root}/${incident.id}/judgments`
  const delegated = await requestChannel.run("mcp", () => send(judgments, judgmentOf(incident.id)))
  expect(delegated.status).toBe(403)
  expect(((await delegated.json()) as { error: string }).error).toBe(
    "incident_human_decision_required",
  )
  const first = judgmentOf(incident.id)
  expect(await ok(judgments, first)).toEqual({ id: incident.id, revision: 1 })
  const changed = judgmentOf(incident.id, {
    expected_revision: 1,
    result: "reportable",
    facts: "A second recipient was found.",
  })
  expect(await failure(judgments, changed)).toEqual({
    status: 409,
    message: "incident_judgment_reason_required",
  })
  expect(await ok(judgments, { ...changed, reason: "New facts" })).toEqual({
    id: incident.id,
    revision: 2,
  })
  // 事故の版が進むと、前の版を使った判定は記録しない。
  await incident.advance({ affected_people: { estimate: 2, basis: "Two recipients" } })
  expect(
    await failure(judgments, judgmentOf(incident.id, { expected_revision: 2, reason: "Again" })),
  ).toEqual({ status: 409, message: "incident_revision_stale" })
  const detail = await ok<{ judgments: Json[] }>(`${root}/${incident.id}`)
  expect(detail.judgments).toMatchObject([
    { revision: 2, result: "reportable", reason: "New facts", facts: changed.facts },
    { revision: 1, result: "not_reportable", reason: null, facts: first.facts },
  ])
  expect(detail.judgments[0]!.actor_account_id).toBeDefined()
})

test("影響を受けた記録と送った内容は参照だけを受け付け、一覧は概要と参照を返さない", async () => {
  const { ok, failure, register, reportOf, audited } = await setup()
  const incident = await register()
  const copied = incident.move({
    affected_records: [
      { owner: "external/person", id: crypto.randomUUID(), revision: 1, name: "Alex Example" },
    ],
  })
  expect((await failure(root, copied)).status).toBe(400)
  const report = reportOf(incident.id, {
    content: { type: "text", body: "Dear customer, your address was disclosed." },
  })
  expect((await failure(`${root}/${incident.id}/reports`, report)).status).toBe(400)
  const listed = await ok<{ data: Json[] }>(`${root}?id=${incident.id}`)
  expect(listed.data).toHaveLength(1)
  expect(listed.data[0]).not.toHaveProperty("summary")
  expect(listed.data[0]).not.toHaveProperty("affected_records")
  expect(listed.data[0]).not.toHaveProperty("discoverer")
  const reads = await audited("incident.records.read")
  expect(reads).toHaveLength(1)
  expect(JSON.parse(reads[0]!)).toMatchObject({ records: [{ id: incident.id, revision: 1 }] })
  expect(reads[0]).not.toContain("Misdirected")
  const detail = await ok<{ incident: Json; revisions: Json[] }>(`${root}/${incident.id}`)
  expect(detail.incident.affected_records).toEqual(incident.record().affected_records)
  expect(await audited("incident.records.read")).toHaveLength(2)
  expect(await audited("incident_judgment.records.read")).toHaveLength(1)
  expect(await audited("incident_report.records.read")).toHaveLength(1)
})

test("発見した日時と発見者は変えず、発見者の主体と担当者の在籍を確かめる", async () => {
  const { failure, register, ok, send, employeeId } = await setup()
  const incident = await register()
  expect(await failure(root, incident.move({ discovered_at: "2025-04-13T00:00:00.000Z" }))).toEqual(
    { status: 409, message: "incident_content_fixed" },
  )
  expect(
    await failure(root, {
      ...incident.move({}),
      id: crypto.randomUUID(),
      expected_revision: 0,
      discoverer: { type: "principal", principal_id: crypto.randomUUID() },
    }),
  ).toEqual({ status: 404, message: "incident_discoverer_not_found" })
  for (const assignee of [crypto.randomUUID(), "00000000-0000-0000-0000-000000000000"]) {
    expect(await failure(root, incident.move({ assignee_employee_id: assignee }))).toEqual({
      status: 404,
      message: "incident_assignee_not_found",
    })
  }
  expect(await ok(root, incident.move({ assignee_employee_id: employeeId }))).toEqual({
    id: incident.id,
    revision: 2,
  })
  expect(
    await failure(root, {
      ...incident.move({}),
      id: crypto.randomUUID(),
      expected_revision: 0,
      discovered_at: "2099-01-01T00:00:00.000Z",
    }),
  ).toEqual({ status: 409, message: "incident_discovered_in_future" })
  // 会社の暦日に直せない年を受け付けると、期限の一覧と知らせがずっと失敗する。
  const early = await send(root, {
    ...incident.move({}),
    id: crypto.randomUUID(),
    expected_revision: 0,
    discovered_at: "0026-12-20T00:00:00Z",
  })
  expect(early.status).toBe(400)
  expect((await send(deadlines)).status).toBe(200)
})

test("同じ冪等キーの再送は保存済みの版を返し、内容が違えば拒否し、版の競合は後の方を取り消す", async () => {
  const { send, failure, register } = await setup()
  const incident = await register()
  const key = crypto.randomUUID()
  const next = incident.move({ title: "Misdirected email to a customer" })
  const first = await send(root, next, { key })
  expect(await first.json()).toEqual({ id: incident.id, revision: 2 })
  const again = await send(root, { ...next, title: "  Misdirected email to a customer  " }, { key })
  expect(await again.json()).toEqual({ id: incident.id, revision: 2 })
  expect(await failure(root, { ...next, title: "Other" }, { key })).toEqual({
    status: 409,
    message: "idempotency_key_reused",
  })
  expect(await failure(root, incident.move({ title: "Concurrent" }))).toEqual({
    status: 409,
    message: "incident_revision_conflict",
  })
})

test("報告の記録は人の本人が送った相手と内容の参照を残し、訂正は元の記録を残す", async () => {
  const { ok, failure, register, reportOf, send, db, person, fixture } = await setup()
  const file = await attachFile(db, { accountId: person.accountId, at: fixture.at })
  const incident = await register()
  const reports = `${root}/${incident.id}/reports`
  const delegated = await requestChannel.run("mcp", () => send(reports, reportOf(incident.id)))
  expect(delegated.status).toBe(403)
  expect(
    await failure(
      reports,
      reportOf(incident.id, { recipient: { type: "affected_people", description: null } }),
    ),
  ).toEqual({ status: 409, message: "incident_report_recipient_invalid" })
  const wrong = reportOf(incident.id, { kind: "final_report" })
  await ok(reports, wrong)
  const fixed = reportOf(incident.id, {
    kind: "final_report",
    corrects_id: wrong.id,
    content: { type: "attachment", ...file },
  })
  await ok(reports, fixed)
  expect(
    await failure(reports, reportOf(incident.id, { kind: "final_report", corrects_id: wrong.id })),
  ).toEqual({
    status: 409,
    message: "incident_already_corrected",
  })
  const detail = await ok<{ reports: Json[]; deadlines: { final: Json } }>(`${root}/${incident.id}`)
  expect(detail.reports).toHaveLength(2)
  expect(new Set(detail.reports.map((row) => row.id))).toEqual(new Set([wrong.id, fixed.id]))
  expect(detail.deadlines.final.met_at).toBe(fixed.sent_at)
})

test("担当者への通知はSystemの通知で一度だけ届き、満たした期限と担当者のいない事故には送らない", async () => {
  const { ok, failure, register, employeeId, person, fixture, db, reportOf } = await setup()
  const unassigned = await register()
  expect(await failure(`${root}/${unassigned.id}/reminders`, { deadline: "final" })).toEqual({
    status: 409,
    message: "incident_assignee_unset",
  })
  const incident = await register({ assignee_employee_id: employeeId })
  const reminders = `${root}/${incident.id}/reminders`
  const sent = await ok(reminders, { deadline: "final" })
  expect(sent).toEqual({
    incident_id: incident.id,
    deadline: "final",
    due_on: "2025-05-12",
    publication_key: `incident:${incident.id}:final:2025-05-12:${employeeId}`,
  })
  expect(await ok(reminders, { deadline: "final" })).toEqual(sent)
  const successor = fixture.people[1]!
  await incident.advance({ assignee_employee_id: successor.employeeId })
  await ok(reminders, { deadline: "final" })
  const delivered = await db
    .prepare(
      `SELECT delivery.recipient_account_id AS account, message.title AS title, message.source_id AS source
      FROM system_notification_deliveries delivery
      JOIN system_notification_messages message ON message.id = delivery.message_id
      WHERE message.kind = 'incident:deadline_reminded' ORDER BY delivery.rowid`,
    )
    .all<{ account: string; title: string; source: string }>()
  // 担当者を替えた後は、同じ期限でも新しい担当者に届く。
  expect(delivered.results).toEqual(
    [person.accountId, successor.accountId].map((account) => ({
      account,
      title: "事故と漏えいの確報の期限は2025-05-12です",
      source: incident.id,
    })),
  )
  expect(await failure(`${root}/${incident.id}/reminders`, { deadline: "gdpr" })).toEqual({
    status: 409,
    message: "incident_deadline_unavailable",
  })
  await ok(`${root}/${incident.id}/reports`, reportOf(incident.id))
  expect(await failure(reminders, { deadline: "preliminary" })).toEqual({
    status: 409,
    message: "incident_deadline_met",
  })

  // 保存する直前に担当者のアカウントが停止されたら、通知を残さず理由を返す。
  const stopped = await register({ assignee_employee_id: successor.employeeId })
  fixture.context.env.DB = interruptLocalD1(db, /insert into "system_notification_messages"/i, () =>
    suspend(db, successor.accountId),
  )
  expect(await failure(`${root}/${stopped.id}/reminders`, { deadline: "final" })).toEqual({
    status: 409,
    message: "incident_assignee_unavailable",
  })
  expect(
    await db.prepare("SELECT count(*) AS n FROM system_notification_messages").first("n"),
  ).toBe(2)
})

test("データベースも版の連番、最初の状態、発見の固定、古い版の判定、更新と削除を拒む", async () => {
  const { db, register, person } = await setup()
  const incident = await register()
  const insert = (table: string, id: string, revision: number, snapshot: Json) =>
    db
      .prepare(
        `INSERT INTO ${table}(record_id,revision,actor_account_id,request_id,idempotency_key,recorded_at,snapshot_json) VALUES(?,?,?,?,?,?,?)`,
      )
      .bind(
        id,
        revision,
        person.accountId,
        crypto.randomUUID(),
        crypto.randomUUID(),
        new Date().toISOString(),
        JSON.stringify(snapshot),
      )
      .run()
  const next = {
    ...incident.record(),
    expected_revision: 1,
    discovered_at: "2025-04-13T00:00:00.000Z",
  }
  await expect(insert("incident_revisions", incident.id, 2, next)).rejects.toThrow(
    /incident_content_fixed/,
  )
  const closedFirst = { ...incident.record(), id: crypto.randomUUID(), status: "closed" }
  await expect(
    insert("incident_revisions", closedFirst.id as string, 1, closedFirst),
  ).rejects.toThrow(/incident_status_invalid/)
  const stale = {
    id: incident.id,
    incident_id: incident.id,
    expected_revision: 0,
    incident_revision: 2,
    result: "reportable",
    judged_at: discoveredAt,
    facts: "Facts",
    evidence: [],
    reason: null,
  }
  await expect(insert("incident_judgment_revisions", incident.id, 1, stale)).rejects.toThrow(
    /incident_revision_stale/,
  )
  await expect(
    db.prepare("DELETE FROM incident_revisions WHERE record_id = ?").bind(incident.id).run(),
  ).rejects.toThrow(/catalog_revision_retained/)
})

test("移行した従業員を事故の担当にして未割当の一覧から外せる", async () => {
  const api = await setup()
  const { employeeId } = await addMigratedEmployee(api)
  const incident = await api.register({ assignee_employee_id: employeeId })
  expect(await api.ok(deadlines + "?within_days=90&needs_assignment=true")).toMatchObject({
    data: [],
  })
  expect((await api.send(deadlines + "?needs_assignment=false")).status).toBe(200)
  expect((await api.send(root, incident.move({ assignee_employee_id: "EMP 1" }))).status).toBe(400)
  await incident.advance({ assignee_employee_id: null })
})
