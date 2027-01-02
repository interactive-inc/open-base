import { ResolveCompanyBusinessDateService } from "@open-base/core/company/kernel/domain/services/resolve-company-business-date.service"
import { paymentRequestOf } from "@open-base/core/accounting/payment-request/test/payment-request.test-support"
import { bankAccountOf } from "@open-base/core/external/bank-account/test/bank-account.test-support"
import { createAttachmentStorage } from "@tests/attachment-storage"
import { deleteRecord } from "@tests/delete-record"
import { employedApiFixture } from "@tests/employed-api"
import { grantPermissions } from "@tests/grant-permissions"
import { prepareReview } from "@tests/prepare-review"
import { expect } from "vitest"

const root = "accounting/payment-requests"

type Json = Record<string, unknown>
type Request = ReturnType<typeof paymentRequestOf>
type Row = Json & { id: string; revision: number; approval_payload: Json | null }

type Options = Readonly<{
  as?: "requester" | "approver" | "accountant"
  key?: string
  procedure?: string | null
  now?: string
  features?: string
}>

/**
 * 仕入先とその口座を一つずつ登録し、支払を依頼する人（requester）、承認する二人のうちの一人（approver）、全ての依頼を読めて扱えるが
 * 口座は読めない人（accountant）を用意する。
 */
export async function paymentRequestApi(
  existing?: Awaited<ReturnType<typeof employedApiFixture>> & {
    storage: ReturnType<typeof createAttachmentStorage>
  },
) {
  const storage = existing?.storage ?? createAttachmentStorage()
  const features = "counterparty,organization,purchase,bank-account,payment-request"
  const permissions = [
    "bank_account:read",
    "bank_account:write",
    "purchase:read",
    "payment_request:request",
  ]
  if (existing) {
    await existing.db.batch(permissions.map(existing.grant))
  }
  const api =
    existing ??
    (await employedApiFixture(
      "/",
      features,
      ["counterparty:read", "counterparty:write", "organization:read", ...permissions],
      0,
      storage.env,
    ))
  const { db, fixture } = api
  const people = {
    requester: api.person,
    approver: fixture.people[1]!,
    accountant: fixture.people[3]!,
  }
  await grantPermissions(db, people.accountant.accountId, [
    "payment_request:read",
    "payment_request:request",
    "payment_request:write",
  ])

  const call = (path: string, body?: Json, options: Options = {}) =>
    api.call(
      path,
      body,
      options.key,
      options.features ?? features,
      options.procedure === null ? undefined : (options.procedure ?? "payment_request_review@1"),
      people[options.as ?? "requester"],
      options.now,
    )
  const send = async (path: string, body: Json, options?: Options) => {
    const response = await call(path, body, options)
    return { status: response.status, ...((await response.json()) as Json) }
  }
  const save = (request: Json, options?: Options) => send(root, request, options)
  const list = async (query = "", options?: Options) => {
    const response = await call(`${root}?${query}`, undefined, options)
    expect(response.status, await response.clone().text()).toBe(200)
    return ((await response.json()) as { data: Row[] }).data
  }

  /** 最初の版だけの記録を消す。 */
  const remove = async (path: string) => {
    const result = await deleteRecord(api.call, path, 1)
    return { status: result.status, error: result.error }
  }

  const supplier = await api.subjectOf({
    id: crypto.randomUUID(),
    expected_revision: 0,
    name: "Example Supplier",
    status: "active",
  })
  expect(await send("external/counterparties", supplier)).toMatchObject({ status: 200 })
  const account = bankAccountOf({
    counterparty_id: supplier.id,
    number: "7654321",
    holder_name: "Alex Example",
  })
  expect(await send("external/bank-accounts", account)).toMatchObject({ status: 200 })

  const payee = { name: supplier.name, counterparty: { id: supplier.id, revision: 1 } }
  /** 仕入先の口座へ振り込む依頼の項目。 */
  const transfer = {
    payee,
    method: "bank_transfer" as const,
    bank_account: { id: account.id, revision: 1 },
  }

  const today = new ResolveCompanyBusinessDateService().resolve({
    now: fixture.context.env.NOW!,
    timeZone: "Asia/Tokyo",
  }) as string

  /** 依頼する人が、請求書のファイルを一つ預ける。 */
  const invoice = async (content = "%PDF-1.7 invoice", owner = people.requester) => ({
    ...(await storage.store(db, {
      ownerAccountId: owner.accountId,
      name: "invoice.pdf",
      content,
      at: fixture.at,
    })),
    form: "electronic" as const,
    received_on: today,
  })
  const requestOf = async (extra: Partial<Request> = {}) =>
    paymentRequestOf({ evidence: [await invoice()], ...extra })

  /** 購買の版を、承認を通さずに直に置く。 */
  const purchase = async (extra: Json = {}, id: string = crypto.randomUUID(), revision = 1) => {
    await db
      .prepare(
        "INSERT INTO purchase_catalog_revisions(record_id,revision,actor_account_id,request_id,idempotency_key,recorded_at,snapshot_json) VALUES(?,?,?,?,?,?,?)",
      )
      .bind(
        id,
        revision,
        people.requester.accountId,
        crypto.randomUUID(),
        crypto.randomUUID(),
        "2027-04-01T00:00:00.000Z",
        JSON.stringify({
          id,
          expected_revision: revision - 1,
          counterparty_id: supplier.id,
          status: "ordered",
          currency: "JPY",
          total_minor: 110000,
          notice: null,
          payment_limit_on: null,
          payment: null,
          ...extra,
        }),
      )
      .run()
    return id
  }

  const review = await prepareReview(fixture, api.call, "payment_request_review")
  /** 依頼の最新の版を本文にして、`as` の人が承認か取り消しを申請する。 */
  const submit = async (id: string, as: Options["as"] = "requester") => {
    const payload = (await list(`id=${id}`, { as }))[0]?.approval_payload
    const response = await call(
      review.applications,
      { template_code: "payment_request_review", payload },
      { as },
    )
    expect(response.status, await response.clone().text()).toBe(201)
    return (await response.json()) as Awaited<ReturnType<typeof review.submit>>
  }
  const approve = async (application: Awaited<ReturnType<typeof submit>>) => {
    await review.approve(application, 1)
    await review.approve(application, 2)
    return application.id
  }

  /** 依頼を記録し、承認を受けて、承認の版まで進める。返すのは承認の版の項目。 */
  const approvedOf = async (extra: Partial<Request> = {}) => {
    const request = await requestOf(extra)
    expect(await save(request)).toMatchObject({ status: 200, revision: 1 })
    const approved = {
      ...request,
      expected_revision: 1,
      status: "approved" as const,
      application_number: await approve(await submit(request.id)),
      reason: "Approved",
    }
    expect(await save(approved)).toMatchObject({ status: 200, revision: 2 })
    return approved
  }

  return {
    ...api,
    storage,
    people,
    call,
    send,
    save,
    list,
    remove,
    supplier,
    account,
    payee,
    transfer,
    today,
    invoice,
    requestOf,
    purchase,
    review,
    submit,
    approve,
    approvedOf,
  }
}
