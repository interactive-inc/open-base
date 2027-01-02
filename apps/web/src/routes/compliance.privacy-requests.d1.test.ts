import { addMigratedEmployee } from "@tests/company/add-migrated-employee.test-support"
import { AttachmentPreservationRepository } from "@open-base/core/attachment/attachment/infrastructure/repositories/attachment-preservation.repository"
import { createContext } from "@open-base/core/lib/database/create-context"
import { expect, test } from "vitest"
import { employedApiFixture } from "@tests/employed-api"
import { prepareReview } from "@tests/prepare-review"
import { ResolveCompanyBusinessDateService } from "@open-base/core/company/kernel/domain/services/resolve-company-business-date.service"
import { openSystemAccess } from "@tests/system/open-system-access.test-support"
import { CreateAttachmentPreservation } from "@open-base/core/attachment/attachment/application/create-attachment-preservation"

const root = "compliance/privacy-requests"
const provisions = "compliance/privacy-provisions"
const notices = "compliance/privacy-notices"
const procedure = "privacy_review@1"
const features = "privacy,inquiry,person,organization,affiliation,contact,counterparty"
const privacyPermissions = [
  "privacy:read",
  "privacy:write",
  "privacy:disclose",
  "privacy:erase",
  "privacy:provision:read",
  "privacy:provision:write",
  "privacy:notice:write",
]
const everything = [
  ...privacyPermissions,
  "person:read",
  "person:write",
  "inquiry:read",
  "inquiry:write",
  "inquiry:disclose",
  "inquiry:erase",
]

type Json = Record<string, unknown>
type Person = Readonly<{ employeeId: string; accountId: string }>
type Listed = Json & { id: string; revision: number; approval_payload: Json | null }

const addYears = (day: string, years: number) => `${Number(day.slice(0, 4)) + years}${day.slice(4)}`

async function setup(permissions = everything) {
  const api = await employedApiFixture("/", features, permissions, 0)
  const { fixture, call } = api
  const at = fixture.at
  const today = new ResolveCompanyBusinessDateService().resolve({
    now: fixture.context.env.NOW!,
    timeZone: "Asia/Tokyo",
  }) as string
  type Options = { key?: string; procedure?: string | undefined; as?: Person; enabled?: string }
  const send = (path: string, body?: unknown, options: Options = {}) =>
    call(
      path,
      body,
      options.key,
      options.enabled,
      "procedure" in options ? options.procedure : procedure,
      (options.as ?? api.person) as never,
    )
  const failure = async (path: string, body: unknown, options: Options = {}) => {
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
  const listed = async (id: string) => (await ok<{ data: Listed[] }>(`${root}?id=${id}`)).data[0]!
  /** 社外の人物を登録する。 */
  const person = async () => {
    const id = crypto.randomUUID()
    await ok("external/people", {
      id,
      expected_revision: 0,
      name: "Alex Example",
      kana: null,
      status: "active",
      reason: "Register",
    })
    return id
  }
  /** 請求を受け付け、版を進める関数を返す。 */
  const receive = async (extra: Json = {}) => {
    let record: Json = {
      id: crypto.randomUUID(),
      expected_revision: 0,
      kind: "disclosure",
      requester: { type: "person", person_id: await person() },
      agent: null,
      scope: { description: "Records about my orders", categories: ["contact", "inquiry"] },
      received_at: new Date(at.getTime() - 3_600_000).toISOString(),
      due_on: null,
      status: "received",
      proposal: null,
      response: null,
      reason: "Received by mail",
      ...extra,
    }
    await ok(root, record)
    const id = record.id as string
    const move = (change: Json, options: Options = {}) => {
      const next = {
        ...record,
        expected_revision: (record.expected_revision as number) + 1,
        reason: "Update",
        ...change,
      }
      return { next, send: () => send(root, next, options) }
    }
    const advance = async (change: Json, options: Options = {}) => {
      const { next, send: post } = move(change, options)
      const response = await post()
      if (response.status !== 200) {
        throw new Error(`advance ${response.status} ${await response.text()}`)
      }
      record = next
      return record
    }
    const verify = (subject: "requester" | "agent" = "requester", result = "verified") =>
      send(`${root}/${id}/verifications`, {
        id: crypto.randomUUID(),
        expected_revision: 0,
        request_id: id,
        subject,
        method: "mailed_document",
        result,
        verified_at: new Date(at.getTime() - 60_000).toISOString(),
        note: null,
      })
    return { id, record: () => record, move, advance, verify }
  }
  return { ...api, at, today, send, failure, ok, listed, person, receive }
}

test("請求は機能と参照の権限を求め、提供の記録は提供の記録の参照権限を別に求める", async () => {
  const { send, failure, grant } = await setup(["privacy:read"])
  expect((await send(root)).status).toBe(200)
  expect((await send(root, undefined, { enabled: "inquiry" })).status).toBe(404)
  expect((await send(provisions)).status).toBe(403)
  expect((await send(notices)).status).toBe(200)
  const record = {
    id: crypto.randomUUID(),
    expected_revision: 0,
    kind: "disclosure",
    requester: { type: "unknown", name: "Alex Example", contact: "you@example.com" },
    agent: null,
    scope: { description: "All records", categories: ["other"] },
    received_at: "2020-01-01T00:00:00.000Z",
    due_on: null,
    status: "received",
    proposal: null,
    response: null,
    reason: "Received",
  }
  expect((await failure(root, record)).status).toBe(403)
  await grant("privacy:write").run()
  expect((await send(root, record)).status).toBe(200)
  const ofPerson = {
    ...record,
    id: crypto.randomUUID(),
    requester: { type: "person", person_id: crypto.randomUUID() },
  }
  expect(await failure(root, ofPerson)).toEqual({
    status: 403,
    message: "person_reference_forbidden",
  })
  await grant("person:read").run()
  expect(await failure(root, ofPerson)).toEqual({ status: 404, message: "person_not_found" })
  // 提供の記録の書き込みには提供の記録の参照権限が要り、請求の参照権限では足りない。
  await grant("privacy:provision:write").run()
  expect((await failure(provisions, { id: crypto.randomUUID() })).status).toBe(400)
  expect((await send(provisions)).status).toBe(403)
})

test("請求は受付から進み、本人確認の後にだけ応じた記録を残し、終えた請求と内容は変えない", async () => {
  const { failure, ok, receive, listed } = await setup()
  const request = await receive({
    agent: {
      kind: "legal_representative",
      name: "Sam Example",
      authority_evidence: "family_register",
    },
  })
  const responded = {
    status: "responded",
    response: {
      summary: "Sent the records",
      non_compliance_reason: null,
      application_number: null,
    },
  }
  expect(await failure(root, request.move(responded).next)).toEqual({
    status: 409,
    message: "privacy_transition_invalid",
  })
  expect(await failure(root, request.move({ kind: "correction" }).next)).toEqual({
    status: 409,
    message: "privacy_content_fixed",
  })
  await request.advance({ status: "verifying" })
  await request.advance({ status: "in_progress", due_on: "2099-01-31" })
  expect(await failure(root, request.move(responded).next)).toEqual({
    status: 409,
    message: "privacy_identity_unverified",
  })
  expect((await request.verify("requester")).status).toBe(200)
  // 代理人のいる請求は、代理人の確認も済ませてから応じる。
  expect(await failure(root, request.move(responded).next)).toEqual({
    status: 409,
    message: "privacy_identity_unverified",
  })
  expect((await request.verify("agent", "failed")).status).toBe(200)
  expect((await failure(root, request.move(responded).next)).status).toBe(409)
  expect((await request.verify("agent")).status).toBe(200)
  const verifications = await ok<{ data: Json[] }>(`${root}/${request.id}/verifications`)
  expect(verifications.data).toHaveLength(3)
  // 古い版を前提にした変更は競合にする。
  const stale = { ...request.move(responded).next, expected_revision: 1 }
  expect(await failure(root, stale)).toEqual({ status: 409, message: "privacy_revision_conflict" })
  await request.advance(responded)
  expect(await listed(request.id)).toMatchObject({ status: "responded", revision: 4 })
  expect(await failure(root, request.move({ status: "withdrawn", response: null }).next)).toEqual({
    status: 409,
    message: "privacy_transition_invalid",
  })
  expect((await request.verify("requester")).status).toBe(409)
})

test("同じ冪等キーの再送は同じ版を返し、違う内容の再送と重複の本人確認は断る", async () => {
  const { send, failure, receive } = await setup()
  const request = await receive()
  const key = crypto.randomUUID()
  const { next } = request.move({ status: "in_progress" })
  const first = await send(root, next, { key })
  expect(first.status).toBe(200)
  const again = await send(root, next, { key })
  expect(await again.json()).toEqual(await first.json())
  expect(await failure(root, { ...next, reason: "Other" }, { key })).toEqual({
    status: 409,
    message: "idempotency_key_reused",
  })
  const verification = {
    id: crypto.randomUUID(),
    expected_revision: 0,
    request_id: request.id,
    subject: "requester",
    method: "in_person_document",
    result: "verified",
    verified_at: new Date(Date.now() - 86_400_000 * 365 * 10).toISOString(),
    note: null,
  }
  const path = `${root}/${request.id}/verifications`
  const verifyKey = crypto.randomUUID()
  expect((await send(path, verification, { key: verifyKey })).status).toBe(200)
  expect((await send(path, verification, { key: verifyKey })).status).toBe(200)
  expect(await failure(path, verification)).toEqual({
    status: 409,
    message: "privacy_verification_exists",
  })
  expect(await failure(`${root}/${crypto.randomUUID()}/verifications`, verification)).toEqual({
    status: 400,
    message: "privacy_request_mismatch",
  })
})

test("拒否は案を書いた版の申請を本人以外が承認してから、承認の番号を付けて人が記録する", async () => {
  const { fixture, call, failure, receive, listed } = await setup()
  const review = await prepareReview(fixture, call, "privacy_review")
  const request = await receive({ kind: "correction" })
  const reason = "The records are accurate"
  await request.advance({
    status: "in_progress",
    proposal: { status: "refused", non_compliance_reason: reason },
  })
  const current = await listed(request.id)
  expect(current.approval_payload).toEqual({
    privacy_action: "refuse",
    privacy_record_id: request.id,
    privacy_record_revision: 2,
    privacy_terms: JSON.stringify({
      kind: "correction",
      status: "refused",
      non_compliance_reason: reason,
    }),
  })
  // 承認の番号の無い拒否、案と違う理由、承認されていない申請は記録しない。
  const refuse = (number: number | null, why = reason) =>
    request.move({
      status: "refused",
      proposal: null,
      response: {
        summary: "Explained the reason",
        non_compliance_reason: why,
        application_number: number,
      },
    }).next
  expect(await failure(root, refuse(null))).toEqual({
    status: 409,
    message: "privacy_response_invalid",
  })
  const application = await review.submit(current.approval_payload!)
  expect(await failure(root, refuse(application.id))).toEqual({
    status: 409,
    message: "privacy_approval_invalid",
  })
  await review.approve(application, 1)
  await review.approve(application, 2)
  expect(await failure(root, refuse(application.id, "Other reason"))).toEqual({
    status: 409,
    message: "privacy_proposal_mismatch",
  })
  expect(await failure(root, refuse(application.id), { procedure: undefined })).toEqual({
    status: 503,
    message: "privacy_approval_unavailable",
  })
  expect((await call(root, refuse(application.id), undefined, undefined, procedure)).status).toBe(
    200,
  )
  expect(await listed(request.id)).toMatchObject({ status: "refused", approval_payload: null })
})

test("開示は本人の問い合わせと提供の記録を書き出し、識別子と版だけを残し、再送では書き出さない", async () => {
  const { db, failure, ok, receive, today } = await setup()
  const request = await receive()
  const personId = (request.record().requester as { person_id: string }).person_id
  const inquiry = {
    id: crypto.randomUUID(),
    expected_revision: 0,
    subject: "Question about an order",
    body: "The delivery has not arrived yet.",
    channel: "email",
    received_at: request.record().received_at,
    requester: { type: "person", person_id: personId, contact_id: null },
    customer_type: null,
    assignee_id: null,
    status: "new",
    reason: "Received",
  }
  await ok("support/inquiries", inquiry)
  const provision = {
    id: crypto.randomUUID(),
    expected_revision: 0,
    direction: "provided",
    counterparty: { type: "text", name: "Example Logistics", address: "1-1 Example Town" },
    counterparty_representative: null,
    country: "JP",
    subjects: [{ type: "person", person_id: personId }],
    data_items: ["name", "address"],
    legal_basis: "consent",
    recording_method: "each",
    contract_reference: null,
    first_provided_on: today,
    last_provided_on: today,
    acquisition: null,
    opt_out_published: null,
    reason: "Delivery",
  }
  await ok(provisions, provision)
  const disclose = (sources: string[], id = crypto.randomUUID()) => ({
    id,
    request_id: request.id,
    sources,
  })
  const path = `${root}/${request.id}/disclosures`
  expect(await failure(path, disclose(["inquiry"]))).toEqual({
    status: 409,
    message: "privacy_identity_unverified",
  })
  expect((await request.verify()).status).toBe(200)
  await request.advance({ status: "in_progress" })
  // 提供の記録の開示の請求では、提供の記録だけを書き出す。
  const records = await receive({
    kind: "provision_record_disclosure",
    requester: request.record().requester,
  })
  expect((await records.verify()).status).toBe(200)
  await records.advance({ status: "in_progress" })
  expect(
    await failure(`${root}/${records.id}/disclosures`, {
      id: crypto.randomUUID(),
      request_id: records.id,
      sources: ["inquiry"],
    }),
  ).toEqual({ status: 409, message: "privacy_action_kind_mismatch" })
  const key = crypto.randomUUID()
  const command = disclose(["inquiry", "provision"])
  type Disclosed = { references: Json[]; exported: Record<string, unknown> | null }
  const first = await ok<Disclosed>(path, command, { key })
  expect(first.references).toEqual([
    { source: "inquiry", records: [{ id: inquiry.id, revision: 1 }], withheld: 0 },
    { source: "provision", records: [{ id: provision.id, revision: 1 }], withheld: 0 },
  ])
  expect(first.exported).toMatchObject({
    inquiry: { inquiries: [{ id: inquiry.id }] },
    provision: [{ id: provision.id }],
  })
  const replay = await ok<Disclosed>(path, command, { key })
  expect(replay).toMatchObject({ references: first.references, exported: null })
  const actions = await ok<{ data: Json[] }>(`${root}/${request.id}/actions`)
  expect(JSON.stringify(actions.data)).not.toContain("delivery")
  expect(JSON.stringify(actions.data)).toContain(inquiry.id)
  const audit = await db
    .prepare(
      "SELECT metadata_json FROM system_audit_events WHERE action='privacy_provision_disclosure.records.read'",
    )
    .first<{ metadata_json: string }>()
  expect(audit?.metadata_json).toContain(provision.id)
  expect(audit?.metadata_json).not.toContain("Alex")
  expect(audit?.metadata_json).not.toContain("Example Logistics")
})

test("消去は持ち主の業務に引き渡し、保存期間の衝突、保全、持ち主の分からない対象を理由として残す", async () => {
  const { fixture, call, failure, ok, receive, grant } = await setup()
  const request = await receive({ kind: "erasure" })
  const personId = (request.record().requester as { person_id: string }).person_id
  const inquiry = {
    id: crypto.randomUUID(),
    expected_revision: 0,
    subject: "Please delete my data",
    body: "Erase my records.",
    channel: "email",
    received_at: request.record().received_at,
    requester: { type: "person", person_id: personId, contact_id: null },
    customer_type: null,
    assignee_id: null,
    status: "new",
    reason: "Received",
  }
  await ok("support/inquiries", inquiry)
  const path = `${root}/${request.id}/erasures`
  const erase = (target: Json, blocked: Json | null = null) => ({
    id: crypto.randomUUID(),
    request_id: request.id,
    target,
    blocked,
  })
  const ofInquiry = { type: "inquiry", inquiry_id: inquiry.id, basis: "retention_expired" }
  expect(await failure(path, erase(ofInquiry))).toEqual({
    status: 409,
    message: "privacy_identity_unverified",
  })
  expect((await request.verify()).status).toBe(200)
  await request.advance({ status: "in_progress" })
  type Outcome = { outcome: Json }
  const conflict = await ok<Outcome>(path, erase(ofInquiry))
  expect(conflict.outcome).toMatchObject({ type: "blocked", reason_kind: "retention_period" })
  const kept = await ok<Json>(`support/inquiries?id=${inquiry.id}`)
  expect(JSON.stringify(kept)).toContain("Please delete my data")
  const paper = { type: "other", owner: "Paper archive", description: "Order forms" }
  expect(await failure(path, erase(paper))).toEqual({
    status: 409,
    message: "privacy_erasure_owner_unknown",
  })
  const held = await ok<Outcome>(
    path,
    erase(paper, { reason_kind: "legal_hold", detail: "Kept for a pending dispute" }),
  )
  expect(held.outcome).toEqual({
    type: "blocked",
    reason_kind: "legal_hold",
    detail: "Kept for a pending dispute",
  })
  // 従業員の消去は、請求者の従業員に限り、Systemの個人データの消去の申請に渡す。
  const employee = fixture.people[3]!
  expect(
    await failure(
      path,
      erase({ type: "employee", employee_id: employee.employeeId, template_code: "x" }),
    ),
  ).toEqual({ status: 409, message: "privacy_erasure_target_mismatch" })
  const own = await receive({
    kind: "erasure",
    requester: { type: "employee", employee_id: employee.employeeId },
  })
  expect((await own.verify()).status).toBe(200)
  await own.advance({ status: "in_progress" })
  const ownPath = `${root}/${own.id}/erasures`
  const template = await prepareReview(fixture, call, "privacy_erasure")
  expect(template.applications).toBe("company/application-requests")
  const ofEmployee = {
    id: crypto.randomUUID(),
    request_id: own.id,
    target: {
      type: "employee",
      employee_id: employee.employeeId,
      template_code: "privacy_erasure",
    },
    blocked: null,
  }
  expect((await failure(ownPath, ofEmployee)).status).toBe(403)
  await grant("personal_data:erase").run()
  const handed = await ok<Outcome>(ownPath, ofEmployee)
  expect(handed.outcome).toEqual({ type: "nothing_to_erase", detail: "not_found" })
  const actions = await ok<{ data: Json[] }>(`${root}/${request.id}/actions`)
  expect(actions.data).toHaveLength(2)
})

test("訂正は持ち主の業務で直した版を参照し、無い版は断り、利用の停止は範囲を残す", async () => {
  const { failure, ok, receive, fixture } = await setup()
  const request = await receive({ kind: "correction" })
  const personId = (request.record().requester as { person_id: string }).person_id
  expect((await request.verify()).status).toBe(200)
  await request.advance({ status: "in_progress" })
  await ok("external/people", {
    id: personId,
    expected_revision: 1,
    name: "Alex Sample",
    kana: null,
    status: "active",
    reason: "Corrected on request",
  })
  const path = `${root}/${request.id}/actions`
  const correction = (revision: number) => ({
    id: crypto.randomUUID(),
    expected_revision: 0,
    request_id: request.id,
    action: {
      kind: "correction",
      target: { type: "person", person_id: personId, revision },
      description: "Corrected the name",
    },
  })
  const employee = (revision: number) => ({
    ...correction(1),
    action: {
      kind: "correction",
      target: { type: "employee", employee_id: fixture.people[3]!.employeeId, revision },
      description: "Updated employee name",
    },
  })
  expect(await failure(path, employee(999))).toEqual({
    status: 404,
    message: "employee_revision_not_found",
  })
  expect((await ok<Json>(path, employee(1))).revision).toBe(1)
  expect(await failure(path, correction(5))).toEqual({
    status: 404,
    message: "person_revision_not_found",
  })
  expect((await ok<Json>(path, correction(2))).revision).toBe(1)
  const suspension = {
    id: crypto.randomUUID(),
    expected_revision: 0,
    request_id: request.id,
    action: {
      kind: "suspension",
      scope: "use",
      categories: ["contact"],
      description: "Stop sending newsletters",
      effective_on: "2027-04-12",
    },
  }
  expect(await failure(path, suspension)).toEqual({
    status: 409,
    message: "privacy_action_kind_mismatch",
  })
  const stop = await receive({ kind: "third_party_stop" })
  expect((await stop.verify()).status).toBe(200)
  await stop.advance({ status: "in_progress" })
  const third = {
    ...suspension,
    id: crypto.randomUUID(),
    request_id: stop.id,
    action: { ...suspension.action, scope: "third_party_provision" },
  }
  expect((await ok<Json>(`${root}/${stop.id}/actions`, third)).revision).toBe(1)
})

test("提供の記録は作成の方法から保存期限を決め、規則に合わない記録と向きの変更を断る", async () => {
  const { db, failure, ok, today, person } = await setup([...everything, "organization:read"])
  const personId = await person()
  const base = {
    expected_revision: 0,
    direction: "provided",
    counterparty: { type: "text", name: "Example Logistics", address: "1-1 Example Town" },
    counterparty_representative: "Sam Example",
    country: "JP",
    subjects: [{ type: "person", person_id: personId }],
    data_items: ["name"],
    legal_basis: "consent",
    recording_method: "each",
    contract_reference: null,
    first_provided_on: today,
    last_provided_on: today,
    acquisition: null,
    opt_out_published: null,
    reason: "Delivery",
  }
  const save = (extra: Json) => ({ ...base, id: crypto.randomUUID(), ...extra })
  type Saved = { id: string; revision: number; retain_until: string }
  const each = save({})
  expect((await ok<Saved>(provisions, each)).retain_until).toBe(addYears(today, 3))
  const contract = save({ recording_method: "contract", contract_reference: "Service contract 12" })
  expect((await ok<Saved>(provisions, contract)).retain_until).toBe(addYears(today, 1))
  const bulk = save({ recording_method: "bulk" })
  expect((await ok<Saved>(provisions, bulk)).retain_until).toBe(addYears(today, 3))
  expect(await ok(`${provisions}?retention_ended_before=${addYears(today, 1)}`)).toMatchObject({
    data: [],
  })
  expect(await ok(`${provisions}?retention_ended_before=${addYears(today, 2)}`)).toMatchObject({
    data: [{ id: contract.id }],
  })
  // 台帳を指す相手と本人は、記録されていなければ理由ごとの符号で断る。
  const unknownPerson = { type: "person", person_id: crypto.randomUUID() }
  const unknownOrganization = { type: "organization", organization_id: crypto.randomUUID() }
  expect(await failure(provisions, save({ counterparty: unknownOrganization }))).toEqual({
    status: 404,
    message: "organization_not_found",
  })
  for (const extra of [
    { counterparty: unknownPerson },
    { subjects: [...base.subjects, unknownPerson] },
  ]) {
    expect(await failure(provisions, save(extra))).toEqual({
      status: 404,
      message: "person_not_found",
    })
  }
  expect((await failure(provisions, save({ recording_method: "contract" }))).status).toBe(409)
  expect((await failure(provisions, save({ last_provided_on: "2999-01-01" }))).status).toBe(409)
  expect((await failure(provisions, save({ direction: "received" }))).status).toBe(409)
  const received = save({
    direction: "received",
    acquisition: { method: "declaration", description: "Collected with consent at sign-up" },
  })
  expect((await ok<Saved>(provisions, received)).revision).toBe(1)
  expect(
    (await failure(provisions, { ...each, expected_revision: 1, direction: "received" })).status,
  ).toBe(409)
  expect(await failure(provisions, { ...each, expected_revision: 0 })).toEqual({
    status: 409,
    message: "privacy_provision_revision_conflict",
  })
  const listed = await ok<{ data: Json[] }>(
    `${provisions}?person_id=${personId}&direction=provided`,
  )
  expect(new Set(listed.data.map((row) => row.id))).toEqual(
    new Set([each.id, contract.id, bulk.id]),
  )
  // 保存期限は表の制約でも作成の方法と最後の日から決まる。
  await expect(
    db
      .prepare(
        "INSERT INTO privacy_provision_revisions(record_id,revision,actor_account_id,request_id,idempotency_key,recorded_at,snapshot_json) VALUES(?,1,?,?,?,?,?)",
      )
      .bind(
        crypto.randomUUID(),
        crypto.randomUUID(),
        crypto.randomUUID(),
        crypto.randomUUID(),
        new Date().toISOString(),
        JSON.stringify({ ...base, retain_until: addYears(today, 1) }),
      )
      .run(),
  ).rejects.toThrow()
})

test("公表事項は版を重ね、前の版を残す", async () => {
  const { failure, ok } = await setup()
  const notice = {
    id: crypto.randomUUID(),
    expected_revision: 0,
    title: "Retained personal data",
    body: "Purposes of use and how to make a request.",
    published_on: "2020-04-01",
    reason: "First version",
  }
  await ok(notices, notice)
  await ok(notices, {
    ...notice,
    expected_revision: 1,
    body: "Updated contact point.",
    reason: "Revise",
  })
  expect(await failure(notices, { ...notice, expected_revision: 1 })).toEqual({
    status: 409,
    message: "privacy_notice_revision_conflict",
  })
  expect(
    (await failure(notices, { ...notice, id: crypto.randomUUID(), published_on: "2999-01-01" }))
      .status,
  ).toBe(409)
  const history = await ok<{ data: Json[] }>(`${notices}?id=${notice.id}&history=true`)
  expect(history.data.map((row) => row.revision)).toEqual([2, 1])
  const found = await ok<{ data: Json[] }>(`${notices}?search=retained`)
  expect(found.data.map((row) => row.id)).toEqual([notice.id])
})

test("株主名簿の記載は請求者の人物に結び付いたものだけを書き出し、消去は名簿に残す義務の理由で記録する", async () => {
  const { failure, ok, receive, grant, db } = await setup([
    ...everything,
    "shareholder:read",
    "shareholder:write",
    "shareholder:link",
  ])
  const enabled = `${features},shareholder`
  const request = await receive({ kind: "disclosure" })
  const personId = (request.record().requester as { person_id: string }).person_id
  const entry = {
    id: crypto.randomUUID(),
    expected_revision: 0,
    kind: "individual",
    name: "Alex Example",
    address: "1-1 Example Town",
    effective_on: "2020-04-01",
    reason: "Incorporation",
  }
  await ok("governance/shareholders", entry, { enabled })
  await ok(
    `governance/shareholders/${entry.id}/links`,
    {
      shareholder_id: entry.id,
      expected_revision: 0,
      subject: { type: "person", person_id: personId },
      evidence: "document",
      evidence_note: "Checked the identity document",
      reason: "Same person",
    },
    { enabled },
  )
  expect((await request.verify()).status).toBe(200)
  await request.advance({ status: "in_progress" })
  const disclose = () => ({
    id: crypto.randomUUID(),
    request_id: request.id,
    sources: ["shareholder"],
  })
  const path = `${root}/${request.id}/disclosures`
  // 株主名簿の機能が無効なら、名簿を読めないので書き出さない。
  expect(await failure(path, disclose())).toEqual({
    status: 403,
    message: "shareholder_reference_forbidden",
  })
  // 個人の株主の情報の参照権限が無ければ書き出さない。
  expect(await failure(path, disclose(), { enabled })).toEqual({
    status: 403,
    message: "shareholder_reference_forbidden",
  })
  await grant("shareholder:personal:read").run()
  type Disclosed = { references: Json[]; exported: Record<string, Array<{ shareholder: Json }>> }
  const disclosed = await ok<Disclosed>(path, disclose(), { enabled })
  expect(disclosed.references).toEqual([
    { source: "shareholder", records: [{ id: entry.id, revision: 1 }], withheld: 0 },
  ])
  expect(disclosed.exported.shareholder?.[0]?.shareholder).toMatchObject({
    id: entry.id,
    name: "Alex Example",
  })
  const audit = await db
    .prepare("SELECT COUNT(*) AS count FROM system_audit_events WHERE metadata_json LIKE ?")
    .bind(`%${entry.id}%`)
    .first<{ count: number }>()
  expect(audit?.count).toBeGreaterThan(0)

  const erasure = await receive({ kind: "erasure", requester: request.record().requester })
  expect((await erasure.verify()).status).toBe(200)
  await erasure.advance({ status: "in_progress" })
  const erasures = `${root}/${erasure.id}/erasures`
  const erase = (shareholderId: string) => ({
    id: crypto.randomUUID(),
    request_id: erasure.id,
    target: { type: "shareholder", shareholder_id: shareholderId },
    blocked: null,
  })
  expect(await failure(erasures, erase(entry.id))).toEqual({
    status: 403,
    message: "shareholder_reference_forbidden",
  })
  expect(await failure(erasures, erase(crypto.randomUUID()), { enabled })).toEqual({
    status: 404,
    message: "shareholder_link_not_found",
  })
  const kept = await ok<{ outcome: Json }>(erasures, erase(entry.id), { enabled })
  expect(kept.outcome).toMatchObject({ type: "blocked", reason_kind: "statutory_retention" })
  const after = await ok<{ shareholder: Json }>(`governance/shareholders/${entry.id}`, undefined, {
    enabled,
  })
  expect(after.shareholder).toMatchObject({ name: "Alex Example", revision: 1 })

  // 結び付けだけがあって記載を読めなければ、書き出さずに止める。
  await db.prepare("DROP TRIGGER shareholder_link_known").run()
  const lost = crypto.randomUUID()
  await db
    .prepare(
      `INSERT INTO shareholder_link_revisions(record_id,revision,actor_account_id,request_id,idempotency_key,recorded_at,snapshot_json)
        SELECT ?1,revision,actor_account_id,request_id,?2,recorded_at,json_set(snapshot_json,'$.id',?1,'$.shareholder_id',?1)
        FROM shareholder_link_revisions WHERE record_id=?3`,
    )
    .bind(lost, crypto.randomUUID(), entry.id)
    .run()
  expect(await failure(path, disclose(), { enabled })).toEqual({
    status: 503,
    message: "shareholder_register_unavailable",
  })
})

test("従業員の添付がすべて保全されていれば、消去の申請を作らずに保全を理由として残す", async () => {
  const { fixture, call, db, ok, receive } = await setup([...everything, "personal_data:erase"])
  const employee = fixture.people[3]!
  // 従業員のアカウントが持つ添付を一つ置き、訴訟のために保全する。
  const attachmentId = crypto.randomUUID()
  await db
    .prepare(
      `INSERT INTO system_attachments(id,owner_account_id,object_key,status,content_type,byte_size,
         file_name,plaintext_sha256,wrapped_dek,wrapped_dek_iv,content_iv,kek_version,created_at)
       VALUES (?1,?2,?3,'linked','application/pdf',10,'held.pdf',?4,'dek','dek-iv','content-iv',1,0)`,
    )
    .bind(attachmentId, employee.accountId, `att/${attachmentId}`, "a".repeat(64))
    .run()
  const access = openSystemAccess(createContext(db), fixture.people[0]!.accountId)
  const preserved = await new CreateAttachmentPreservation(access, {
    preservations: new AttachmentPreservationRepository(access),
  }).execute({
    id: crypto.randomUUID(),
    attachmentId,
    sha256: "a".repeat(64),
    kind: "hold",
    retainUntil: null,
    reason: "Kept for a pending dispute",
    actorAccountId: fixture.people[0]!.accountId,
    now: new Date(),
  })
  expect(preserved).not.toBeInstanceOf(Error)
  await prepareReview(fixture, call, "privacy_erasure")
  const own = await receive({
    kind: "erasure",
    requester: { type: "employee", employee_id: employee.employeeId },
  })
  expect((await own.verify()).status).toBe(200)
  await own.advance({ status: "in_progress" })
  const cases = async () =>
    (await db.prepare("SELECT COUNT(*) AS count FROM system_cases").first<{ count: number }>())
      ?.count
  const before = await cases()
  const erased = await ok<{ outcome: Json }>(`${root}/${own.id}/erasures`, {
    id: crypto.randomUUID(),
    request_id: own.id,
    target: {
      type: "employee",
      employee_id: employee.employeeId,
      template_code: "privacy_erasure",
    },
    blocked: null,
  })
  expect(erased.outcome).toEqual({
    type: "blocked",
    reason_kind: "legal_hold",
    detail: "All attachments are preserved",
  })
  expect(await cases()).toBe(before)
  const kept = await db
    .prepare("SELECT status, wrapped_dek FROM system_attachments WHERE id = ?1")
    .bind(attachmentId)
    .first<{ status: string; wrapped_dek: string | null }>()
  expect(kept).toEqual({ status: "linked", wrapped_dek: "dek" })
})

test("本人請求は請求者以外の問い合わせを消せず、本人でも保存期間を守る", async () => {
  const { failure, ok, person, receive } = await setup()
  const request = await receive({ kind: "erasure" })
  const own = (request.record().requester as { person_id: string }).person_id
  const other = await person()
  expect((await request.verify()).status).toBe(200)
  await request.advance({ status: "in_progress" })
  const path = `${root}/${request.id}/erasures`
  for (const personId of [own, other]) {
    const id = crypto.randomUUID()
    await ok("support/inquiries", {
      id,
      expected_revision: 0,
      subject: "Service",
      body: "Request details",
      channel: "email",
      received_at: request.record().received_at,
      requester: { type: "person", person_id: personId, contact_id: null },
      customer_type: null,
      assignee_id: null,
      status: "new",
      reason: "Received",
    })
    const erase = (basis: string) => ({
      id: crypto.randomUUID(),
      request_id: request.id,
      target: { type: "inquiry", inquiry_id: id, basis },
      blocked: null,
    })
    if (personId === own) {
      expect(await ok(path, erase("requester_request"))).toMatchObject({
        outcome: { type: "blocked", reason_kind: "retention_period" },
      })
    } else {
      for (const basis of ["requester_request", "individual_number", "retention_expired"]) {
        expect(await failure(path, erase(basis))).toEqual({
          status: 404,
          message: "inquiry_not_found",
        })
      }
    }
    expect(JSON.stringify(await ok(`support/inquiries?id=${id}`))).toContain("Request details")
  }
})

test("移行した従業員からの請求を元の識別子で検索する", async () => {
  const api = await setup()
  const { employeeId } = await addMigratedEmployee(api)
  const request = await api.receive({ requester: { type: "employee", employee_id: employeeId } })
  expect(await api.ok(root + "?employee_id=" + encodeURIComponent(employeeId))).toMatchObject({
    data: [{ id: request.id }],
  })
  expect((await api.send(root + "?employee_id=EMP%201")).status).toBe(400)
})
