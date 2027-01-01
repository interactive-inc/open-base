import { expect, test } from "vitest"
import { app } from "@/api/app"
import { requestChannel } from "@/lib/request-channel"
import { JsonSealer } from "@open-base/core/lib/crypto/json-sealer"
import { SystemSecretValue } from "@open-base/core/system/identity/domain/values/system-secret.value"
import {
  accessEvents,
  contentKeysOf,
  contents,
  designations,
  entries,
  followUps,
  handlers,
  notices,
  procedure,
  reports,
  revisions,
  setup,
  submissionOf,
  submissions,
  type Json,
} from "@tests/whistleblowing-fixture"

test("受け付けは送った人のアカウント、セッション、IPアドレス、要求の識別子を残さず、Systemの監査にも残さない", async () => {
  const { send, rows, count, fixture, approverA } = await setup()
  const before = {
    audit: await count("system_audit_events"),
    controls: await count("system_operation_controls"),
  }
  const key = crypto.randomUUID()
  const ip = "203.0.113.77"
  const external = "external-request-42"
  const body = submissionOf({ personnel_action_ids: [crypto.randomUUID()] })
  const response = await send(submissions, body, {
    as: approverA,
    key,
    headers: { "cf-connecting-ip": ip, "x-request-id": external, "x-open-base-client": "cli" },
  })
  expect(response.status).toBe(200)
  expect(response.headers.get("x-request-id")).toBeNull()
  expect(response.headers.get("cache-control")).toBe("no-store")
  const receipt = (await response.json()) as { follow_up_code: string; replayed: boolean }
  expect(receipt.follow_up_code).toMatch(/^([0-9A-Z]{4}-){7}[0-9A-Z]{4}$/u)
  expect(receipt.replayed).toBe(false)

  // 通報の表は識別子、受け付けた日、番号のハッシュ、中身だけを持つ。
  const columns = (
    await fixture.database
      .prepare("PRAGMA table_info(whistleblowing_reports)")
      .all<{ name: string }>()
  ).results.map((column) => column.name)
  expect(columns).toEqual(["id", "received_on", "follow_up_code_sha256", "content_json"])
  const stored = JSON.stringify(
    await Promise.all(
      [
        "whistleblowing_reports",
        "whistleblowing_request_keys",
        "whistleblowing_access_events",
        "whistleblowing_follow_up_failures",
      ].map(rows),
    ),
  )
  for (const person of fixture.people) {
    expect(stored).not.toContain(String(person.accountId))
    expect(stored).not.toContain(String(person.employeeId))
  }
  for (const value of [
    ip,
    external,
    key,
    receipt.follow_up_code,
    receipt.follow_up_code.replaceAll("-", ""),
  ]) {
    expect(stored).not.toContain(value)
  }
  const [event] = await rows("whistleblowing_access_events")
  expect(event).toMatchObject({
    actor: "reporter",
    actor_account_id: null,
    request_id: null,
    occurred_at: null,
    action: "submitted",
    outcome: "succeeded",
  })
  // 同じ要求について、Systemの監査にも操作の統制の記録にも行を足さない。
  expect(await count("system_audit_events")).toBe(before.audit)
  expect(await count("system_operation_controls")).toBe(before.controls)

  // 応答が届かなかった再送には同じ番号を返し、内容が違えば拒否する。
  const again = await send(submissions, body, { as: approverA, key })
  expect(await again.json()).toEqual({ ...receipt, replayed: true })
  expect((await send(submissions, submissionOf(), { as: approverA, key })).status).toBe(409)
  expect(await count("whistleblowing_reports")).toBe(1)
  // 冪等キーが無ければ受け付けない。名乗りの区分に余分な値は持たせない。
  expect((await send(submissions, body, { as: approverA, key: "not-a-uuid" })).status).toBe(400)
  expect(
    (
      await send(
        submissions,
        submissionOf({ identity: { type: "anonymous", account_id: String(approverA.accountId) } }),
        { as: approverA },
      )
    ).status,
  ).toBe(400)
})

test("確認の番号で状態と通報者への通知を読み、情報を足し、誤った番号は断って上限で止める", async () => {
  const { send, ok, failure, submit, rows, count, db, now } = await setup()
  const report = await submit()
  const check = (code: string, extra: Json = {}) => ({
    code,
    message: null,
    personnel_action_ids: [],
    ...extra,
  })
  expect(await ok(followUps, check(report.follow_up_code.toLowerCase()))).toEqual({
    kind: "public_interest",
    received_on: report.received_on,
    status: "received",
    notices: [],
    added: null,
  })
  // 情報を足すときは冪等キーを求め、同じキーの再送は同じ番号を返す。
  const addition = check(report.follow_up_code, { message: "More details." })
  const key = crypto.randomUUID()
  expect((await ok(followUps, addition, { key })).added).toEqual({ sequence: 1 })
  expect((await ok(followUps, addition, { key })).added).toEqual({ sequence: 1 })
  expect(await failure(followUps, { ...addition, message: "Other." }, { key })).toEqual({
    status: 409,
    message: "idempotency_key_reused",
  })
  expect(await count("whistleblowing_reporter_messages")).toBe(1)

  // 誤った番号は見つからないとし、時刻だけを数える。
  const wrong = "0000-0000-0000-0000-0000-0000-0000-0000"
  expect(await failure(followUps, check(wrong))).toEqual({
    status: 404,
    message: "follow_up_code_invalid",
  })
  const failures = await rows("whistleblowing_follow_up_failures")
  expect(failures).toHaveLength(1)
  expect(Object.keys(failures[0]!).sort()).toEqual(["failed_at", "id"])
  // 窓の中の誤りが上限に達すると、正しい番号でも断る。
  await db.batch(
    Array.from({ length: 100 - 1 }, () =>
      db
        .prepare("INSERT INTO whistleblowing_follow_up_failures (failed_at) VALUES (?1)")
        .bind(now.getTime()),
    ),
  )
  expect(await failure(followUps, check(report.follow_up_code))).toEqual({
    status: 429,
    message: "follow_up_limited",
  })
  expect((await send(followUps, check(report.follow_up_code), { key: "not-a-uuid" })).status).toBe(
    400,
  )
})

test("担当者の指定は案、承認、本人の受諾で決まり、解除も承認を経て、版の履歴をSystemの監査とともに残す", async () => {
  const { ok, failure, designate, designee, approverA, proposer, count, review } = await setup()
  const auditBefore = await count("system_audit_events")
  const designation = await designate(designee)
  // 受諾する前は担当者として扱わない。
  expect(await failure(reports, undefined, { as: designee })).toEqual({
    status: 403,
    message: "whistleblowing_handler_required",
  })
  // 引き受ける前から、指定された本人は自分の指定だけを読める。ほかの人には何も返さない。
  expect(await ok(`${designations}?mine=true`, undefined, { as: designee })).toMatchObject({
    data: [{ id: designation.id, status: "designated", acknowledged_on: null }],
  })
  expect(await ok(`${designations}?mine=true`)).toMatchObject({ data: [] })
  // 受諾は指定された本人だけが行う。
  expect(
    await failure(
      designations,
      {
        ...designation.record(),
        expected_revision: 2,
        acknowledged_on: (await designation.today()) as string,
        change: { type: "acknowledged" },
      },
      { as: approverA, stepUp: true },
    ),
  ).toEqual({ status: 403, message: "whistleblowing_designation_acknowledger_mismatch" })
  const acknowledged = await designation.acknowledge()
  const history = await ok<{
    data: Array<{ revision: number; status: string; actor_account_id: string }>
  }>(`${designations}?id=${designation.id}&history=true`)
  expect(history.data.map((row) => [row.revision, row.status])).toEqual([
    [3, "designated"],
    [2, "designated"],
    [1, "proposed"],
  ])
  expect(history.data[0]?.actor_account_id).toBe(String(designee.accountId))
  expect(await count("system_audit_events")).toBeGreaterThan(auditBefore)
  // 在籍する人なら権限なしに担当者の一覧を読める。
  const listed = await ok<{ data: Array<{ employee_id: string; kinds: string[] }> }>(
    handlers,
    undefined,
    {
      as: approverA,
    },
  )
  expect(listed.data).toEqual([
    expect.objectContaining({
      employee_id: String(designee.employeeId),
      kinds: ["public_interest", "power_harassment"],
    }),
  ])
  expect((await ok(reports, undefined, { as: designee })).data).toEqual([])

  // 同じ従業員に終わっていない指定は一つだけ。
  expect(
    await failure(
      designations,
      {
        ...acknowledged,
        id: crypto.randomUUID(),
        expected_revision: 0,
        status: "proposed",
        acknowledged_on: null,
        change: { type: "proposed" },
      },
      { stepUp: true },
    ),
  ).toEqual({ status: 409, message: "whistleblowing_designation_open" })
  // 指定の権限が無ければ案を書けない。担当者自身も解除の案を書けない。
  expect(
    await failure(
      designations,
      {
        ...acknowledged,
        expected_revision: 3,
        status: "release_proposed",
        change: { type: "release_proposed" },
      },
      { as: designee, stepUp: true },
    ),
  ).toEqual({ status: 403, message: "permission_required" })

  // 解除は案と承認を経る。承認の番号が無ければ記録しない。
  await designation.advance({ status: "release_proposed", change: { type: "release_proposed" } })
  expect((await ok(reports, undefined, { as: designee })).data).toEqual([])
  const application = await review.submit(
    (await ok<{ data: Array<{ approval_payload: Json }> }>(`${designations}?id=${designation.id}`))
      .data[0]!.approval_payload,
  )
  expect(
    await failure(
      designations,
      {
        ...designation.record(),
        expected_revision: 4,
        status: "released",
        change: { type: "released", application_number: application.id },
      },
      { stepUp: true, procedure },
    ),
  ).toEqual({ status: 409, message: "whistleblowing_approval_invalid" })
  await review.approve(application, 1)
  await review.approve(application, 2)
  await designation.advance(
    { status: "released", change: { type: "released", application_number: application.id } },
    { procedure },
  )
  expect(await failure(reports, undefined, { as: designee })).toEqual({
    status: 403,
    message: "whistleblowing_handler_required",
  })
  expect((await ok<{ data: unknown[] }>(handlers, undefined, { as: proposer })).data).toEqual([])
})

test("名簿にいない従業員は、すべて0のUUIDでも担当者に指定できない", async () => {
  const { failure } = await setup()
  for (const employeeId of [crypto.randomUUID(), "00000000-0000-0000-0000-000000000000"]) {
    const designation = {
      id: crypto.randomUUID(),
      expected_revision: 0,
      employee_id: employeeId,
      kinds: ["public_interest"],
      status: "proposed",
      acknowledged_on: null,
      change: { type: "proposed" },
      reason: "Designated as a handler.",
    }
    expect(await failure(designations, designation, { stepUp: true })).toEqual({
      status: 404,
      message: "employee_not_found",
    })
  }
})

test("担当者でない人は管理者、指定の権限を持つ人、AI、機械用資格情報のどれでも通報の中身に触れられない", async () => {
  const fixture = await setup()
  const { failure, designate, designee, approverB, proposer, submit, db, rows, send } = fixture
  const report = await submit()
  await (await designate(designee)).acknowledge()
  const root = await db
    .prepare("SELECT id FROM system_iam_roles WHERE key = 'company:root'")
    .first<{ id: string }>()
  expect(root).not.toBeNull()
  for (const person of [approverB, proposer]) {
    await db
      .prepare("INSERT INTO system_role_bindings(id,account_id,role_id,created_at) VALUES(?,?,?,0)")
      .bind(crypto.randomUUID(), person.accountId, root!.id)
      .run()
  }
  const revision = {
    id: report.id,
    expected_revision: 0,
    status: "investigating",
    outcome: null,
    reason: "Started.",
  }
  const entry = {
    id: crypto.randomUUID(),
    expected_revision: 0,
    report_id: report.id,
    kind: "investigation",
    occurred_on: report.received_on,
    body: "Interviewed someone.",
    corrects_id: null,
  }
  const attempts: Array<[string, unknown]> = [
    [reports, undefined],
    [`${contents}?report=${report.id}`, undefined],
    [revisions, revision],
    [entries, entry],
    [`${accessEvents}?report=${report.id}`, undefined],
  ]
  const denied = { status: 403, message: "whistleblowing_handler_required" }
  // 管理者のロールと、指定と周知のすべての権限を持つ人も担当者でなければ拒否する。
  for (const person of [approverB, proposer]) {
    for (const [path, body] of attempts) {
      expect(await failure(path, body, { as: person, stepUp: true })).toEqual(denied)
    }
  }
  const recorded = await rows("whistleblowing_access_events")
  const deniedRows = recorded.filter((row) => row.outcome === "denied")
  expect(deniedRows).toHaveLength(attempts.length * 2)
  expect(new Set(deniedRows.map((row) => row.actor))).toEqual(new Set(["other"]))
  expect(new Set(deniedRows.map((row) => row.actor_account_id))).toEqual(
    new Set([String(approverB.accountId), String(proposer.accountId)]),
  )
  expect(deniedRows.every((row) => row.records_json === "[]")).toBe(true)

  // 担当者本人のセッションでも、リモートMCPを経た要求は人の代理のAIとして読み取りも拒否する。
  for (const [path, body] of attempts) {
    const response = await requestChannel.run("mcp", () =>
      send(path, body, { as: designee, stepUp: true }),
    )
    expect(response.status).toBe(403)
    expect(await response.text()).toContain("human_only")
  }
  const controls = (
    await db
      .prepare(
        "SELECT principal_kind, reason_code, target_json FROM system_operation_controls WHERE reason_code = 'human_only'",
      )
      .all<{ principal_kind: string; target_json: string }>()
  ).results
  expect(controls).toHaveLength(attempts.length)
  expect(controls.every((row) => row.principal_kind === "delegated_agent")).toBe(true)
  // 操作の統制の記録は経路の値だけを持ち、通報の識別子を持たない。
  expect(JSON.stringify(controls)).not.toContain(report.id)

  // 機械用資格情報は人の本人のセッションとして扱わない。
  const secret = "3".repeat(64)
  const secretHash = await new SystemSecretValue({ value: secret }).hash()
  if (secretHash instanceof Error) {
    throw secretHash
  }
  const account = crypto.randomUUID()
  const principal = crypto.randomUUID()
  const credential = crypto.randomUUID()
  await db.batch([
    db
      .prepare(
        "INSERT INTO system_accounts (id, status, token_version, created_at, updated_at) VALUES (?1, 'active', 0, 0, 0)",
      )
      .bind(account),
    db
      .prepare(
        "INSERT INTO system_principals (id, account_id, kind, name, connector_id, revision, created_at, updated_at) VALUES (?1, ?2, 'agent', 'Example agent', NULL, 1, 0, 0)",
      )
      .bind(principal, account),
    db
      .prepare(
        "INSERT INTO system_machine_credentials (id, principal_id, name, secret_hash, status, created_at, updated_at, expires_at, last_used_at, revoked_at) VALUES (?1, ?2, 'Primary', ?3, 'active', 0, 0, NULL, NULL, NULL)",
      )
      .bind(credential, principal, secretHash),
  ])
  const env = {
    ...fixture.fixture.context.env,
    ENABLED_OPT_IN_APPS: "whistleblowing",
    JWT_SECRET: "local-test-signing-secret-value",
    AUDIT_HMAC_SECRET: "local-test-audit-secret-value",
    SIGN_IN_METHOD: "oidc",
    IDENTITY_ISSUER: "https://identity.example.com",
    OIDC_CLIENT_ID: "example",
  }
  const issued = await app.request(
    "/system/machine-sessions",
    {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ credential_id: credential, secret }),
    },
    env,
  )
  expect(issued.status).toBe(201)
  const { access_token: token } = (await issued.json()) as { access_token: string }
  for (const [path, body] of attempts) {
    const response = await app.request(
      "/" + path,
      {
        method: body ? "POST" : "GET",
        headers: {
          authorization: `Bearer ${token}`,
          "content-type": "application/json",
          "idempotency-key": crypto.randomUUID(),
        },
        body: body ? JSON.stringify(body) : undefined,
      },
      env,
    )
    expect([401, 403]).toContain(response.status)
    expect(await response.text()).not.toContain("invented account")
  }
})

test("担当者は受け持つ種類の通報だけを読み書きし、読んだことも書いたことも通報の監査だけに残す", async () => {
  const { ok, failure, designate, designee, submit, rows, count, db, send } = await setup()
  const action = crypto.randomUUID()
  const named = await submit(
    submissionOf({
      identity: { type: "named", name: "Invented Name", contact: "you@example.com" },
      personnel_action_ids: [action],
    }),
  )
  const other = await submit(submissionOf({ kind: "other", subject: "Unrelated" }))
  await (await designate(designee)).acknowledge()
  const auditBefore = await count("system_audit_events")
  const listed = await ok<{ data: Array<{ id: string; identity: string; status: string }> }>(
    reports,
    undefined,
    { as: designee },
  )
  expect(listed.data).toEqual([
    expect.objectContaining({ id: named.id, identity: "named", status: "received" }),
  ])
  // 中身の読み取りには直前の再認証が要る。
  expect((await send(`${contents}?report=${named.id}`, undefined, { as: designee })).status).toBe(
    403,
  )
  const read = await ok<{ submission: Json }>(`${contents}?report=${named.id}`, undefined, {
    as: designee,
    stepUp: true,
  })
  expect(read.submission).toMatchObject({
    identity: { type: "named", name: "Invented Name", contact: "you@example.com" },
    personnel_action_ids: [action],
  })
  expect(
    await failure(`${contents}?report=${other.id}`, undefined, { as: designee, stepUp: true }),
  ).toEqual({ status: 404, message: "whistleblowing_report_not_found" })

  const revision = {
    id: named.id,
    expected_revision: 0,
    status: "investigating",
    outcome: null,
    reason: "Started the investigation.",
  }
  const key = crypto.randomUUID()
  expect(await ok(revisions, revision, { as: designee, stepUp: true, key })).toEqual({
    id: named.id,
    revision: 1,
  })
  expect(await ok(revisions, revision, { as: designee, stepUp: true, key })).toEqual({
    id: named.id,
    revision: 1,
  })
  expect(
    await failure(revisions, { ...revision, reason: "Other" }, { as: designee, stepUp: true }),
  ).toEqual({ status: 409, message: "catalog_write_conflict" })
  // 受け持たない種類の通報には版を足せない。
  expect(
    await failure(revisions, { ...revision, id: other.id }, { as: designee, stepUp: true }),
  ).toEqual({ status: 404, message: "whistleblowing_report_not_found" })
  const entryOf = (kind: string, body: string, extra: Json = {}) => ({
    id: crypto.randomUUID(),
    expected_revision: 0,
    report_id: named.id,
    kind,
    occurred_on: named.received_on,
    body,
    corrects_id: null,
    ...extra,
  })
  const investigation = entryOf("investigation", "Interviewed an invented witness.")
  await ok(entries, investigation, { as: designee, stepUp: true })
  const notice = entryOf("reporter_notice", "We started an investigation.")
  await ok(entries, notice, { as: designee, stepUp: true })
  await ok(
    entries,
    entryOf("reporter_notice", "We started the investigation.", { corrects_id: notice.id }),
    {
      as: designee,
      stepUp: true,
    },
  )
  expect(
    await failure(entries, entryOf("investigation", "Again", { corrects_id: notice.id }), {
      as: designee,
      stepUp: true,
    }),
  ).toEqual({ status: 409, message: "whistleblowing_correction_kind_mismatch" })

  // 通報者には状態と、訂正を反映した通報者への通知だけが見え、調査の経過は見えない。
  const view = await ok<{ status: string; notices: Array<{ body: string }> }>(followUps, {
    code: named.follow_up_code,
    message: null,
    personnel_action_ids: [],
  })
  expect(view.status).toBe("investigating")
  expect(view.notices.map((item) => item.body)).toEqual(["We started the investigation."])
  expect(JSON.stringify(view)).not.toContain("witness")

  // 担当者の読み書きは通報の監査に識別子と版だけで残り、Systemの監査には残らない。
  const events = (await rows("whistleblowing_access_events")).filter(
    (row) => row.actor === "handler",
  )
  expect(events.map((row) => row.action)).toEqual(
    expect.arrayContaining(["listed", "read", "revised", "entry_appended"]),
  )
  expect(events.every((row) => row.actor_account_id === String(designee.accountId))).toBe(true)
  const readEvent = events.find((row) => row.action === "read")!
  expect(JSON.parse(readEvent.records_json as string)).toEqual([
    { type: "report", id: named.id, revision: 0 },
  ])
  expect(JSON.stringify(events)).not.toContain("Invented Name")
  expect(await count("system_audit_events")).toBe(auditBefore)
  const systemRows = JSON.stringify(
    (await db.prepare("SELECT * FROM system_audit_events").all()).results,
  )
  expect(systemRows).not.toContain(named.id)
  const controls = JSON.stringify(
    (await db.prepare("SELECT * FROM system_operation_controls").all()).results,
  )
  expect(controls).not.toContain(named.id)

  // 監査を読むのも担当者だけで、受け持つ種類の通報の行だけを返し、読んだことも残す。
  const audit = await ok<{ data: Array<{ report_id: string | null; action: string }> }>(
    accessEvents,
    undefined,
    { as: designee, stepUp: true },
  )
  expect(audit.data.some((row) => row.report_id === other.id)).toBe(false)
  expect(audit.data.some((row) => row.action === "read")).toBe(true)
  expect(
    (await rows("whistleblowing_access_events")).some((row) => row.action === "audit_read"),
  ).toBe(true)
  // 監査の行は変えられない。
  await expect(db.prepare("DELETE FROM whistleblowing_access_events").run()).rejects.toThrow()
  await expect(
    db.prepare("UPDATE whistleblowing_reports SET content_json = '{}'").run(),
  ).rejects.toThrow()
})

test("周知の記録は権限を持つ人の本人が版で残し、在籍する人なら誰でも読める", async () => {
  const { ok, failure, send, approverA, count } = await setup()
  const notice = {
    id: crypto.randomUUID(),
    expected_revision: 0,
    informed_on: "2020-01-01",
    method: "posting",
    audience: "All workers",
    summary: "Posted the contact point and the handlers.",
    content: { type: "text_hash", sha256: "a".repeat(64) },
    status: "recorded",
    reason: null,
  }
  const before = await count("system_audit_events")
  expect(await ok(notices, notice)).toEqual({ id: notice.id, revision: 1 })
  expect(await count("system_audit_events")).toBeGreaterThan(before)
  expect(await failure(notices, notice)).toEqual({ status: 409, message: "catalog_write_conflict" })
  expect(await failure(notices, { ...notice, id: crypto.randomUUID() }, { as: approverA })).toEqual(
    {
      status: 403,
      message: "permission_required",
    },
  )
  const listed = await ok<{ data: Array<{ id: string }> }>(notices, undefined, { as: approverA })
  expect(listed.data.map((row) => row.id)).toEqual([notice.id])
  expect((await send(`${notices}?search=contact`, undefined, { as: approverA })).status).toBe(400)
})

test("通報の中身、足した情報、版の理由、記録の本文は暗号化して残り、別の行へ移すと開けず、鍵が無いか違えば平文を返さない", async () => {
  const settings: { WHISTLEBLOWING_CONTENT_KEYS?: string } = {
    WHISTLEBLOWING_CONTENT_KEYS: contentKeysOf(1),
  }
  const { ok, failure, designate, designee, submit, rows, db } = await setup(settings)
  const secrets = {
    name: "Invented Reporter Name",
    contact: "reporter@example.com",
    subject: "Invented confidential subject",
    body: "Invented confidential account of the matter.",
    message: "Invented confidential follow-up.",
    reason: "Invented confidential reason.",
    entry: "Invented confidential investigation note.",
  }
  const action = crypto.randomUUID()
  const report = await submit(
    submissionOf({
      identity: { type: "named", name: secrets.name, contact: secrets.contact },
      subject: secrets.subject,
      body: secrets.body,
      personnel_action_ids: [action],
    }),
  )
  await (await designate(designee)).acknowledge()
  await ok(followUps, {
    code: report.follow_up_code,
    message: secrets.message,
    personnel_action_ids: [],
  })
  await ok(
    revisions,
    {
      id: report.id,
      expected_revision: 0,
      status: "investigating",
      outcome: null,
      reason: secrets.reason,
    },
    { as: designee, stepUp: true },
  )
  await ok(
    entries,
    {
      id: crypto.randomUUID(),
      expected_revision: 0,
      report_id: report.id,
      kind: "investigation",
      occurred_on: report.received_on,
      body: secrets.entry,
      corrects_id: null,
    },
    { as: designee, stepUp: true },
  )

  // 表には封筒と、問い合わせが使う項目だけが残る。
  const stored = JSON.stringify(
    await Promise.all(
      [
        "whistleblowing_reports",
        "whistleblowing_reporter_messages",
        "whistleblowing_report_revisions",
        "whistleblowing_entries",
        "whistleblowing_request_keys",
        "whistleblowing_access_events",
      ].map(rows),
    ),
  )
  for (const value of [...Object.values(secrets), action, "employee"]) {
    expect(stored).not.toContain(value)
  }
  const [content] = await rows("whistleblowing_reports")
  expect(Object.keys(JSON.parse(content!.content_json as string)).sort()).toEqual([
    "identity_type",
    "kind",
    "sealed",
  ])

  // 同じ鍵なら担当者は元の値を読める。
  const read = await ok<Json>(`${contents}?report=${report.id}`, undefined, {
    as: designee,
    stepUp: true,
  })
  for (const value of Object.values(secrets)) {
    expect(JSON.stringify(read)).toContain(value)
  }

  // 別の通報の行に、この通報の封筒を写しても開けない。
  const moved = crypto.randomUUID()
  await db
    .prepare(
      "INSERT INTO whistleblowing_reports (id, received_on, follow_up_code_sha256, content_json) VALUES (?1, ?2, ?3, ?4)",
    )
    .bind(moved, report.received_on, "b".repeat(64), content!.content_json)
    .run()
  const swapped = await failure(`${contents}?report=${moved}`, undefined, {
    as: designee,
    stepUp: true,
  })
  expect(swapped).toEqual({ status: 503, message: "whistleblowing_content_unavailable" })
  // 平文を封筒の外に置いた行は、triggerが拒否する。
  await expect(
    db
      .prepare(
        "INSERT INTO whistleblowing_reports (id, received_on, follow_up_code_sha256, content_json) VALUES (?1, ?2, ?3, ?4)",
      )
      .bind(
        crypto.randomUUID(),
        report.received_on,
        "c".repeat(64),
        JSON.stringify({ ...JSON.parse(content!.content_json as string), body: secrets.body }),
      )
      .run(),
  ).rejects.toThrow(/whistleblowing_report_fields_invalid/u)

  // 鍵が違えば、中身を返さず、版も記録も足さず、通報者の確認も断る。
  const revisionsBefore = (await rows("whistleblowing_report_revisions")).length
  for (const keys of [contentKeysOf(1), contentKeysOf(2), undefined, "not json"]) {
    settings.WHISTLEBLOWING_CONTENT_KEYS = keys
    const response = await failure(`${contents}?report=${report.id}`, undefined, {
      as: designee,
      stepUp: true,
    })
    expect(response).toEqual({ status: 503, message: "whistleblowing_content_unavailable" })
    expect(
      await failure(
        revisions,
        {
          id: report.id,
          expected_revision: 1,
          status: "closed",
          outcome: "other",
          reason: "Closed.",
        },
        { as: designee, stepUp: true },
      ),
    ).toEqual({ status: 503, message: "whistleblowing_content_unavailable" })
    expect(
      await failure(followUps, {
        code: report.follow_up_code,
        message: null,
        personnel_action_ids: [],
      }),
    ).toEqual({ status: 503, message: "whistleblowing_content_unavailable" })
  }
  expect((await rows("whistleblowing_report_revisions")).length).toBe(revisionsBefore)
  // 鍵が無ければ受け付けもしない。
  settings.WHISTLEBLOWING_CONTENT_KEYS = undefined
  expect(await failure(submissions, submissionOf(), { key: crypto.randomUUID() })).toEqual({
    status: 503,
    message: "whistleblowing_content_unavailable",
  })
})

test("鍵を替えた後も古い識別子の鍵で読め、新しい版は新しい鍵で書く", async () => {
  const first = contentKeysOf(1)
  const settings: { WHISTLEBLOWING_CONTENT_KEYS?: string } = { WHISTLEBLOWING_CONTENT_KEYS: first }
  const { ok, designate, designee, submit, rows } = await setup(settings)
  const report = await submit()
  await (await designate(designee)).acknowledge()
  settings.WHISTLEBLOWING_CONTENT_KEYS = JSON.stringify({
    ...JSON.parse(first),
    ...JSON.parse(contentKeysOf(2)),
  })
  const read = await ok<{ submission: Json }>(`${contents}?report=${report.id}`, undefined, {
    as: designee,
    stepUp: true,
  })
  expect(read.submission).toMatchObject({ subject: "Invented subject" })
  await ok(
    revisions,
    {
      id: report.id,
      expected_revision: 0,
      status: "investigating",
      outcome: null,
      reason: "Rotated.",
    },
    { as: designee, stepUp: true },
  )
  const [stored] = await rows("whistleblowing_reports")
  const [revision] = await rows("whistleblowing_report_revisions")
  expect(JSON.parse(stored!.content_json as string).sealed.kid).toBe(1)
  expect(JSON.parse(revision!.snapshot_json as string).sealed.kid).toBe(2)
})

test("記録と足した情報が合わせて1000件を超える通報も読め、読んだ参照を1000件ずつの監査の行に残す", async () => {
  const keys = contentKeysOf(1)
  const { ok, designate, designee, submit, rows, db } = await setup({
    WHISTLEBLOWING_CONTENT_KEYS: keys,
  })
  const report = await submit()
  await (await designate(designee)).acknowledge()
  const sealer = JsonSealer.fromEnv(keys, "WHISTLEBLOWING_CONTENT_KEYS")
  const messages = await Promise.all(
    Array.from({ length: 1000 }, async (_, index) => ({
      sequence: index + 1,
      sealed: await sealer.seal(
        { message: "Invented follow-up.", personnel_action_ids: [] },
        { table: "whistleblowing_reporter_messages", id: report.id, revision: index + 1 },
      ),
    })),
  )
  await db
    .prepare(
      `INSERT INTO whistleblowing_reporter_messages
        SELECT ?, json_extract(value, '$.sequence'), ?,
          json_object('sealed', json_extract(value, '$.sealed'))
        FROM json_each(?) ORDER BY key`,
    )
    .bind(report.id, report.received_on, JSON.stringify(messages))
    .run()
  const read = await ok<{ reporter_messages: Json[] }>(
    `${contents}?report=${report.id}`,
    undefined,
    { as: designee, stepUp: true },
  )
  expect(read.reporter_messages).toHaveLength(1000)
  const events = (await rows("whistleblowing_access_events")).filter((row) => row.action === "read")
  expect(
    events
      .map((row) => (JSON.parse(row.records_json as string) as Json[]).length)
      .sort((a, b) => a - b),
  ).toEqual([1, 1000])
})

test("担当者は終了した通報だけの保管の見直し日を読み、再調査に戻すと見直しは保留になる", async () => {
  const settings = { WHISTLEBLOWING_RETENTION_REVIEW_DAYS: "3" }
  const { ok, failure, designate, designee, submit } = await setup(settings)
  const report = await submit()
  await (await designate(designee)).acknowledge()
  const as = { as: designee, stepUp: true }
  const list = () => ok<{ data: Json[] }>(reports, undefined, as)
  expect((await list()).data[0]).not.toHaveProperty("retention_review")
  const close = {
    id: report.id,
    expected_revision: 0,
    status: "closed",
    outcome: "other",
    reason: "Reviewed.",
  }
  await ok(revisions, close, as)
  const date = new Date(`${report.received_on}T00:00:00Z`)
  date.setUTCDate(date.getUTCDate() + 3)
  const closed = (await list()).data[0]
  expect(closed).toMatchObject({
    retention_review: { on: date.toISOString().slice(0, 10), due: false },
  })
  expect(closed).not.toHaveProperty("revised_at")
  await ok(
    revisions,
    { ...close, expected_revision: 1, status: "investigating", outcome: null },
    as,
  )
  expect((await list()).data[0]).not.toHaveProperty("retention_review")
  settings.WHISTLEBLOWING_RETENTION_REVIEW_DAYS = "0"
  expect(await failure(reports, undefined, as)).toMatchObject({ status: 503 })
})
