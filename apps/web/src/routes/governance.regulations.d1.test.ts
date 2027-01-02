import { readFileSync, readdirSync } from "node:fs"
import { join } from "node:path"
import { createLocalD1Database } from "@tests/system/create-local-d1-database.test-support"
import { execSql } from "@tests/system/exec-sql.test-support"
import { CORE_MIGRATIONS_DIRECTORY } from "@tests/system/core-migrations-directory.test-support"
import { createContext } from "@open-base/core/lib/database/create-context"
import { expect, test } from "vitest"
import { employedApiFixture } from "@tests/employed-api"
import { prepareReview } from "@tests/prepare-review"
import { interruptLocalD1 } from "@tests/system/interrupt-local-d1.test-support"
import { suspend } from "@open-base/core/messaging/notification/test/notification.test-support"
import { ResolveCompanyBusinessDateService } from "@open-base/core/company/kernel/domain/services/resolve-company-business-date.service"
import { insertPendingAttachment } from "@tests/system/insert-pending-attachment.test-support"
import { insertPendingAttachments } from "@tests/system/insert-pending-attachments.test-support"
import { AttachmentRepository } from "@open-base/core/attachment/attachment/infrastructure/repositories/attachment.repository"
import { ReadOvertimeAgreementCoverage } from "@open-base/core/regulation/regulation/interface/queries/read-overtime-agreement-coverage"
import { ReadEffectiveRegulations } from "@open-base/core/regulation/regulation/interface/queries/read-effective-regulations"

const root = "governance/regulations"
const procedure = "regulation_review@1"
const everything = ["regulation:acknowledge", "regulation:read", "regulation:write"]

type Json = Record<string, unknown>
type Person = Readonly<{ employeeId: string; accountId: string }>
type Listed = Json & { id: string; revision: number; approval_payload: Json | null }

const addDays = (day: string, days: number) => {
  const value = new Date(`${day}T00:00:00Z`)
  value.setUTCDate(value.getUTCDate() + days)
  return value.toISOString().slice(0, 10)
}

async function setup(features = "regulation", permissions = everything, database?: D1Database) {
  const api = await employedApiFixture(
    "/",
    features,
    permissions,
    0,
    database ? { DB: database } : {},
  )
  const { db, fixture, call } = api
  const today = new ResolveCompanyBusinessDateService().resolve({
    now: fixture.context.env.NOW!,
    timeZone: "Asia/Tokyo",
  }) as string
  const employee = fixture.people[3]!
  const role = crypto.randomUUID()
  await db.batch([
    db
      .prepare(
        "INSERT INTO system_iam_roles(id,key,kind,name,created_at,updated_at) VALUES(?,'custom:member','custom','Member',0,0)",
      )
      .bind(role),
    db
      .prepare("INSERT INTO system_iam_role_permissions(role_id,permission_key) VALUES(?,?)")
      .bind(role, "regulation:acknowledge"),
    db
      .prepare("INSERT INTO system_role_bindings(id,account_id,role_id,created_at) VALUES(?,?,?,0)")
      .bind(crypto.randomUUID(), employee.accountId, role),
  ])
  const review = await prepareReview(fixture, call, "regulation_review")
  type Options = { key?: string; procedure?: string | undefined; as?: Person }
  const send = (path: string, body: unknown, options: Options = {}) =>
    call(
      path,
      body,
      options.key,
      undefined,
      "procedure" in options ? options.procedure : procedure,
      (options.as ?? api.person) as never,
    )
  const save = (body: unknown, options: Options = {}) => send(root, body, options)
  const read = async <T = Json>(path: string, as: Person = api.person) => {
    const response = await call(path, undefined, undefined, undefined, procedure, as as never)
    expect(response.status).toBe(200)
    return (await response.json()) as T
  }
  const listed = async (id: string) => (await read<{ data: Listed[] }>(`${root}?id=${id}`)).data[0]!
  /** 下書きの最新の版を申請し、本人以外の二人が承認する。 */
  const approved = async (id: string) => {
    const current = await listed(id)
    const application = await review.submit(current.approval_payload!)
    await review.approve(application, 1)
    await review.approve(application, 2)
    return application.id
  }
  const establish = async (draft: Json, revision: number) =>
    save({
      ...draft,
      expected_revision: revision,
      change: { type: "established", application_number: await approved(draft.id as string) },
      reason: "Approved",
    })
  const event = (id: string, body: unknown, options: Options = {}) =>
    send(`${root}/${id}/events`, body, options)
  const notify = (id: string, revision: number, on = today) =>
    event(id, { kind: "notified", revision, occurred_on: on, method: "electronic", note: null })
  const notified = async (kind: string) =>
    (
      await db
        .prepare(
          `SELECT delivery.recipient_account_id AS account FROM system_notification_deliveries delivery
          JOIN system_notification_messages message ON message.id = delivery.message_id
          WHERE message.kind = ? ORDER BY delivery.recipient_account_id`,
        )
        .bind(kind)
        .all<{ account: string }>()
    ).results.map((row) => row.account)
  return {
    ...api,
    today,
    employee,
    save,
    read,
    listed,
    approved,
    establish,
    event,
    notify,
    notified,
    send,
  }
}

const agreement = (today: string, owner: string, extra: Json = {}) => ({
  id: crypto.randomUUID(),
  expected_revision: 0,
  kind: "overtime_agreement",
  title: "Overtime and holiday work agreement",
  body: "Overtime is limited to the hours below.",
  effective_from: addDays(today, -30),
  effective_until: addDays(today, 10),
  limits: [{ key: "monthly_overtime", label: "Monthly overtime", value: 45, unit: "hours" }],
  documents: [],
  renewal: { owner_employee_id: owner, notice_days: 30 },
  amendment_summary: null,
  change: { type: "drafted" } as Json,
  reason: "Prepare the agreement",
  ...extra,
})

const rules = (today: string, extra: Json = {}) => ({
  id: crypto.randomUUID(),
  expected_revision: 0,
  kind: "work_rules",
  title: "Work rules",
  body: "Working hours are from nine to six.",
  effective_from: addDays(today, -60),
  effective_until: null,
  limits: [],
  documents: [],
  renewal: null,
  amendment_summary: null,
  change: { type: "drafted" } as Json,
  reason: "Prepare the rules",
  ...extra,
})

test("規程は機能のキーで有効にし、参照、変更、確認の権限を分ける", async () => {
  const off = await employedApiFixture("/", "budget", everything, 0)
  expect((await off.call(root)).status).toBe(404)
  const reader = await employedApiFixture("/", "regulation", ["regulation:read"], 0)
  expect((await reader.call(root)).status).toBe(200)
  expect((await reader.call(root, rules("2027-04-01"))).status).toBe(403)
  expect((await reader.call(`${root}/effective`)).status).toBe(403)
  const writer = await employedApiFixture("/", "regulation", ["regulation:write"], 0)
  expect((await writer.call(root, rules("2027-04-01"))).status).toBe(403)
  const member = await employedApiFixture("/", "regulation", ["regulation:acknowledge"], 0)
  expect((await member.call(root)).status).toBe(403)
  expect((await member.call(`${root}/effective`)).status).toBe(200)
  expect((await member.call(`${root}/${crypto.randomUUID()}/events`)).status).toBe(403)
})

test("確定は直前の下書きを本人以外が承認したときだけで、施行した版は変えず改定は新しい版にする", async () => {
  const { save, listed, approved, establish, today, employee, db } = await setup()
  const draft = agreement(today, employee.employeeId)
  const key = crypto.randomUUID()
  for (let i = 0; i < 2; i++) {
    expect(await (await save(draft, { key })).json()).toEqual({ id: draft.id, revision: 1 })
  }
  expect((await save({ ...draft, title: "Other" }, { key })).status).toBe(409)
  expect(await listed(draft.id)).toMatchObject({
    status: "draft",
    version: null,
    established: null,
    approval_payload: {
      regulation_action: "establish",
      regulation_record_id: draft.id,
      regulation_record_revision: 1,
    },
  })
  const unconfigured = await save(
    { ...draft, expected_revision: 1, change: { type: "established", application_number: 1 } },
    { procedure: undefined },
  )
  expect(unconfigured.status).toBe(503)
  // 承認を受けた後に下書きを直すと、その承認では確定できない。
  const early = await approved(draft.id)
  expect((await save({ ...draft, expected_revision: 1, body: "Revised body." })).status).toBe(200)
  const revised = { ...draft, body: "Revised body." }
  const stale = await save({
    ...revised,
    expected_revision: 2,
    change: { type: "established", application_number: early },
  })
  expect(stale.status).toBe(409)
  expect(await stale.text()).toContain("regulation_approval_invalid")
  expect((await establish(revised, 2)).status).toBe(200)
  expect(await listed(draft.id)).toMatchObject({
    revision: 3,
    status: "established",
    version: 1,
    established: { version: 1, revision: 3, effective_until: draft.effective_until },
    approval_payload: null,
  })
  // 改定は要点を持つ下書きで、前の確定の版の施行日より後に施行する。
  const amendment = {
    ...revised,
    expected_revision: 3,
    effective_from: addDays(today, 11),
    effective_until: addDays(today, 376),
    reason: "Renew",
  }
  const missing = await save(amendment)
  expect(missing.status).toBe(409)
  expect(await missing.text()).toContain("regulation_amendment_summary_required")
  const early_start = await save({
    ...amendment,
    effective_from: draft.effective_from,
    amendment_summary: "Renew for a year",
  })
  expect(await early_start.text()).toContain("regulation_effective_from_not_after_previous")
  const renewed = { ...amendment, amendment_summary: "Renew for a year" }
  expect((await save(renewed)).status).toBe(200)
  expect(await listed(draft.id)).toMatchObject({
    revision: 4,
    status: "draft",
    established: { version: 1, revision: 3 },
  })
  // 一度確定した規程は取り消せず、版は上書きも削除もできない。
  const cancel = await save({
    ...renewed,
    expected_revision: 4,
    change: { type: "cancelled" },
    reason: "Drop",
  })
  expect(cancel.status).toBe(409)
  await expect(
    db
      .prepare("UPDATE regulation_revisions SET request_id = 'x' WHERE record_id = ?")
      .bind(draft.id)
      .run(),
  ).rejects.toThrow(/catalog_revision_immutable/)
  await expect(
    db.prepare("DELETE FROM regulation_revisions WHERE record_id = ?").bind(draft.id).run(),
  ).rejects.toThrow(/catalog_revision_retained/)
  expect((await establish(renewed, 4)).status).toBe(200)
  expect(await listed(draft.id)).toMatchObject({ version: 2, established: { version: 2 } })
})

test("下書きでない版からの確定、種類の変更、施行日の逆転はtriggerも拒否する", async () => {
  const { save, today, db, person } = await setup()
  const draft = rules(today)
  expect((await save(draft)).status).toBe(200)
  const insert = (revision: number, snapshot: Json) =>
    db
      .prepare(
        "INSERT INTO regulation_revisions(record_id,revision,actor_account_id,request_id,idempotency_key,recorded_at,snapshot_json) VALUES(?,?,?,?,?,?,?)",
      )
      .bind(
        draft.id,
        revision,
        person.accountId,
        "request",
        crypto.randomUUID(),
        new Date().toISOString(),
        JSON.stringify(snapshot),
      )
      .run()
  const base = {
    ...draft,
    expected_revision: 1,
    status: "draft",
    drafted_by: person.accountId,
    version: null,
    established: null,
  }
  await expect(insert(2, { ...base, kind: "rule" })).rejects.toThrow(/regulation_kind_fixed/)
  await expect(
    insert(2, {
      ...base,
      body: "Changed while establishing.",
      status: "established",
      change: { type: "established", application_number: 1 },
      version: 1,
      established: {
        version: 1,
        revision: 2,
        application_number: 1,
        effective_from: draft.effective_from,
        effective_until: null,
      },
    }),
  ).rejects.toThrow(/regulation_not_draft/)
  await expect(
    insert(2, { ...base, limits: [{ key: "x", label: "x", value: 1, unit: "hours" }] }),
  ).rejects.toThrow()
})

test("周知の記録の無い版は有効な版として渡さず、取り消した周知も数えない", async () => {
  const { save, establish, notify, event, read, today, employee, db } = await setup()
  const draft = rules(today)
  expect((await save(draft)).status).toBe(200)
  // 周知と届出は確定の版だけに記録できる。
  const early = await notify(draft.id, 1)
  expect(early.status).toBe(409)
  expect(await early.text()).toContain("regulation_not_established")
  expect((await establish(draft, 1)).status).toBe(200)
  const before = await read<{ data: Json[]; withheld: Json[] }>(`${root}/effective`)
  expect(before.data).toEqual([])
  expect(before.withheld).toEqual([
    expect.objectContaining({ regulation_id: draft.id, revision: 2, version: 1 }),
  ])
  // 確認の権限だけの人には、周知の無い版の有無を返さない。
  expect((await read<{ withheld: Json[] }>(`${root}/effective`, employee)).withheld).toEqual([])
  expect((await notify(draft.id, 2, addDays(today, 1))).status).toBe(409)
  const notice = await notify(draft.id, 2)
  expect(notice.status).toBe(200)
  const recorded = (await notice.json()) as Json
  const after = await read<{ data: Json[] }>(`${root}/effective`, employee)
  expect(after.data).toEqual([
    expect.objectContaining({
      regulation_id: draft.id,
      revision: 2,
      version: 1,
      notified_on: today,
      acknowledged_at: null,
    }),
  ])
  expect(
    await new ReadEffectiveRegulations(createContext(db)).execute({ on: today, kind: "rule" }),
  ).toEqual({
    effective: [],
    withheld: [],
  })
  expect(
    (await read<{ data: Json[] }>(`${root}/effective?on=${addDays(draft.effective_from, -1)}`))
      .data,
  ).toEqual([])
  const retract = await event(draft.id, {
    kind: "retracted",
    event_id: recorded.id,
    note: "Recorded the wrong date",
  })
  expect(retract.status).toBe(200)
  expect(
    (
      await event(draft.id, {
        kind: "retracted",
        event_id: recorded.id,
        note: "Again",
      })
    ).status,
  ).toBe(409)
  expect((await read<{ data: Json[] }>(`${root}/effective`)).data).toEqual([])
  const events = await read<{ data: Json[] }>(`${root}/${draft.id}/events`)
  expect(events.data.map((item) => item.kind)).toEqual(["notified", "retracted"])
  await expect(
    db.prepare("DELETE FROM regulation_events WHERE regulation_id = ?").bind(draft.id).run(),
  ).rejects.toThrow(/catalog_revision_retained/)
})

test("届出と意見の聴取の事実を記録し、協定の更新の担当者には期間の中だけ知らせる", async () => {
  const { save, establish, event, today, employee, notified, read, person } = await setup()
  for (const owner of [
    "employee-missing",
    crypto.randomUUID(),
    "00000000-0000-0000-0000-000000000000",
    "ffffffff-ffff-ffff-ffff-ffffffffffff",
  ]) {
    const missing = await save(
      agreement(today, person.employeeId, {
        renewal: { owner_employee_id: owner, notice_days: 30 },
      }),
    )
    expect(missing.status).toBe(409)
    expect(await missing.text()).toContain("regulation_renewal_owner_unavailable")
  }
  const draft = agreement(today, employee.employeeId)
  expect((await save(draft)).status).toBe(200)
  const consulted = await event(draft.id, {
    kind: "consulted",
    revision: 1,
    occurred_on: today,
    note: "The majority representative stated no objection.",
  })
  expect(consulted.status).toBe(200)
  expect(
    (await event(draft.id, { kind: "filed", revision: 1, occurred_on: today, note: null })).status,
  ).toBe(409)
  expect((await establish(draft, 1)).status).toBe(200)
  const filed = await event(draft.id, {
    kind: "filed",
    revision: 2,
    occurred_on: today,
    note: "Filed with the labor standards office.",
  })
  expect(filed.status).toBe(200)
  const key = crypto.randomUUID()
  const remind = { kind: "reminded", revision: 2, note: null }
  const first = await event(draft.id, remind, { key })
  expect(first.status).toBe(200)
  expect(await first.json()).toMatchObject({ kind: "reminded", employee_id: employee.employeeId })
  expect((await event(draft.id, remind, { key })).status).toBe(200)
  expect(await notified("regulation:renewal_reminded")).toEqual([employee.accountId])
  // 終了日の notice_days 日前より前は知らせない。
  const later = agreement(today, employee.employeeId, { effective_until: addDays(today, 60) })
  expect((await save(later)).status).toBe(200)
  expect((await establish(later, 1)).status).toBe(200)
  const tooEarly = await event(later.id, remind)
  expect(tooEarly.status).toBe(409)
  expect(await tooEarly.text()).toContain("regulation_renewal_unavailable")
  const events = await read<{ data: Json[] }>(`${root}/${draft.id}/events`)
  expect(events.data.map((item) => item.kind)).toEqual(["consulted", "filed", "reminded"])
  const expiring = await read<{ data: Json[] }>(`${root}?expires_by=${addDays(today, 10)}`)
  expect(expiring.data.map((item) => item.id)).toEqual([draft.id])
})

test("従業員は周知を記録した確定の版だけを一度確認し、参照の権限を持つ人が確認を読む", async () => {
  const { save, establish, notify, send, read, today, employee } = await setup()
  const draft = rules(today)
  expect((await save(draft)).status).toBe(200)
  expect((await establish(draft, 1)).status).toBe(200)
  const path = `${root}/${draft.id}/acknowledgments`
  const unnoticed = await send(path, { revision: 2 }, { as: employee })
  expect(unnoticed.status).toBe(404)
  expect((await notify(draft.id, 2)).status).toBe(200)
  expect((await send(path, { revision: 1 }, { as: employee })).status).toBe(404)
  const first = await send(path, { revision: 2 }, { as: employee })
  expect(first.status).toBe(200)
  const acknowledged = (await first.json()) as Json
  expect(acknowledged).toMatchObject({ revision: 2, employee_id: employee.employeeId })
  expect(await (await send(path, { revision: 2 }, { as: employee })).json()).toEqual(acknowledged)
  expect((await read<{ data: Json[] }>(`${root}/effective`, employee)).data).toEqual([
    expect.objectContaining({ acknowledged_at: acknowledged.acknowledged_at }),
  ])
  const response = await send(path, undefined, { as: employee })
  expect(response.status).toBe(403)
  expect((await read<{ data: Json[] }>(path)).data).toEqual([acknowledged])
})

test("周知ごとの対象者を日付で固定し、取り消していない対象者だけで確認済みと未確認を集計する", async () => {
  const { save, establish, send, event, read, today, person, employee } = await setup()
  const draft = rules(today)
  expect((await save(draft)).status).toBe(200)
  expect((await establish(draft, 1)).status).toBe(200)
  const path = `${root}/${draft.id}/acknowledgments`
  const coverage = `${path}?coverage_revision=2`
  expect((await send(`${path}?coverage_revision=1`, undefined)).status).toBe(404)
  expect((await send(`${path}?coverage_revision=9`, undefined)).status).toBe(404)
  const notify = (ids: string[], key = crypto.randomUUID()) =>
    event(
      draft.id,
      {
        kind: "notified",
        revision: 2,
        occurred_on: today,
        method: "delivery",
        note: null,
        target_employee_ids: ids,
      },
      { key },
    )
  const targets = [person.employeeId, employee.employeeId]
  expect((await notify([crypto.randomUUID()])).status).toBe(409)
  expect((await notify([employee.employeeId, employee.employeeId])).status).toBe(400)
  const key = crypto.randomUUID()
  const notice = await notify(targets, key)
  expect(notice.status).toBe(200)
  const original = (await notice.json()) as Json
  expect(await (await notify(targets.toReversed(), key)).json()).toEqual(original)
  expect((await notify([employee.employeeId], key)).status).toBe(409)
  expect((await notify([employee.employeeId])).status).toBe(200)
  expect((await send(coverage, undefined, { as: employee })).status).toBe(403)
  expect(await read(coverage)).toMatchObject({
    coverage: { target_count: 2, pending_employee_ids: targets.toSorted() },
  })
  expect((await send(path, { revision: 2 }, { as: employee })).status).toBe(200)
  expect(await read(coverage)).toMatchObject({
    coverage: { acknowledged_count: 1, pending_employee_ids: [person.employeeId] },
  })
  expect(
    (await event(draft.id, { kind: "retracted", event_id: original.id, note: "Correction" }))
      .status,
  ).toBe(200)
  expect(await read(coverage)).toMatchObject({
    coverage: { target_count: 1, acknowledged_count: 1, pending_employee_ids: [] },
  })
})

test("原本はSystemの添付の内容と名前で固定し、版と同じバッチで紐付ける", async () => {
  const api = await setup()
  const attachments = new AttachmentRepository(createContext(api.db))
  const upload = async (name: string) => {
    const id = crypto.randomUUID()
    await insertPendingAttachment(api.db, {
      id,
      ownerAccountId: api.person.accountId,
      fileName: `${name}.pdf`,
      plaintextSha256: "a".repeat(64),
      at: api.fixture.at,
    })
    return {
      attachment_id: id,
      sha256: "a".repeat(64),
      file_name: `${name}.pdf`,
      content_type: "application/pdf",
      byte_size: 100,
    }
  }
  const original = await upload("rules")
  const draft = rules(api.today, { documents: [{ ...original, sha256: "b".repeat(64) }] })
  const wrong = await api.save(draft)
  expect(wrong.status).toBe(409)
  expect(await wrong.text()).toContain("regulation_document_invalid")
  expect((await api.save({ ...draft, documents: [original] })).status).toBe(200)
  expect(await attachments.findById(original.attachment_id)).toMatchObject({ status: "linked" })
  expect((await api.establish({ ...draft, documents: [original] }, 1)).status).toBe(200)
  const document = await upload("receipt")
  const filing = { kind: "filed", revision: 2, occurred_on: api.today, note: null, document }
  const key = crypto.randomUUID()
  const wrongFile = await api.event(
    draft.id,
    { ...filing, document: { ...document, file_name: "altered.pdf" } },
    { key },
  )
  expect(wrongFile.status).toBe(409)
  expect(await attachments.findById(document.attachment_id)).toMatchObject({ status: "pending" })
  const filed = await api.event(draft.id, filing, { key })
  expect(filed.status).toBe(200)
  expect(await attachments.findById(document.attachment_id)).toMatchObject({ status: "linked" })
  expect(await (await api.event(draft.id, filing, { key })).json()).toEqual(await filed.json())
  expect((await api.event(draft.id, { ...filing, document: original }, { key })).status).toBe(409)
})

test("合計の上限までの原本を、1回で紐付ける", async () => {
  const { save, today, db, person, fixture } = await setup()
  const documents = await insertPendingAttachments(db, {
    count: 20,
    ownerAccountId: person.accountId,
    at: fixture.at,
  })
  expect((await save(rules(today, { documents }))).status).toBe(200)
  expect(
    await db
      .prepare("SELECT count(*) AS linked FROM system_attachments WHERE status = 'linked'")
      .first("linked"),
  ).toBe(20)
})

test("題名に改行やタブのある協定も、更新の担当者に空白へ替えた題名で知らせる", async () => {
  const { save, establish, event, today, employee, db } = await setup()
  const draft = agreement(today, employee.employeeId, { title: "Overtime\n\tagreement" })
  expect((await save(draft)).status).toBe(200)
  expect((await establish(draft, 1)).status).toBe(200)
  expect((await event(draft.id, { kind: "reminded", revision: 2, note: null })).status).toBe(200)
  expect(
    await db
      .prepare(
        "SELECT title FROM system_notification_messages WHERE kind = 'regulation:renewal_reminded'",
      )
      .first(),
  ).toEqual({ title: "Overtime agreement" })
})

test("保存する直前に更新の担当者のアカウントが停止されたら、知らせた記録も残さず理由を返す", async () => {
  const { save, establish, event, today, employee, db, fixture, notified } = await setup()
  const draft = agreement(today, employee.employeeId)
  expect((await save(draft)).status).toBe(200)
  expect((await establish(draft, 1)).status).toBe(200)
  fixture.context.env.DB = interruptLocalD1(db, /insert into "system_notification_messages"/i, () =>
    suspend(db, employee.accountId),
  )
  const refused = await event(draft.id, { kind: "reminded", revision: 2, note: null })
  expect(refused.status).toBe(409)
  expect(await refused.text()).toContain("regulation_renewal_owner_unavailable")
  expect(await notified("regulation:renewal_reminded")).toEqual([])
  expect(await db.prepare("SELECT count(*) AS n FROM regulation_events").first("n")).toBe(0)
})

test("周知を記録した有効な規程が100件を超えても一覧を返す", async () => {
  const { save, establish, notify, send, read, today, db } = await setup()
  const draft = rules(today)
  expect((await save(draft)).status).toBe(200)
  expect((await establish(draft, 1)).status).toBe(200)
  expect((await notify(draft.id, 2)).status).toBe(200)
  expect((await send(`${root}/${draft.id}/acknowledgments`, { revision: 2 })).status).toBe(200)
  const ids = JSON.stringify(Array.from({ length: 100 }, () => crypto.randomUUID()))
  const copyRevision = (revision: number) =>
    db
      .prepare(
        `INSERT INTO regulation_revisions
          SELECT item.value, revision, actor_account_id, request_id,
            printf('%s%d', substr(item.value, 1, 35), revision), recorded_at,
            json_set(snapshot_json, '$.id', item.value)
          FROM regulation_revisions, json_each(?) item WHERE record_id = ? AND revision = ?`,
      )
      .bind(ids, draft.id, revision)
  await db.batch([
    copyRevision(1),
    copyRevision(2),
    db
      .prepare(
        `INSERT INTO regulation_events
          SELECT item.value, item.value, revision, kind, occurred_on, method, note, employee_id,
            retracts_id, actor_account_id, request_id, item.value, recorded_at, target_employee_ids_json, document_json
          FROM regulation_events, json_each(?) item WHERE regulation_id = ?`,
      )
      .bind(ids, draft.id),
  ])
  const effective = await read<{ data: Json[] }>(`${root}/effective`)
  expect(effective.data).toHaveLength(101)
  expect(
    effective.data
      .filter((item) => item.acknowledged_at !== null)
      .map((item) => item.regulation_id),
  ).toEqual([draft.id])
})

test("勤務日ごとの協定の版を選び、届出・本人周知の不足と取消を検出する", async () => {
  const { db, today, person, employee, save, establish, event } = await setup()
  const draft = agreement(today, person.employeeId)
  expect((await save(draft)).status).toBe(200)
  expect((await establish(draft, 1)).status).toBe(200)
  const amendment = {
    ...draft,
    expected_revision: 2,
    effective_from: addDays(today, 1),
    effective_until: addDays(today, 100),
    amendment_summary: "Renew",
  }
  expect((await save(amendment)).status).toBe(200)
  expect((await establish(amendment, 3)).status).toBe(200)
  const filing = await event(draft.id, {
    kind: "filed",
    revision: 2,
    occurred_on: today,
    note: null,
  })
  expect(filing.status).toBe(200)
  expect(
    (
      await event(draft.id, {
        kind: "notified",
        revision: 2,
        occurred_on: today,
        method: "delivery",
        target_employee_ids: [person.employeeId],
        note: null,
      })
    ).status,
  ).toBe(200)
  const query = new ReadOvertimeAgreementCoverage(createContext(db))
  const read = async () =>
    query.read(
      (
        await query
          .prepare({ from: today.slice(0, 7), to: amendment.effective_from.slice(0, 7) })
          .all()
      ).results,
    )
  const check = await read()
  expect(check(person.employeeId, today)).toMatchObject({
    status: "matched",
    candidates: [{ revision: 2, limits: draft.limits, missing: [] }],
  })
  expect(check(employee.employeeId, today)).toMatchObject({
    status: "review",
    candidates: [{ missing: ["employee_notice"] }],
  })
  expect(check(person.employeeId, amendment.effective_from)).toMatchObject({
    status: "review",
    candidates: [{ revision: 4, missing: ["filing", "employee_notice"] }],
  })
  expect(
    (
      await event(draft.id, {
        kind: "retracted",
        event_id: ((await filing.json()) as Json).id,
        note: "Correction",
      })
    ).status,
  ).toBe(200)
  expect((await read())(person.employeeId, today)).toMatchObject({
    status: "review",
    candidates: [{ missing: ["filing"] }],
  })
})

test("従業員IDの移行で規程の原本・周知と取消の順・確認・通知・監査を保ち、短いIDも記録できる", async () => {
  const name = "0172_regulation_employees.sql"
  const source = (file: string) => readFileSync(join(CORE_MIGRATIONS_DIRECTORY, file), "utf8")
  const schema = readdirSync(CORE_MIGRATIONS_DIRECTORY)
    .filter((file) => file.endsWith(".sql") && file < name)
    .sort()
    .map(source)
    .join("\n")
  const db = await createLocalD1Database({ schema })
  const { save, establish, event, employee, send, today, person, fixture } = await setup(
    "regulation",
    everything,
    db,
  )
  const upload = async (name: string) => {
    const document = {
      attachment_id: crypto.randomUUID(),
      file_name: name,
      sha256: "a".repeat(64),
      content_type: "application/pdf",
      byte_size: 100,
    }
    await insertPendingAttachment(db, {
      id: document.attachment_id,
      ownerAccountId: person.accountId,
      fileName: name,
      plaintextSha256: document.sha256,
      at: fixture.at,
    })
    return document
  }
  const draft = agreement(today, employee.employeeId, {
    documents: [await upload("agreement.pdf")],
  })
  expect((await save(draft)).status).toBe(200)
  expect((await establish(draft, 1)).status).toBe(200)
  const filing = {
    kind: "filed",
    revision: 2,
    occurred_on: today,
    note: null,
    document: await upload("filing.pdf"),
  }
  expect((await event(draft.id, filing)).status).toBe(200)
  const notice = {
    kind: "notified",
    revision: 2,
    method: "electronic",
    target_employee_ids: [employee.employeeId],
    occurred_on: today,
    note: null,
  }
  const first = await event(draft.id, notice)
  expect(first.status).toBe(200)
  expect(
    (
      await event(draft.id, {
        kind: "retracted",
        event_id: ((await first.json()) as Json).id,
        note: "Wrong recipient",
      })
    ).status,
  ).toBe(200)
  expect((await event(draft.id, notice)).status).toBe(200)
  expect((await event(draft.id, { kind: "reminded", revision: 2, note: null })).status).toBe(200)
  const ack = `${root}/${draft.id}/acknowledgments`
  expect((await send(ack, { revision: 2 }, { as: employee })).status).toBe(200)
  const snapshot = async () =>
    Promise.all(
      [
        "SELECT * FROM regulation_revisions ORDER BY record_id,revision",
        "SELECT rowid,* FROM regulation_events ORDER BY rowid",
        "SELECT * FROM regulation_acknowledgments ORDER BY employee_id",
        "SELECT * FROM system_audit_events ORDER BY rowid",
        "SELECT * FROM system_attachments ORDER BY id",
        "SELECT * FROM system_notification_deliveries ORDER BY rowid",
        "SELECT type,name FROM sqlite_master WHERE name LIKE 'regulation_%' ORDER BY name",
      ].map(async (query) => (await db.prepare(query).all()).results),
    )
  const original = await snapshot()
  await execSql(db, source(name))
  expect(await snapshot()).toEqual(original)
  expect((await send(ack, { revision: 2 }, { as: employee })).status).toBe(200)
  const id = crypto.randomUUID()
  const target = "EMP-007"
  const copy = (revision: number) =>
    db
      .prepare(`INSERT INTO regulation_revisions
    SELECT ?1,revision,actor_account_id,request_id,?2,recorded_at,
    json_set(snapshot_json,'$.id',?1,'$.renewal.owner_employee_id',?3)
    FROM regulation_revisions WHERE record_id=?4 AND revision=?5`)
      .bind(id, crypto.randomUUID(), target, draft.id, revision)
  await db.batch([copy(1), copy(2)])
  const reminder = (owner: string) =>
    db
      .prepare(`INSERT INTO regulation_events
    SELECT ?1,?2,revision,kind,occurred_on,method,note,?3,retracts_id,actor_account_id,request_id,?4,recorded_at,target_employee_ids_json,document_json
    FROM regulation_events WHERE kind='reminded' AND regulation_id=?5`)
      .bind(crypto.randomUUID(), id, owner, crypto.randomUUID(), draft.id)
      .run()
  await reminder(target)
  await expect(reminder("different-owner")).rejects.toThrow(/renewal/)
  const confirm = (employeeId: string) =>
    db
      .prepare("INSERT INTO regulation_acknowledgments VALUES(?,2,?,?,?,?,?)")
      .bind(id, employeeId, person.accountId, crypto.randomUUID(), crypto.randomUUID(), today)
      .run()
  await expect(confirm(target)).rejects.toThrow(/regulation_acknowledgment_rejected/)
  await db
    .prepare(`INSERT INTO regulation_events
    SELECT ?1,?2,revision,kind,occurred_on,method,note,employee_id,retracts_id,actor_account_id,request_id,?3,recorded_at,json_array(?4),document_json
    FROM regulation_events WHERE kind='notified' AND regulation_id=?5 LIMIT 1`)
    .bind(crypto.randomUUID(), id, crypto.randomUUID(), target, draft.id)
    .run()
  await confirm(target)
  await expect(confirm(target)).rejects.toThrow()
  await expect(confirm("")).rejects.toThrow()
  await expect(db.prepare("DELETE FROM regulation_events").run()).rejects.toThrow(
    /catalog_revision_retained/,
  )
  expect((await db.prepare("PRAGMA foreign_key_check").all()).results).toEqual([])
})
