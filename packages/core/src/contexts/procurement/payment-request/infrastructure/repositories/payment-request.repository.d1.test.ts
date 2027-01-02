import { expect, test } from "vitest"
import { createLocalD1Database } from "@tests/system/create-local-d1-database.test-support"
import { ConflictError } from "@open-base/core/lib/errors"
import { createContext } from "@open-base/core/lib/database/create-context"
import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import type { PayeeAccount } from "@open-base/core/procurement/payment-request/domain/values/payee-account.value"
import { PaymentRequestChangeValue } from "@open-base/core/procurement/payment-request/domain/values/payment-request-change.value"
import { PaymentRequestRepository } from "@open-base/core/procurement/payment-request/infrastructure/repositories/payment-request.repository"
import { IsBankAccountReferencedByPaymentRequests } from "@open-base/core/procurement/payment-request/interface/queries/is-bank-account-referenced-by-payment-requests"
import { IsCounterpartyReferencedByPaymentRequests } from "@open-base/core/procurement/payment-request/interface/queries/is-counterparty-referenced-by-payment-requests"
import {
  invoiceFileOf,
  payeeAccountOf,
  paymentRequestEntityOf,
  paymentRequestOf,
  requester,
  transferTo,
} from "@open-base/core/procurement/payment-request/test/payment-request.test-support"

type Fields = ReturnType<typeof paymentRequestOf>

const page = { history: false, offset: 0, limit: 50 }

const approved = { status: "approved", application_number: 7 } as const
const voided = { status: "voided", application_number: 8 } as const

/**
 * 全migrationを適用したローカルD1に、記録する人のアカウントを一つ置く。`issued` には準備した文が、`disclosed` には監査に残した記録の
 * 並びが順に入る。
 */
async function setup(onRead?: (target: string) => Promise<void>) {
  const db = await createLocalD1Database()
  const accountId = crypto.randomUUID()
  const issued: string[] = []
  const disclosed: { target: string; records: { id: string; revision: number }[] }[] = []

  await db
    .prepare(
      "INSERT INTO system_accounts(id,status,token_version,created_at,updated_at) VALUES (?,'active',0,0,0)",
    )
    .bind(accountId)
    .run()

  const context = withRevisionAccess(
    createContext({
      prepare: (query) => {
        issued.push(query)
        return db.prepare(query)
      },
      batch: db.batch.bind(db),
    }),
    {
      guards: [],
      accountId,
      requestId: crypto.randomUUID(),
      now: new Date("2027-04-30T00:00:00.000Z"),
      today: "2027-04-30",
      disclose: async (target, records) => {
        disclosed.push({ target, records: [...records] })
        await onRead?.(target)
      },
      audit: () => [],
    },
  )

  const requests = new PaymentRequestRepository(context)

  /** 状態の変え方と証憑の添付を確かめずに、版を一つ保存する。 */
  const save = async (extra: Partial<Fields> = {}) => {
    const request = paymentRequestOf(extra)
    expect(await requests.save(paymentRequestEntityOf(request), crypto.randomUUID())).toMatchObject(
      { id: request.id },
    )
    return request
  }

  /** 口座の台帳に、口座の版を一つ置く。 */
  const saveAccount = async (account: PayeeAccount, counterpartyId: string) => {
    const { id, revision, ...fields } = account
    await db
      .prepare(
        "INSERT INTO bank_account_revisions(record_id,revision,actor_account_id,request_id,idempotency_key,recorded_at,snapshot_json) VALUES (?,?,?,?,?,?,?)",
      )
      .bind(
        id,
        revision,
        accountId,
        crypto.randomUUID(),
        crypto.randomUUID(),
        "2027-04-01T00:00:00.000Z",
        JSON.stringify({
          id,
          expected_revision: revision - 1,
          counterparty_id: counterpartyId,
          ...fields,
          status: "active",
          reason: "Account registration or correction",
        }),
      )
      .run()
  }

  /** 依頼を準備した後に取消や支払の版が先に入る順番を再現する。 */
  const purchaseOf = async (supplier: string) => {
    const id = crypto.randomUUID()
    const append = (revision: number, status: string, amount?: number) =>
      db
        .prepare(
          "INSERT INTO purchase_catalog_revisions(record_id,revision,actor_account_id,request_id,idempotency_key,recorded_at,snapshot_json) VALUES (?,?,?,?,?,?,?)",
        )
        .bind(
          id,
          revision,
          accountId,
          crypto.randomUUID(),
          crypto.randomUUID(),
          "2027-04-30T00:00:00.000Z",
          JSON.stringify({
            id,
            expected_revision: revision - 1,
            counterparty_id: supplier,
            currency: "JPY",
            total_minor: 110_000,
            status,
            notice: { payment_due_on: "2027-05-31" },
            payment_limit_on: null,
            payment:
              amount === undefined
                ? null
                : { paid_on: "2027-04-30", amount_minor: amount, method: "cash" },
          }),
        )
        .run()
    await append(1, "requested")
    await append(2, "ordered")
    return {
      id,
      pay: (amount: number) => append(3, "ordered", amount),
      cancel: () => append(3, "cancelled"),
    }
  }

  const idsOf = async (query: Partial<Parameters<typeof requests.list>[0]>) =>
    (await requests.list({ ...page, ...query }, false)).map((request) => request.id)

  return { db, issued, disclosed, context, requests, save, saveAccount, purchaseOf, idsOf }
}

const payee = (id: string) => ({ name: "Example Supplier", counterparty: { id, revision: 1 } })

test("相手、購買、状態、請求書の日付、額、依頼した人、名前の一部で絞る", async () => {
  const { requests, save, idsOf, purchaseOf } = await setup()
  const supplier = crypto.randomUUID()
  const purchase = (await purchaseOf(supplier)).id
  const cleaning = await save({ payee: payee(supplier), purchase_ids: [purchase] })
  const rent = await save({
    name: "Rent",
    payee: { name: "Sample Estate", counterparty: null },
    amount_minor: 500000,
    issued_on: "2027-05-01",
  })
  await save({ ...rent, expected_revision: 1, status: "discarded" })

  expect((await idsOf({})).toSorted()).toEqual([cleaning.id, rent.id].toSorted())
  expect(await idsOf({ counterparty_id: supplier })).toEqual([cleaning.id])
  expect(await idsOf({ purchase_id: purchase })).toEqual([cleaning.id])
  expect(await idsOf({ purchase_id: crypto.randomUUID() })).toEqual([])
  expect(await idsOf({ status: "draft" })).toEqual([cleaning.id])
  expect(await idsOf({ status: "discarded" })).toEqual([rent.id])
  expect(await idsOf({ from: "2027-05-01" })).toEqual([rent.id])
  expect(await idsOf({ to: "2027-04-30" })).toEqual([cleaning.id])
  expect(await idsOf({ min_minor: 110001 })).toEqual([rent.id])
  expect(await idsOf({ max_minor: 110000 })).toEqual([cleaning.id])
  expect(await idsOf({ requested_by: requester })).toHaveLength(2)
  expect(await idsOf({ requested_by: crypto.randomUUID() })).toEqual([])
  expect(await idsOf({ search: "CLEANING" })).toEqual([cleaning.id])
  expect(await idsOf({ search: "estate" })).toEqual([rent.id])
  expect(await requests.list({ ...page, id: rent.id, history: true }, false)).toMatchObject([
    { revision: 2, status: "discarded", approval_payload: null },
    { revision: 1, status: "draft", approval_payload: { payment_request_action: "approve" } },
  ])
})

test("期日で絞ると期日の順に並べ、直す前の版の期日は数えない", async () => {
  const { save, idsOf } = await setup()
  const last = await save({ due_on: "2027-05-31" })
  const first = await save({ due_on: "2027-05-01" })
  const moved = await save({ due_on: "2027-05-10" })
  await save({ ...moved, expected_revision: 1, due_on: "2027-06-01" })

  expect(await idsOf({ due_from: "2027-05-01", due_by: "2027-05-31" })).toEqual([first.id, last.id])
  expect(await idsOf({ due_from: "2027-05-02" })).toEqual([last.id, moved.id])
  expect(await idsOf({ due_by: "2027-05-31", limit: 1, offset: 1 })).toEqual([last.id])
})

test("口座の番号は、口座を読める人に返す承認の本文にだけ入れ、読んだ口座の版を監査に残す", async () => {
  const { disclosed, requests, save, saveAccount } = await setup()
  const account = payeeAccountOf({ holder_name_kana: "エグザンプル" })
  const transfer = transferTo(account)
  const counterpartyId = transfer.payee.counterparty.id
  await saveAccount(account, counterpartyId)
  const request = await save(transfer)
  await saveAccount({ ...account, revision: 2, number: "7654321" }, counterpartyId)
  // 口座の訂正前に準備した承認は保存できない。既存の依頼の開示・取り下げは引き続き行える。
  const approving = paymentRequestEntityOf({ ...request, ...approved, expected_revision: 1 })
  expect(await requests.save(approving, crypto.randomUUID())).toMatchObject({
    code: "reference_unavailable",
  })

  const hidden = await requests.list({ ...page }, false)
  expect(hidden).toMatchObject([{ id: request.id, approval_payload: null }])
  expect(hidden[0]).not.toHaveProperty("bank_account_review")
  expect(JSON.stringify(hidden)).not.toContain(account.number)
  expect(disclosed.map((entry) => entry.target)).toEqual(["payment_request"])

  // 依頼が指すのは前の版なので、後から直した番号は出ない。
  const shown = await requests.list({ ...page }, true)
  expect(shown[0]).toMatchObject({ bank_account_review: "review" })
  expect(
    JSON.parse(shown[0]?.approval_payload?.payment_request_terms ?? "{}").bank_account,
  ).toEqual(account)
  expect(disclosed.at(-1)).toEqual({
    target: "bank_account",
    records: [{ id: account.id, revision: 1 }],
  })

  await save({ ...request, expected_revision: 1, status: "discarded" })
  disclosed.length = 0
  expect(await requests.list({ ...page }, true)).toMatchObject([{ approval_payload: null }])
  expect(disclosed.map((entry) => entry.target)).toEqual(["payment_request"])
})

test("同じ購買を指す依頼は、取り消すまで一つだけで、確かめた後に届いた依頼も保存と同時に断る", async () => {
  const { requests, save, purchaseOf } = await setup()
  const supplier = crypto.randomUUID()
  const [purchase, other] = [(await purchaseOf(supplier)).id, (await purchaseOf(supplier)).id]
  const held = { payee: payee(supplier), purchase_ids: [purchase] }
  const first = await save(held)
  const second = paymentRequestOf({ payee: payee(supplier), purchase_ids: [other, purchase] })

  const isTaken = (fields: Fields) =>
    requests.isPurchaseTaken(new PaymentRequestChangeValue(fields))
  const saveSecond = () => requests.save(paymentRequestEntityOf(second), crypto.randomUUID())
  const unavailable = { constructor: ConflictError, code: "reference_unavailable" }

  // 自分自身とは比べない。購買を指さない依頼と、別の購買の依頼は、いくつでも置ける。
  expect(await isTaken({ ...first, expected_revision: 1 })).toBe(false)
  await save({ payee: payee(supplier) })
  await save({ payee: payee(supplier), purchase_ids: [(await purchaseOf(supplier)).id] })

  expect(await isTaken(second)).toBe(true)
  expect(await saveSecond()).toMatchObject(unavailable)
  await save({ ...first, ...approved, expected_revision: 1 })
  expect(await isTaken(second)).toBe(true)
  expect(await saveSecond()).toMatchObject(unavailable)
  expect(await requests.list({ ...page, id: second.id }, false)).toEqual([])

  await save({ ...first, ...voided, expected_revision: 2 })
  expect(await isTaken(second)).toBe(false)
  expect(await saveSecond()).toEqual({ id: second.id, revision: 1 })

  // 下書きから購買を外しても、取り下げても、ほかの依頼が指せる。
  await save({ ...second, expected_revision: 1, purchase_ids: [other] })
  expect(await isTaken(paymentRequestOf(held))).toBe(false)
  await save({ ...second, expected_revision: 2, status: "discarded" })
  expect(await isTaken(paymentRequestOf({ ...held, purchase_ids: [other] }))).toBe(false)
})

test("取引先と口座からの参照を、前の版で指したものも含めて答える", async () => {
  const { context, save, saveAccount } = await setup()
  const account = payeeAccountOf()
  const transfer = transferTo(account)
  await saveAccount(account, transfer.payee.counterparty.id)
  const request = await save(transfer)
  await save({
    ...request,
    expected_revision: 1,
    payee: { name: "Example Supplier", counterparty: null },
    bank_account: null,
    evidence: [invoiceFileOf()],
  })

  const isCounterpartyReferenced = (counterpartyId: string) =>
    new IsCounterpartyReferencedByPaymentRequests(context).execute({ counterpartyId })
  const isBankAccountReferenced = (bankAccountId: string) =>
    new IsBankAccountReferencedByPaymentRequests(context).execute({ bankAccountId })
  expect(await isCounterpartyReferenced(request.payee.counterparty?.id ?? "")).toBe(true)
  expect(await isCounterpartyReferenced(crypto.randomUUID())).toBe(false)
  expect(await isBankAccountReferenced(account.id)).toBe(true)
  expect(await isBankAccountReferenced(crypto.randomUUID())).toBe(false)
})

test("期日の範囲、取引先、口座、同じ購買の依頼は、全件を読まずに索引で引く", async () => {
  const { db, issued, context, requests, save, saveAccount, purchaseOf } = await setup()
  const account = payeeAccountOf()
  const transfer = transferTo(account)
  await saveAccount(account, transfer.payee.counterparty.id)
  const request = await save({
    ...transfer,
    purchase_ids: [(await purchaseOf(transfer.payee.counterparty.id)).id],
  })
  const counterpartyId = request.payee.counterparty?.id ?? ""

  const planOf = async (run: () => Promise<unknown>) => {
    issued.length = 0
    await run()
    expect(issued).toHaveLength(1)
    const query = issued[0] ?? ""
    const explained = await db
      .prepare(`EXPLAIN QUERY PLAN ${query}`)
      .bind(...Array.from({ length: query.split("?").length - 1 }, () => "[]"))
      .all<{ detail: string }>()
    const details = explained.results.map((row) => row.detail).join("\n")
    expect(details).not.toMatch(/SCAN (current|payment_request_revisions)/)
    return details
  }

  const due = await planOf(() =>
    requests.list({ ...page, due_from: "2027-05-01", due_by: "2027-05-31" }, false),
  )
  expect(due).toContain("USING INDEX payment_request_due")
  // 期日の順に索引を読むので、並べ替えは同じ期日の中だけで済む。
  expect(due).not.toContain("USE TEMP B-TREE FOR ORDER BY")

  const installments = await planOf(() =>
    requests.list({ ...page, due_scope: "any", due_from: "2027-05-01" }, false),
  )
  expect(installments).toContain("USING INDEX payment_request_last_due")

  for (const run of [
    () => requests.list({ ...page, counterparty_id: counterpartyId, search: "Office" }, false),
    () => requests.isPurchaseTaken(new PaymentRequestChangeValue(request)),
    () => new IsCounterpartyReferencedByPaymentRequests(context).execute({ counterpartyId }),
  ]) {
    expect(await planOf(run)).toContain("USING INDEX payment_request_counterparty")
  }

  expect(
    await planOf(() =>
      new IsBankAccountReferencedByPaymentRequests(context).execute({ bankAccountId: account.id }),
    ),
  ).toContain("USING INDEX payment_request_bank_account")
})

test("下書きと承認の保存時に支払済みか取消に変わった購買を拒み、取り下げは妨げない", async () => {
  const { requests, save, purchaseOf } = await setup()
  const supplier = crypto.randomUUID()
  for (const pay of [false, true]) {
    const purchase = await purchaseOf(supplier)
    const draft = await save({ payee: payee(supplier), purchase_ids: [purchase.id] })
    const approving = paymentRequestEntityOf({ ...draft, ...approved, expected_revision: 1 })
    if (pay) {
      await purchase.pay(110_000)
    } else {
      await purchase.cancel()
    }
    expect(await requests.save(approving, crypto.randomUUID())).toMatchObject({
      code: "reference_unavailable",
    })
    expect(await requests.list({ ...page, id: draft.id }, false)).toMatchObject([
      { revision: 1, status: "draft" },
    ])
    await save({ ...draft, expected_revision: 1, status: "discarded" })
    expect(
      await requests.save(
        paymentRequestEntityOf({ ...draft, id: crypto.randomUUID() }),
        crypto.randomUUID(),
      ),
    ).toMatchObject({ code: "reference_unavailable" })
  }
})

test("依頼を読んだ直後の取消と別依頼の支払を旧依頼に紐付けず、再照会で単発の不足を示す", async () => {
  let advance: (() => Promise<void>) | undefined
  const { requests, save, purchaseOf } = await setup(async (target) => {
    if (target === "payment_request" && advance) {
      const run = advance
      advance = undefined
      await run()
    }
  })
  const supplier = crypto.randomUUID()
  const purchase = await purchaseOf(supplier)
  const fields = { payee: payee(supplier), purchase_ids: [purchase.id] }
  const original = await save(fields)
  await save({ ...original, ...approved, expected_revision: 1 })
  const replacement = crypto.randomUUID()
  advance = async () => {
    await save({ ...original, ...voided, expected_revision: 2 })
    const next = await save({ ...fields, id: replacement })
    await save({ ...next, ...approved, application_number: 9, expected_revision: 1 })
    await purchase.pay(90_000)
  }
  const read = (id: string) => requests.list({ ...page, id, reconcile: "purchases" }, false)
  await expect(read(original.id)).rejects.toMatchObject({
    code: "payment_request_revision_conflict",
  })
  expect(await read(original.id)).toMatchObject([{ status: "voided", reconciliation: null }])
  expect(await read(replacement)).toMatchObject([
    {
      status: "approved",
      reconciliation: { status: "review", reason: "amount_mismatch", remaining_minor: 20_000 },
    },
  ])
})
