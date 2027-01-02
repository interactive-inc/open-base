import { readFileSync, readdirSync } from "node:fs"
import { join } from "node:path"
import { CORE_MIGRATIONS_DIRECTORY } from "@tests/system/core-migrations-directory.test-support"
import { createLocalD1Database } from "@tests/system/create-local-d1-database.test-support"
import { execSql } from "@tests/system/exec-sql.test-support"
import { addMigratedEmployee } from "@tests/company/add-migrated-employee.test-support"
import { expect, test } from "vitest"
import { attachFile } from "@tests/attach-file"
import { employedApiFixture } from "@tests/employed-api"
import { prepareReview } from "@tests/prepare-review"
import { JsonSealer } from "@open-base/core/lib/crypto/json-sealer"
import { SystemSecretValue } from "@open-base/core/system/identity/domain/values/system-secret.value"

type Json = Record<string, unknown>
type Person = Awaited<ReturnType<typeof employedApiFixture>>["fixture"]["people"][number]
type Options = Readonly<{
  as?: Person
  stepUp?: boolean
  procedure?: string
  key?: string
  headers?: Readonly<Record<string, string>>
}>

const procedure = "health_review@1"
const designations = "safety/health/designations"
const records = "safety/health/records"
const accessEvents = "safety/health/access-events"

/** 試験のたびに作る、暗号化の鍵の一覧。実際の鍵をリポジトリに置かない。 */
const recordKeys = () =>
  JSON.stringify({ "1": btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32)))) })

async function setup(keys: string | undefined = recordKeys(), database?: D1Database) {
  const api = await employedApiFixture(
    "/",
    "health,shift,schedule,leave,privacy",
    ["health:designation:read", "health:designation:write"],
    0,
    {
      ...(database ? { DB: database } : {}),
      ...(keys === undefined ? {} : { HEALTH_RECORD_KEYS: keys }),
    },
  )
  const { call, db, fixture } = api
  const now = new Date(fixture.context.env.NOW)
  const today = new Date(now.getTime() + 9 * 3600_000).toISOString().slice(0, 10)
  const [proposer, , , designee] = fixture.people as [Person, Person, Person, Person]
  const stepUp = async (person: Person) => {
    const raw = Array.from(crypto.getRandomValues(new Uint8Array(32)), (byte) =>
      byte.toString(16).padStart(2, "0"),
    ).join("")
    const hash = await new SystemSecretValue({ value: raw }).hash()
    if (hash instanceof Error) {
      throw hash
    }
    await db
      .prepare(`INSERT INTO system_step_up_grants
         (id, account_id, token_hash, method, issued_at, expires_at, last_used_at, revoked_at)
         VALUES (?1, ?2, ?3, 'password', ?4, ?5, NULL, NULL)`)
      .bind(crypto.randomUUID(), person.accountId, hash, now.getTime(), now.getTime() + 300_000)
      .run()
    return { "x-system-step-up": raw }
  }
  const send = async (path: string, body?: unknown, options: Options = {}) => {
    const person = options.as ?? proposer
    const response = await call(
      path,
      body,
      options.key,
      undefined,
      options.procedure,
      person,
      undefined,
      { ...(options.stepUp === false ? {} : await stepUp(person)), ...options.headers },
    )
    const text = await response.text()
    return { status: response.status, text, json: JSON.parse(text) as Json }
  }
  const review = await prepareReview(fixture, call, "health_review")
  const proposal = (scopes: string[]) => ({
    id: crypto.randomUUID(),
    expected_revision: 0,
    employee_id: designee.employeeId,
    role: "occupational_physician",
    scopes,
    status: "proposed",
    acknowledged_on: null as string | null,
    change: { type: "proposed" } as Json,
    reason: "Designated as a handler.",
  })
  /** 案、承認、指定、本人の受諾を経て担当者を指定する。 */
  const designate = async (scopes: string[], employee_id = designee.employeeId) => {
    const proposed = { ...proposal(scopes), employee_id }
    expect(await send(designations, proposed)).toMatchObject({ status: 200 })
    const listed = (await send(`${designations}?id=${proposed.id}`)).json.data as Json[]
    const application = await review.submit(listed[0]!.approval_payload as Json)
    await review.approve(application, 1)
    await review.approve(application, 2)
    const designated = {
      ...proposed,
      expected_revision: 1,
      status: "designated",
      change: { type: "designated", application_number: application.id },
    }
    expect(await send(designations, designated, { procedure })).toMatchObject({ status: 200 })
    const acknowledged = {
      ...designated,
      expected_revision: 2,
      acknowledged_on: today,
      change: { type: "acknowledged" },
    }
    return { designated, acknowledged }
  }
  /** 担当者が預けた原本。 */
  const file = await attachFile(db, { accountId: designee.accountId, at: now })
  const checkup = (employee: unknown): Json => ({
    type: "checkup",
    id: crypto.randomUUID(),
    expected_revision: 0,
    recorded_on: today,
    status: "recorded",
    reason: null,
    employee_id: employee,
    kind: "periodic",
    examined_on: "2024-03-01",
    submitted_on: null,
    result: file,
    abnormal_finding: true,
    opinion: null,
    measure: null,
  })
  const denied = async () =>
    (await db
      .prepare(
        "SELECT count(*) AS total FROM health_access_events WHERE outcome = 'denied' AND records_json = '[]'",
      )
      .first<number>("total"))!
  return {
    ...api,
    file,
    today,
    proposer,
    designee,
    send,
    review,
    proposal,
    designate,
    checkup,
    denied,
  }
}

test("承認と本人の受諾を経た担当者だけが、受け持つ範囲の健康の記録を読み書きする", async () => {
  const { send, designate, designee, proposer, checkup, denied, today, db } = await setup()
  const record = { ...checkup(proposer.employeeId), result_notified_on: "2024-04-01" } as Json
  // 指定の権限を持つ人も、指定を受けていなければ記録に触れられず、拒否が残る。
  expect(await send(records, record)).toMatchObject({
    status: 403,
    text: expect.stringContaining("health_handler_required"),
  })
  expect(await denied()).toBe(1)
  const { acknowledged } = await designate(["checkup"])
  // 引き受ける前から、指定された本人は自分の指定だけを読める。ほかの人には何も返さない。
  const mine = `${designations}?mine=true`
  expect(await send(mine, undefined, { as: designee })).toMatchObject({
    status: 200,
    json: { data: [{ id: acknowledged.id, status: "designated", acknowledged_on: null }] },
  })
  expect((await send(mine)).json.data).toEqual([])
  // 受諾の前と、本人でない人の受諾は通さない。
  expect((await send(records, record, { as: designee })).status).toBe(403)
  expect((await send(designations, acknowledged)).status).toBe(403)
  expect(await send(designations, acknowledged, { as: designee })).toMatchObject({ status: 200 })

  for (const day of ["2024-02-29", "2099-01-01"]) {
    expect(
      (await send(records, { ...record, result_notified_on: day }, { as: designee })).status,
    ).toBe(409)
  }
  const key = crypto.randomUUID()
  expect(await send(records, record, { as: designee, key })).toMatchObject({ status: 200 })
  expect((await send(records, record, { as: designee, key })).status).toBe(200)
  expect(await send(records, checkup(crypto.randomUUID()), { as: designee })).toMatchObject({
    status: 404,
    text: expect.stringContaining("employee_not_found"),
  })

  const listed = await send(`${records}?type=checkup`, undefined, { as: designee })
  expect(listed).toMatchObject({ status: 200, json: { data: [{ id: record.id }] } })
  expect(listed.text).not.toContain("abnormal_finding")
  expect(listed.text).not.toContain("result_notified_on")
  const stored = await db
    .prepare("SELECT snapshot_json FROM health_record_revisions WHERE record_id = ?")
    .bind(record.id)
    .first<string>("snapshot_json")
  expect(stored).not.toContain("2024-04-01")
  const read = await send(`${records}/${String(record.id)}`, undefined, { as: designee })
  expect(read).toMatchObject({
    status: 200,
    json: {
      opinion_due_on: "2024-06-01",
      versions: [{ abnormal_finding: true, result_notified_on: "2024-04-01" }],
    },
  })
  expect(read.json.retain_until).toBe(`${Number(today.slice(0, 4)) + 5}${today.slice(4)}`)
  expect(
    (await send(`${records}/${crypto.randomUUID()}`, undefined, { as: designee })).status,
  ).toBe(404)

  const events = await send(`${accessEvents}?employee_id=${proposer.employeeId}`, undefined, {
    as: designee,
  })
  const actionsOf = (json: Json) => (json.data as Json[]).map((event) => event.action)
  expect(new Set(actionsOf(events.json))).toEqual(new Set(["read", "recorded"]))
  // 従業員を決めない一覧の閲覧と拒否は、絞らないときに読める。
  const all = await send(accessEvents, undefined, { as: designee })
  expect(actionsOf(all.json)).toEqual(expect.arrayContaining(["listed", "audit_read"]))
  expect((await send(accessEvents)).status).toBe(403)
  // Systemの監査には健康の記録の識別子を残さない。
  expect(
    await db
      .prepare("SELECT count(*) AS total FROM system_audit_events WHERE target_id = ?")
      .bind(record.id)
      .first<number>("total"),
  ).toBe(0)
})

test("受け持たない範囲の記録は書けず、面接指導が指す勤務は本人のものだけにする", async () => {
  const { send, designate, designee, proposer, checkup, today, db, file } = await setup()
  const { acknowledged } = await designate(["interview"])
  expect((await send(designations, acknowledged, { as: designee })).status).toBe(200)
  // 受け持たない範囲の記録は、無い記録と同じに見せる。
  expect((await send(records, checkup(proposer.employeeId), { as: designee })).status).toBe(404)

  // 取り込んだ過去勤務を二版置き、後で取消を追加する。
  const shift = {
    id: crypto.randomUUID(),
    employee_id: proposer.employeeId,
    business_date: "2024-03-04",
    starts_at: "2024-03-04T00:00:00.000Z",
    ends_at: "2024-03-04T09:00:00.000Z",
    worked_ms: 32400000,
    pending: null,
  }
  const version = async (revision: number, status: string) =>
    db
      .prepare("INSERT INTO shift_catalog_revisions VALUES(?,?,?,'test',?,?,?)")
      .bind(
        shift.id,
        revision,
        proposer.accountId,
        crypto.randomUUID(),
        shift.ends_at,
        JSON.stringify({ ...shift, status, expected_revision: revision - 1 }),
      )
      .run()
  await version(1, "recorded")
  await version(2, "closed")
  const interview = {
    type: "interview",
    id: crypto.randomUUID(),
    expected_revision: 0,
    recorded_on: today,
    status: "recorded",
    reason: null,
    employee_id: designee.employeeId,
    basis: "long_hours",
    requested_on: "2024-04-02",
    working_time_notified_on: "2024-04-01",
    conducted_on: "2024-04-05",
    working_time: {
      period_from: "2024-03-01",
      period_to: "2024-03-31",
      record_ids: [shift.id],
      record_revisions: [2],
    },
    result: file,
    opinion: null,
    measure: null,
  }
  expect(await send(records, interview, { as: designee })).toMatchObject({
    status: 404,
    text: expect.stringContaining("working_time_not_found"),
  })
  expect(
    (
      await send(
        records,
        { ...interview, employee_id: proposer.employeeId, working_time_notified_on: "2024-03-30" },
        { as: designee },
      )
    ).status,
  ).toBe(409)
  for (const patch of [{ period_from: "2024-03-05" }, { record_revisions: [1] }]) {
    expect(
      (
        await send(
          records,
          {
            ...interview,
            employee_id: proposer.employeeId,
            working_time: { ...interview.working_time, ...patch },
          },
          { as: designee },
        )
      ).status,
    ).toBe(404)
  }
  expect(
    await send(records, { ...interview, employee_id: proposer.employeeId }, { as: designee }),
  ).toMatchObject({ status: 200 })
  await version(3, "void")
  expect(
    (
      await send(
        records,
        {
          ...interview,
          id: crypto.randomUUID(),
          employee_id: proposer.employeeId,
          working_time: { ...interview.working_time, record_revisions: [3] },
        },
        { as: designee },
      )
    ).status,
  ).toBe(404)
  expect(
    (await send(records + "/" + interview.id, undefined, { as: designee })).json,
  ).toMatchObject({
    versions: [{ working_time: { record_ids: [shift.id], record_revisions: [2] } }],
  })
})

test("記録には再認証を求め、解除した担当者を直ちに拒み、鍵が無ければ書かない", async () => {
  const { send, designate, designee, proposer, checkup } = await setup("")
  const { acknowledged } = await designate(["checkup"])
  expect((await send(designations, acknowledged, { as: designee })).status).toBe(200)
  const record = checkup(proposer.employeeId)
  expect((await send(records, record, { as: designee, stepUp: false })).status).toBe(403)
  expect(await send(records, record, { as: designee })).toMatchObject({
    status: 503,
    text: expect.stringContaining("health_record_content_unavailable"),
  })
  const released = {
    ...acknowledged,
    expected_revision: 3,
    status: "released",
    change: { type: "released" },
  }
  expect(await send(designations, released)).toMatchObject({ status: 200 })
  expect((await send(records, record, { as: designee })).status).toBe(403)
})

test("移行した従業員の担当者指定も承認後の本人の受諾を要する", async () => {
  const api = await setup()
  const handler = await addMigratedEmployee(api)
  const { acknowledged } = await api.designate(["checkup"], handler.employeeId)
  const options = { as: handler }
  const url = records + "?type=checkup"
  expect((await api.send(url, undefined, options)).status).toBe(403)
  expect((await api.send(designations, acknowledged, options)).status).toBe(200)
  expect((await api.send(url, undefined, options)).status).toBe(200)
  expect(await api.send(designations + "?mine=true", undefined, options)).toMatchObject({
    status: 200,
    json: { data: [{ employee_id: handler.employeeId }] },
  })
})

test("指定は承認の無い申請と手続きの未設定を拒み、案の取り下げと権限の無い人の案を扱う", async () => {
  const { send, proposal, designee, review } = await setup()
  const proposed = proposal(["checkup"])
  expect((await send(designations, proposed, { as: designee })).status).toBe(403)
  expect(await send(designations, proposed)).toMatchObject({ status: 200 })
  expect(await send(designations, proposal(["checkup"]))).toMatchObject({
    status: 409,
    text: expect.stringContaining("health_designation_open"),
  })
  const listed = (await send(`${designations}?status=proposed`)).json.data as Json[]
  const application = await review.submit(listed[0]!.approval_payload as Json)
  const designated = {
    ...proposed,
    expected_revision: 1,
    status: "designated",
    change: { type: "designated", application_number: application.id },
  }
  expect((await send(designations, designated)).status).toBe(503)
  expect(await send(designations, designated, { procedure })).toMatchObject({
    status: 409,
    text: expect.stringContaining("health_designation_approval_invalid"),
  })
  const withdrawn = {
    ...proposed,
    expected_revision: 1,
    status: "withdrawn",
    change: { type: "withdrawn" },
  }
  expect((await send(designations, withdrawn)).status).toBe(200)
})

test.each([false, true])(
  "本人確認後の健康記録消去は保全と承認を確認し、保存期間内の記録を残す（移行ID=%s）",
  async (migrated) => {
    const files = readdirSync(CORE_MIGRATIONS_DIRECTORY)
      .filter((name) => name.endsWith(".sql"))
      .sort()
    const target = "0170_health_employees.sql"
    const sql = (name: string) => readFileSync(join(CORE_MIGRATIONS_DIRECTORY, name), "utf8")
    const database = migrated
      ? undefined
      : await createLocalD1Database({
          schema: files
            .filter((name) => name < target)
            .map(sql)
            .join("\n"),
        })

    const keys = recordKeys()
    const api = await setup(keys, database)
    const { send, db, call, fixture, grant, role, designee, proposer, designate, checkup } = api
    const { acknowledged } = await designate(["checkup", "interview", "stress_check"])
    const as = { as: designee }
    expect(await send(designations, acknowledged, as)).toMatchObject({ status: 200 })
    await db.batch(
      ["privacy:read", "privacy:write", "privacy:erase", "personal_data:erase"].map(grant),
    )
    await db
      .prepare("INSERT INTO system_role_bindings(id,account_id,role_id,created_at) VALUES(?,?,?,0)")
      .bind(crypto.randomUUID(), designee.accountId, role)
      .run()
    const employee_id = migrated ? (await addMigratedEmployee(api)).employeeId : proposer.employeeId
    const current = checkup(employee_id)
    expect((await send(records, { ...current, employee_id: "invalid id" }, as)).status).toBe(400)
    expect(await send(records, current, as)).toMatchObject({ status: 200 })
    const id = crypto.randomUUID()
    const file = await attachFile(db, { accountId: designee.accountId, at: fixture.at })
    const old = {
      ...current,
      id,
      recorded_on: "2010-01-02",
      examined_on: "2010-01-01",
      result: file,
    }
    const sealed = await JsonSealer.fromEnv(keys, "HEALTH_RECORD_KEYS").sealRecord(
      old,
      Object.keys(old).filter(
        (name) => !["reason", "abnormal_finding", "opinion", "measure"].includes(name),
      ),
      { table: "health_record_revisions", id, revision: 1 },
    )
    if (sealed instanceof Error) {
      throw sealed
    }
    await db.batch([
      db
        .prepare("UPDATE system_attachments SET status='linked',linked_at=? WHERE id=?")
        .bind(fixture.at.getTime(), file.attachment_id),
      db
        .prepare(
          "INSERT INTO health_record_revisions(record_id,revision,actor_account_id,request_id,idempotency_key,recorded_at,snapshot_json) VALUES(?,1,?,?,?,'2010-01-02T00:00:00.000Z',?)",
        )
        .bind(
          id,
          designee.accountId,
          crypto.randomUUID(),
          crypto.randomUUID(),
          JSON.stringify(sealed),
        ),
    ])
    const request = crypto.randomUUID()
    const root = "compliance/privacy-requests"
    const date = new Date(fixture.at.getTime() - 3600000).toISOString()
    expect(
      await send(
        root,
        {
          id: request,
          expected_revision: 0,
          kind: "erasure",
          requester: { type: "employee", employee_id },
          agent: null,
          scope: { description: "Expired records", categories: ["health"] },
          received_at: date,
          due_on: null,
          status: "received",
          proposal: null,
          response: null,
          reason: "Received",
        },
        as,
      ),
    ).toMatchObject({ status: 200 })
    const path = root + "/" + request + "/health-erasures"
    const command = {
      id: crypto.randomUUID(),
      employee_id,
      preservation: "clear",
      preservation_reference: crypto.randomUUID(),
    }
    const options = { ...as, procedure: "health_erasure@1" }
    const preview = { ...command, prepare_approval: true }
    expect((await send(path, preview, options)).status).toBe(409)
    expect(
      await send(
        root + "/" + request + "/verifications",
        {
          id: crypto.randomUUID(),
          expected_revision: 0,
          request_id: request,
          subject: "requester",
          method: "mailed_document",
          result: "verified",
          verified_at: date,
          note: null,
        },
        as,
      ),
    ).toMatchObject({ status: 200 })
    expect((await send(path, preview, { ...options, stepUp: false })).status).not.toBe(200)
    expect(
      (await send(path, { ...preview, employee_id: designee.employeeId }, options)).status,
    ).toBe(409)
    expect(
      await send(path, { ...command, id: crypto.randomUUID(), preservation: "held" }, options),
    ).toMatchObject({
      status: 200,
      json: { outcome: { type: "blocked", reason_kind: "legal_hold" } },
    })
    const candidate = await send(path, preview, options)
    expect(candidate).toMatchObject({
      status: 200,
      json: { counts: { erased: 1, retained: 1 }, document_count: 1 },
    })
    expect(candidate.text).not.toContain(id)
    expect(candidate.text).not.toContain(file.attachment_id)
    const review = await prepareReview(
      fixture,
      (path, body, key, enabled, procedure, person) =>
        call(path, body, key, enabled, procedure, person ?? designee),
      "health_erasure",
    )
    const approval = await review.submit(candidate.json.approval_payload as Json)
    const execute = { ...command, application_number: approval.id }
    expect((await send(path, execute, options)).status).toBe(409)
    await review.approve(approval, 1)
    await review.approve(approval, 2)
    const confirmed = { ...options, key: crypto.randomUUID() }
    const saved = await send(path, execute, confirmed)
    expect(saved).toMatchObject({ status: 200, json: { counts: { erased: 1, retained: 1 } } })
    expect((await send(path, execute, confirmed)).json).toEqual(saved.json)
    expect(saved.text).not.toContain(id)
    const query = "?type=checkup&employee_id=" + encodeURIComponent(employee_id)
    if (database) {
      const snapshot = async () => {
        const tables = [
          "health_record_revisions",
          "health_designation_revisions",
          "health_access_events",
          "health_erasures",
        ]
        const rows = []
        for (const table of tables) {
          const content = await db.prepare("SELECT * FROM " + table + " ORDER BY 1,2").all()
          expect(content.results.length).toBeGreaterThan(0)
          rows.push(content.results)
        }
        const schema = await db
          .prepare(
            "SELECT type,name,sql FROM sqlite_master WHERE tbl_name LIKE 'health_%' AND type IN ('trigger','index') ORDER BY name",
          )
          .all()
        return { rows, schema: schema.results }
      }
      const before = await snapshot()
      const write = () =>
        db
          .prepare(
            "INSERT INTO health_access_events(id,actor_account_id,request_id,occurred_at,action,outcome,subject_employee_id,records_json) VALUES(?,?,?,?,'read','denied',?,'[]')",
          )
          .bind(crypto.randomUUID(), designee.accountId, crypto.randomUUID(), date, "EMP/1:社員")
          .run()
      await expect(write()).rejects.toThrow()
      await execSql(db, sql(target))
      expect(await snapshot()).toEqual(before)
      expect((await db.prepare("PRAGMA foreign_key_check").all()).results).toEqual([])
      await write()
      await expect(db.prepare("DELETE FROM health_record_revisions").run()).rejects.toThrow()
      await expect(db.prepare("DELETE FROM health_access_events").run()).rejects.toThrow()
      await expect(
        db.prepare("UPDATE health_designation_revisions SET recorded_at='x'").run(),
      ).rejects.toThrow()
      await expect(db.prepare("DELETE FROM health_erasures").run()).rejects.toThrow()
      expect((await send(records + query)).status).toBe(403)
      expect((await send(path, execute, confirmed)).json).toEqual(saved.json)
    }
    expect(await send(records + query, undefined, as)).toMatchObject({
      status: 200,
      json: { data: [{ id: current.id, employee_id }] },
    })
    expect(await send(records + "/" + String(current.id), undefined, as)).toMatchObject({
      status: 200,
      json: { versions: [{ abnormal_finding: true }] },
    })
    expect(
      await send(accessEvents + "?employee_id=" + encodeURIComponent(employee_id), undefined, as),
    ).toMatchObject({
      status: 200,
      json: { data: expect.arrayContaining([expect.objectContaining({ action: "read" })]) },
    })
    expect(
      await db
        .prepare("SELECT employee_id FROM health_erasures WHERE record_id=?")
        .bind(id)
        .first("employee_id"),
    ).toBe(employee_id)
    expect(await db.prepare("SELECT count(*) AS n FROM health_record_revisions").first("n")).toBe(1)
    expect(
      await db
        .prepare("SELECT status FROM system_attachments WHERE id=?")
        .bind(file.attachment_id)
        .first("status"),
    ).toBe("erased")
  },
)
