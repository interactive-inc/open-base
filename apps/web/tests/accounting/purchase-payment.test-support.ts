import { expect } from "vitest"
import type { createAttachmentStorage } from "@tests/attachment-storage"
import type { employedApiFixture } from "@tests/employed-api"
import { paymentRequestApi } from "@tests/accounting/payment-request-api"
import { prepareReview } from "@tests/prepare-review"
import {
  notice,
  requested,
} from "@open-base/core/procurement/purchase/test/purchase-command.test-support"

const purchasePath = "commerce/purchases"
const paymentPath = "accounting/payment-requests"
const books = "accounting/journals"
const features = "counterparty,organization,purchase,bank-account,payment-request,journal"
type Row = Record<string, unknown>

/** 仕訳の承認手続きと現金科目がある会社で、発注を検収し、分割払いのたびに試算表の未払残と照らす。 */
export async function purchasePayment(
  company: Awaited<ReturnType<typeof employedApiFixture>> & {
    storage: ReturnType<typeof createAttachmentStorage>
  },
  journal: Awaited<ReturnType<typeof prepareReview>>,
) {
  const api = await paymentRequestApi(company)
  await api.grant("purchase:write").run()
  const buy = await prepareReview(api.fixture, company.call, "purchase_review")
  const write = async (path: string, record: Row, key?: string) => {
    const response = await api.call(path, record, {
      ...(key === undefined ? {} : { key }),
      features,
      procedure: path === purchasePath ? "purchase_review@1" : "journal_review@1",
    })
    expect(response.status, await response.clone().text()).toBe(200)
    return (await response.json()) as { id: string; revision: number }
  }
  const approve = async (path: string, id: string, review: typeof buy) => {
    const response = await api.call(path + "?id=" + id, undefined, { features })
    const rows = (await response.json()) as { data: { approval_payload: Row }[] }
    const application = await review.submit(rows.data[0]!.approval_payload)
    await review.approve(application, 1)
    await review.approve(application, 2)
    return application.id
  }

  const request = {
    ...requested,
    counterparty_id: api.supplier.id,
    counterparty_name: api.supplier.name,
    lines: [requested.lines[0]!],
    total_minor: 500_000,
  }
  await write(purchasePath, request)
  const order = {
    ...request,
    expected_revision: 1,
    notice,
    status: "ordered",
    change: { type: "ordered", application_number: await approve(purchasePath, request.id, buy) },
  }
  await write(purchasePath, order)
  const received = {
    ...order,
    expected_revision: 2,
    status: "received",
    receipts: [{ received_on: "2026-06-30", note: null }],
    change: { type: "received" },
  }
  await write(purchasePath, received)
  const accepted = {
    ...received,
    expected_revision: 3,
    status: "accepted",
    inspections: [{ inspected_on: "2026-07-01", result: "accepted", note: null }],
    change: { type: "inspected" },
  }
  await write(purchasePath, accepted)
  const installments = [
    { due_on: "2026-07-10", amount_minor: 200_000 },
    { due_on: "2026-07-31", amount_minor: 300_000 },
  ]
  const approved = await api.approvedOf({
    ...api.transfer,
    purchase_ids: [request.id],
    issued_on: "2026-06-30",
    due_on: installments[0]!.due_on,
    amount_minor: 500_000,
    installments,
  })
  const query = "id=" + approved.id + "&reconcile=purchases"
  expect((await api.list("id=" + approved.id))[0]).not.toHaveProperty("reconciliation")
  expect((await api.call(paymentPath + "?" + query, undefined, { as: "accountant" })).status).toBe(
    403,
  )
  expect(
    (await api.call(paymentPath + "?" + query, undefined, { features: "payment-request" })).status,
  ).toBe(403)
  expect((await api.call(paymentPath + "?" + query + "&history=true")).status).toBe(400)

  for (const [code, name, category] of [
    ["210", "Payable", "liability"],
    ["500", "Services", "expense"],
  ]) {
    await write(books + "/accounts", {
      id: crypto.randomUUID(),
      expected_revision: 0,
      code,
      name,
      category,
      valid_from: "2020-01-01",
      valid_until: null,
      sub_accounts: [],
      status: "active",
      change: { type: "registered" },
      reason: "Register",
    })
  }
  const post = async (
    revision: number,
    entry_date: string,
    amount_minor: number,
    remaining: number,
  ) => {
    const entryPath = books + "/entries"
    const charge = revision === 4
    const actual = await api.list(query)
    const result = actual[0]!.reconciliation as { payments: { source: Row }[] }
    const source = charge
      ? { context: "purchase", record_id: request.id, revision }
      : result.payments.at(-1)!.source
    if (!charge) {
      expect(source).toEqual({
        context: "purchase_payment",
        record_id: request.id + ":" + (revision - 4),
        revision,
      })
    }
    const draft = {
      id: crypto.randomUUID(),
      expected_revision: 0,
      entry_date,
      description: charge ? "Accepted delivery" : "Payment recorded",
      counterparty: null,
      lines: ["debit", "credit"].map((side, index) => ({
        side,
        account_code: (charge ? ["500", "210"] : ["210", "100"])[index],
        sub_account_code: null,
        amount_minor,
        role: "amount",
        tax: null,
        memo: null,
      })),
      tax: null,
      source,
      corrects: null,
      evidence: [],
      status: "draft",
      change: { type: "drafted" },
      reason: "Reconcile",
    }
    await write(entryPath, draft)
    const duplicate = await api.call(entryPath, { ...draft, id: crypto.randomUUID() }, { features })
    expect(duplicate.status).toBe(409)
    expect(await duplicate.text()).toContain("journal_source_taken")
    const posted = {
      ...draft,
      expected_revision: 1,
      status: "posted",
      change: { type: "posted", application_number: await approve(entryPath, draft.id, journal) },
    }
    const key = crypto.randomUUID()
    expect(await write(entryPath, posted, key)).toEqual({ id: draft.id, revision: 2 })
    expect(await write(entryPath, posted, key)).toEqual({ id: draft.id, revision: 2 })
    expect(actual).toMatchObject([
      {
        id: approved.id,
        revision: 2,
        reconciliation: {
          approved_minor: 500_000,
          ordered_minor: 500_000,
          paid_minor: 500_000 - remaining,
          remaining_minor: remaining,
          status: charge ? "unpaid" : remaining ? "partial" : "settled",
          purchases: [{ id: request.id, revision, remaining_minor: remaining }],
          installments: [{ remaining_minor: charge ? 200_000 : 0 }, { remaining_minor: remaining }],
        },
      },
    ])
    const balance = await api.call(
      books + "/trial-balances?from=2026-01-01&to=2026-12-31",
      undefined,
      { features },
    )
    expect(await balance.json()).toMatchObject({
      balanced: true,
      accounts: expect.arrayContaining([
        expect.objectContaining({ code: "210", closing_minor: remaining }),
      ]),
    })
  }
  await post(4, "2026-07-01", 500_000, 500_000)

  const parts = installments.map(({ due_on, amount_minor }) => ({
    paid_on: due_on,
    amount_minor,
    method: "bank_transfer",
    note: null,
  }))
  const first = {
    ...accepted,
    expected_revision: 4,
    change: { type: "paid" },
    payment: { ...parts[0], parts: parts.slice(0, 1) },
  }
  const key = crypto.randomUUID()
  expect(await write(purchasePath, first, key)).toEqual({ id: request.id, revision: 5 })
  expect(await write(purchasePath, first, key)).toEqual({ id: request.id, revision: 5 })
  await post(5, "2026-07-10", 200_000, 300_000)
  const last = {
    ...first,
    expected_revision: 5,
    payment: { ...parts[1], parts, amount_minor: 500_000 },
  }
  await write(purchasePath, last)
  await post(6, "2026-07-31", 300_000, 0)
  expect(await api.list(query)).toMatchObject([
    {
      reconciliation: {
        installments: [
          { paid_by_due_minor: 200_000, shortfall_minor: 0 },
          { paid_by_due_minor: 500_000, shortfall_minor: 0 },
        ],
      },
    },
  ])
}
