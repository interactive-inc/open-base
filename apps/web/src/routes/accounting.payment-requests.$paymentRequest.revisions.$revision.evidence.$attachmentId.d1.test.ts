import { expect, test } from "vitest"
import { paymentRequestApi } from "@tests/accounting/payment-request-api"
import { grantPermissions } from "@tests/grant-permissions"

type As = NonNullable<Parameters<Awaited<ReturnType<typeof paymentRequestApi>>["call"]>[2]>["as"]

const missing = { error: "attachment not found", code: "attachment_not_found" }

async function setup() {
  const api = await paymentRequestApi()
  /** 依頼の版が結んだ、最初の証憑を開く。 */
  const open = (
    request: { id: string; evidence: { attachment_id: string }[] },
    options: { as?: As; application?: number; revision?: number; procedure?: string } = {},
  ) =>
    api.call(
      `accounting/payment-requests/${request.id}/revisions/${options.revision ?? 1}/evidence/${request.evidence[0]!.attachment_id}` +
        (options.application === undefined ? "" : `?application_number=${options.application}`),
      undefined,
      { as: options.as, procedure: options.procedure },
    )
  const events = async (action: string) =>
    (
      await api.db
        .prepare(
          "SELECT actor_account_id,target_type,target_id,metadata_json FROM system_audit_events WHERE action=? ORDER BY rowid",
        )
        .bind(action)
        .all<Record<string, string>>()
    ).results.map(({ metadata_json, ...row }) => ({
      ...row,
      metadata: JSON.parse(metadata_json!) as unknown,
    }))
  const save = async (request: Parameters<typeof api.save>[0]) =>
    expect(await api.save(request)).toMatchObject({ status: 200 })
  return { ...api, open, events, save }
}

test("証憑は依頼した本人と全ての依頼を読める人が開け、ほかの従業員には無い依頼と同じに答える", async () => {
  const { db, open, save, requestOf, events, people } = await setup()
  const request = await requestOf()
  await save(request)
  const own = await open(request)
  expect(own.status).toBe(200)
  expect(await own.text()).toBe("%PDF-1.7 invoice")
  expect((await open(request, { as: "accountant" })).status).toBe(200)

  expect((await open(request, { as: "approver" })).status).toBe(403)
  await grantPermissions(db, people.approver.accountId, ["payment_request:request"])
  for (const response of [
    await open(request, { as: "approver" }),
    await open({ ...request, id: crypto.randomUUID() }, { as: "approver" }),
    await open(request, { revision: 2 }),
    await open({ ...request, evidence: [{ attachment_id: crypto.randomUUID() }] }),
  ]) {
    expect(response.status).toBe(404)
    expect(await response.json()).toEqual(missing)
  }

  expect(await events("payment_request.evidence.read")).toEqual(
    [people.requester, people.accountant].map((reader) => ({
      actor_account_id: reader.accountId,
      target_type: "payment_request",
      target_id: request.id,
      metadata: {
        attachmentId: request.evidence[0]!.attachment_id,
        sha256: request.evidence[0]!.sha256,
        byteSize: request.evidence[0]!.byte_size,
        revision: 1,
        request_id: expect.any(String),
      },
    })),
  )
})

test("承認する人は、申請の番号を付けると、口座を読む権限が無くても、その申請の版の証憑だけを開ける", async () => {
  const { db, call, review, open, save, submit, requestOf, invoice, transfer, events, people } =
    await setup()
  const request = await requestOf(transfer)
  const other = await requestOf({ evidence: [await invoice("%PDF-1.7 another invoice")] })
  await save(request)
  await save(other)
  const application = (await submit(request.id)).id
  const as = "approver" as const
  // 依頼の権限は、判断する人にも要る。
  expect((await open(request, { as, application })).status).toBe(403)
  await grantPermissions(db, people.approver.accountId, ["payment_request:request"])
  const before = await events("bank_account.records.read")
  const detail = await call(`${review.applications}/${application}`, undefined, { as })
  expect(await detail.json()).toMatchObject({
    evidence: [{ file_name: "invoice.pdf", content_type: "application/pdf" }],
  })
  const opened = await open(request, { as, application })
  expect(opened.status).toBe(200)
  expect(await opened.text()).toBe("%PDF-1.7 invoice")
  expect(await events("payment_request.evidence.read")).toMatchObject([
    { actor_account_id: people.approver.accountId, metadata: { applicationNumber: application } },
  ])
  // 口座の中身は申請と照らすためにだけ読むので、口座を読んだことにはしない。
  expect(await events("bank_account.records.read")).toEqual(before)

  for (const response of [
    await open(request, { as }),
    await open(request, { as, application: application + 1 }),
    await open(other, { as, application }),
    await open(request, { as, application, procedure: "payment_request_review@2" }),
  ]) {
    expect(response.status).toBe(404)
    expect(await response.json()).toEqual(missing)
  }

  // 申請した後に直した版は、前の版の申請では開けない。前の版は開けるまま。
  await save({ ...request, expected_revision: 1, due_on: "2027-06-30", reason: "New due date" })
  expect((await open(request, { as, application, revision: 2 })).status).toBe(404)
  expect((await open(request, { as, application })).status).toBe(200)
})

test("依頼した人でない人が下書きを申請しても、判断する人は証憑を開けない", async () => {
  const { db, open, save, submit, requestOf, people } = await setup()
  await grantPermissions(db, people.approver.accountId, ["payment_request:request"])
  const request = await requestOf()
  await save(request)
  const application = (await submit(request.id, "accountant")).id
  const response = await open(request, { as: "approver", application })
  expect(response.status).toBe(404)
  expect(await response.json()).toEqual(missing)
})

test("取り消しを判断する人は、承認した版の証憑を開ける", async () => {
  const { db, open, submit, approvedOf, people } = await setup()
  await grantPermissions(db, people.approver.accountId, ["payment_request:request"])
  const approved = await approvedOf()
  const asked = {
    as: "approver" as const,
    application: (await submit(approved.id, "accountant")).id,
  }
  expect((await open(approved, { ...asked, revision: 2 })).status).toBe(200)
  expect((await open(approved, asked)).status).toBe(404)
})
