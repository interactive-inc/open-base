import { ResolveCompanyBusinessDateService } from "@open-base/core/company/kernel/domain/services/resolve-company-business-date.service"
import { createAttachmentStorage } from "@tests/attachment-storage"
import { employedApiFixture } from "@tests/employed-api"
import { grantPermissions } from "@tests/grant-permissions"
import { prepareReview } from "@tests/prepare-review"
import { expect, test } from "vitest"

const root = "accounting/expenses"
const procedure = "expense_review@1"

type Json = Record<string, unknown>

/** 立て替えた人は people[0]、承認する二人は people[1] と people[2]、関係の無い従業員は people[3]。 */
async function setup() {
  const storage = createAttachmentStorage()
  const api = await employedApiFixture(
    "/",
    "counterparty,tax,expense",
    ["tax:read", "expense:read", "expense:write"],
    0,
    { ...storage.env, EXPENSE_TAX_PERIOD_START: "04-01" },
  )
  const { call, db, fixture, person } = api
  const [, first, second, outsider] = fixture.people as [
    typeof person,
    typeof person,
    typeof person,
    typeof person,
  ]
  const review = await prepareReview(fixture, call, "expense_review")
  const today = new ResolveCompanyBusinessDateService().resolve({
    now: fixture.context.env.NOW!,
    timeZone: "Asia/Tokyo",
  }) as string
  const draftWith = async (content: string) => ({
    id: crypto.randomUUID(),
    expected_revision: 0,
    spent_on: "2027-04-10",
    payee: { name: "Example Cafe", registration_number: "T1234567890123", counterparty: null },
    purpose: "Meeting with a customer",
    account_code: null,
    lines: [
      { category: "standard", amount_minor: 1100, stated_tax_minor: 100, transitional: null },
    ],
    evidence: [
      {
        ...(await storage.store(db, {
          ownerAccountId: person.accountId,
          name: "receipt.pdf",
          content,
          at: fixture.at,
        })),
        form: "scan",
        received_on: today,
      },
    ],
    corrects: null,
    note: null,
    status: "draft",
    change: { type: "drafted" } as Json,
    reason: "Claim",
  })
  const send = async (body: Json, as = person) => {
    const response = await call(root, body, undefined, undefined, procedure, as)
    expect(response.status, await response.clone().text()).toBe(200)
  }
  /** 版の承認か取消の申請を出し、申請を返す。 */
  const submit = async (id: string, as = person) => {
    const listed = await call(
      `${root}?id=${id}`,
      undefined,
      undefined,
      undefined,
      undefined,
      as === person ? person : outsider,
    )
    const { data } = (await listed.json()) as { data: { approval_payload: Json }[] }
    const response = await call(
      review.applications,
      { template_code: "expense_review", payload: data[0]!.approval_payload },
      undefined,
      undefined,
      undefined,
      as,
    )
    expect(response.status, await response.clone().text()).toBe(201)
    return (await response.json()) as { id: number; decision_target: unknown }
  }
  const withdraw = async (number: number) => {
    const response = await call(
      `${review.applications}/${number}`,
      undefined,
      undefined,
      undefined,
      undefined,
      person,
      undefined,
      {},
      "DELETE",
    )
    expect(response.status, await response.clone().text()).toBeLessThan(300)
  }
  const open = (
    draft: { id: string; evidence: { attachment_id: string }[] },
    options: {
      as?: typeof person
      application?: number
      revision?: number
      procedure?: string
    } = {},
  ) =>
    call(
      `${root}/${draft.id}/revisions/${options.revision ?? 1}/evidence/${draft.evidence[0]!.attachment_id}` +
        (options.application === undefined ? "" : `?application_number=${options.application}`),
      undefined,
      undefined,
      undefined,
      options.procedure ?? procedure,
      options.as ?? person,
    )
  const reads = async () => {
    const rows = await db
      .prepare(
        "SELECT actor_account_id,target_type,target_id,metadata_json FROM system_audit_events WHERE action='expense.evidence.read' ORDER BY rowid",
      )
      .all<Record<string, string>>()
    return rows.results.map(({ metadata_json, ...row }) => ({
      ...row,
      metadata: JSON.parse(metadata_json!) as unknown,
    }))
  }
  return {
    ...api,
    storage,
    first,
    second,
    outsider,
    review,
    draftWith,
    send,
    submit,
    withdraw,
    open,
    reads,
  }
}

test("本人が開ける領収書も汎用ファイルの検索には出ない", async () => {
  const { call, db, person, draftWith, send, open } = await setup()
  const draft = await draftWith("%PDF-1.7 receipt")
  await send(draft)
  expect((await open(draft)).status).toBe(200)
  await grantPermissions(db, person.accountId, ["organization:read"])
  const response = await call("knowledge/files?search=receipt.pdf", undefined, undefined, "all")
  expect(response.status).toBe(200)
  expect(await response.json()).toEqual({ data: [], next_offset: null })
})

const missing = { error: "attachment not found", code: "attachment_not_found" }

test("証憑は立て替えた本人と全員の経費を見られる人が開け、ほかの従業員には無い経費と同じに答える", async () => {
  const { open, send, draftWith, outsider, first, second, db, person, reads } = await setup()
  const draft = await draftWith("%PDF-1.7 receipt")
  await send(draft)
  const own = await open(draft)
  expect(own.status).toBe(200)
  expect(await own.text()).toBe("%PDF-1.7 receipt")
  expect((await open(draft, { as: outsider })).status).toBe(403)
  await grantPermissions(db, outsider.accountId, ["expense:read"])
  for (const response of [
    await open(draft, { as: outsider }),
    await open({ ...draft, id: crypto.randomUUID() }, { as: outsider }),
    await open(draft, { revision: 2 }),
  ]) {
    expect(response.status).toBe(404)
    expect(await response.json()).toEqual(missing)
  }
  await grantPermissions(db, first.accountId, ["expense:read", "expense:audit"])
  await grantPermissions(db, second.accountId, ["expense:read", "expense:settle"])
  for (const as of [first, second]) {
    expect((await open(draft, { as })).status).toBe(200)
  }
  expect(await reads()).toEqual(
    [person, first, second].map((reader) => ({
      actor_account_id: reader.accountId,
      target_type: "expense",
      target_id: draft.id,
      metadata: {
        attachmentId: draft.evidence[0]!.attachment_id,
        sha256: draft.evidence[0]!.sha256,
        byteSize: draft.evidence[0]!.byte_size,
        revision: 1,
        request_id: expect.any(String),
      },
    })),
  )
})

test("承認する人は、申請の番号を付けると、その申請の版の証憑だけを開ける", async () => {
  const f = await setup()
  const { open, send, submit, draftWith, first, second, outsider, db, review } = f
  const draft = await draftWith("%PDF-1.7 receipt")
  const other = await draftWith("%PDF-1.7 another receipt")
  await send(draft)
  await send(other)
  const application = await submit(draft.id)
  const detail = (as: typeof first) =>
    f
      .call(
        `${review.applications}/${application.id}`,
        undefined,
        undefined,
        undefined,
        procedure,
        as,
      )
      .then((response) => response.json())
  expect(await detail(first)).toMatchObject({ evidence: null })
  const asked = { as: first, application: application.id }
  // 経費の参照の権限は、判断する人にも要る。
  expect((await open(draft, asked)).status).toBe(403)
  for (const reader of [first, second]) {
    await grantPermissions(db, reader.accountId, ["expense:read"])
  }
  await grantPermissions(db, outsider.accountId, ["expense:read", "application:read:all"])
  expect(await detail(outsider)).toMatchObject({ evidence: null })
  expect(await detail(first)).toMatchObject({
    evidence: [{ file_name: "receipt.pdf", content_type: "application/pdf" }],
  })
  expect(
    await db
      .prepare(
        "SELECT json_extract(metadata_json,'$.records[0].revision') AS revision FROM system_audit_events WHERE actor_account_id=? AND target_id=? AND action='expense.records.read'",
      )
      .bind(first.accountId, draft.id)
      .first("revision"),
  ).toBe(1)
  const opened = await open(draft, asked)
  expect(opened.status).toBe(200)
  expect(await opened.text()).toBe("%PDF-1.7 receipt")
  expect(await f.reads()).toMatchObject([
    { actor_account_id: first.accountId, metadata: { applicationNumber: application.id } },
  ])
  // 番号を付けない要求、ほかの経費、判断する人でない従業員、手続きを設定していない配備では開けない。
  for (const response of [
    await open(draft, { as: first }),
    await open(draft, { as: first, application: application.id + 1 }),
    await open(other, asked),
    await open(draft, { as: outsider, application: application.id }),
    await open(draft, { ...asked, procedure: "expense_review@2" }),
  ]) {
    expect(response.status).toBe(404)
    expect(await response.json()).toEqual(missing)
  }
  // 申請した後に直した版は、前の版の申請では開けない。前の版は開けるまま。
  await send({
    ...draft,
    expected_revision: 1,
    purpose: "Meeting with a supplier",
    change: { type: "revised" },
    reason: "Fix the purpose",
  })
  expect((await open(draft, { ...asked, revision: 2 })).status).toBe(404)
  expect((await open(draft, asked)).status).toBe(200)
  // 判断した後も、判断した人は開ける。
  await review.approve(application, 1)
  expect((await open(draft, asked)).status).toBe(200)
  await review.approve(application, 2)
  for (const as of [first, second]) {
    expect((await open(draft, { ...asked, as })).status).toBe(200)
  }
})

test("取り下げた申請と、他人が出した同じ本文の申請では、もう判断した人も開けない", async () => {
  const { open, send, submit, withdraw, draftWith, first, second, outsider, db, review } =
    await setup()
  for (const reader of [first, second]) {
    await grantPermissions(db, reader.accountId, ["expense:read"])
  }
  await grantPermissions(db, outsider.accountId, ["expense:read", "expense:settle"])
  const draft = await draftWith("%PDF-1.7 receipt")
  await send(draft)
  const copied = await submit(draft.id, outsider)
  expect((await open(draft, { as: first, application: copied.id })).status).toBe(404)
  const application = await submit(draft.id)
  await review.approve(application, 1)
  for (const as of [first, second]) {
    expect((await open(draft, { as, application: application.id })).status).toBe(200)
  }
  await withdraw(application.id)
  for (const as of [first, second]) {
    expect((await open(draft, { as, application: application.id })).status).toBe(404)
  }
})

test("承認する人から委任を受けた人は、委任が効く間だけ開ける", async () => {
  const { open, send, submit, draftWith, first, outsider, db, fixture } = await setup()
  await grantPermissions(db, outsider.accountId, ["expense:read"])
  const draft = await draftWith("%PDF-1.7 receipt")
  await send(draft)
  const asked = { as: outsider, application: (await submit(draft.id)).id }
  expect((await open(draft, asked)).status).toBe(404)
  await db
    .prepare(
      "INSERT INTO system_delegations(id,delegator_account_id,delegate_account_id,starts_at,ends_at,created_at) VALUES(?1,?2,?3,?4,?5,?4)",
    )
    .bind(
      crypto.randomUUID(),
      first.accountId,
      outsider.accountId,
      fixture.at.getTime(),
      fixture.at.getTime() + 60_000,
    )
    .run()
  expect((await open(draft, asked)).status).toBe(200)
  await db.prepare("UPDATE system_delegations SET revoked_at=?").bind(fixture.at.getTime()).run()
  expect((await open(draft, asked)).status).toBe(404)
})

test("承認した経費の取消を判断する人は、承認した版の証憑を開ける", async () => {
  const { open, send, submit, draftWith, first, outsider, db, review } = await setup()
  await grantPermissions(db, first.accountId, ["expense:read"])
  await grantPermissions(db, outsider.accountId, ["expense:read", "expense:settle"])
  const draft = await draftWith("%PDF-1.7 receipt")
  await send(draft)
  const approval = await submit(draft.id)
  await review.approve(approval, 1)
  await review.approve(approval, 2)
  await send({
    ...draft,
    expected_revision: 1,
    status: "approved",
    change: { type: "approved", application_number: approval.id },
    reason: "Approved",
  })
  const voiding = await submit(draft.id, outsider)
  const asked = { as: first, application: voiding.id }
  expect((await open(draft, { ...asked, revision: 2 })).status).toBe(200)
  expect((await open(draft, asked)).status).toBe(404)
})

test("本体を開く間に申請が取り下げられたら返さず、取り出した記録も残さない", async () => {
  const { open, send, submit, withdraw, draftWith, first, db, storage, reads } = await setup()
  await grantPermissions(db, first.accountId, ["expense:read"])
  const draft = await draftWith("%PDF-1.7 receipt")
  await send(draft)
  const asked = { as: first, application: (await submit(draft.id)).id }
  let withdrawn = false
  const get = storage.bucket.get.bind(storage.bucket)
  storage.bucket.get = async (key, options) => {
    const object = await get(key, options)
    await withdraw(asked.application)
    withdrawn = true
    return object
  }
  const response = await open(draft, asked)
  expect(withdrawn).toBe(true)
  expect(response.status).toBe(503)
  expect(await response.text()).not.toContain("receipt")
  expect(await reads()).toEqual([])
})
