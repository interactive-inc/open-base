import { ApplicationError, ConflictError, NotFoundError } from "@open-base/core/lib/errors"
import { repositoryFake, unitContext } from "@open-base/core/lib/database/context.test-support"
import type { InvoicePaymentEntity } from "@open-base/core/accounting/invoice/domain/entities/invoice-payment.entity"
import { InvoiceReceivableAdapter } from "@open-base/core/accounting/invoice/infrastructure/adapters/invoice-receivable.adapter"
import { InvoicePaymentRepository } from "@open-base/core/accounting/invoice/infrastructure/repositories/invoice-payment.repository"
import { InvoiceRepository } from "@open-base/core/accounting/invoice/infrastructure/repositories/invoice.repository"
import { expect, test } from "vitest"
import { RecordInvoice } from "@open-base/core/accounting/invoice/application/record-invoice"
import { InvoiceIssuerAdapter } from "@open-base/core/accounting/invoice/infrastructure/adapters/invoice-issuer.adapter"
import { InvoiceTaxAdapter } from "@open-base/core/accounting/invoice/infrastructure/adapters/invoice-tax.adapter"
import { RecordInvoicePayment } from "@open-base/core/accounting/invoice/application/record-invoice-payment"
import type { InvoiceEntity } from "@open-base/core/accounting/invoice/domain/entities/invoice.entity"
import type { InvoiceChangeValue } from "@open-base/core/accounting/invoice/domain/values/invoice-change.value"
import type { PaymentChangeValue } from "@open-base/core/accounting/invoice/domain/values/payment-change.value"
import {
  approvalFor,
  changed,
  contextOf,
  submissionFor,
  approver,
  customer,
  draftOf,
  draftEntity,
  issuer,
  lineOf,
  preparer,
  taxOf,
} from "@open-base/core/accounting/invoice/test/invoice.test-support"

type Fields = ConstructorParameters<typeof InvoiceChangeValue>[0]
type PaymentFields = ConstructorParameters<typeof PaymentChangeValue>[0]

const recordedAt = "2027-04-10T00:00:00Z"
const journal = {
  entryId: crypto.randomUUID(),
  accounts: {
    receivable: crypto.randomUUID(),
    revenue: crypto.randomUUID(),
    tax: crypto.randomUUID(),
    cash: crypto.randomUUID(),
  },
}
const inputs = {
  accountId: preparer,
  procedure: "invoice_review@1",
  submission: null,
  order: null,
  isCounterpartyRecorded: true,
  isContactUsable: true,
  isCustomerActive: true,
  isCustomerCurrent: true,
  billing: [],

  journal,
}

function fake(
  state: {
    replay?: InvoiceEntity
    latest?: InvoiceEntity
    original?: Awaited<ReturnType<InvoiceRepository["findOriginal"]>>
    failure?: ConflictError
  } = {},
) {
  const saved: {
    invoice: InvoiceEntity
    entry: Parameters<InvoiceRepository["save"]>[2]
  }[] = []
  const reads: string[] = []
  const store = {
    invoiceRepository: repositoryFake(InvoiceRepository, {
      load: async () => ({
        replay: state.replay ?? null,
        latest: state.latest ?? null,
        recordedAt: state.latest ? recordedAt : null,
      }),
      findOriginal: async () => {
        reads.push("original")
        return state.original ?? null
      },
      save: async (
        invoice: InvoiceEntity,
        _key: string,
        entry: Parameters<InvoiceRepository["save"]>[2],
      ) => {
        if (state.failure) {
          return state.failure
        }
        saved.push({ invoice, entry })
        return { id: invoice.id, revision: invoice.revision }
      },
    }),
  }
  return { store, saved, reads }
}

function preparation(
  state: {
    tax?: ConflictError
    outdated?: boolean
  } = {},
) {
  const calls: unknown[][] = []
  const prepare = {
    invoiceTaxAdapter: repositoryFake(InvoiceTaxAdapter, {
      execute: async (props) => {
        calls.push(["tax"])
        return (state.tax ?? {
          issuer,
          tax: taxOf(props.invoice.lines, props.invoice.price_basis),
        }) as Awaited<ReturnType<InvoiceTaxAdapter["execute"]>>
      },
    }),
    invoiceIssuerAdapter: repositoryFake(InvoiceIssuerAdapter, {
      execute: async (props) => {
        calls.push(["issuer", props.invoice.version.status, props.invoice.taxing.issuer.profile.id])
        return !state.outdated
      },
    }),
  }
  return { prepare, calls }
}

function issuing(draft: Readonly<{ version: Fields }>): Fields {
  return {
    ...draft.version,
    expected_revision: 1,
    status: "issued",
    change: { type: "issued", application_number: 7 },
    reason: "Issue",
  }
}

test("下書きは発行者と税額を求めて保存する", async () => {
  const { store, saved, reads } = fake()
  const { prepare, calls } = preparation()
  const command = draftOf({ lines: [lineOf(1000), lineOf(1000, "reduced_food")] })
  expect(
    await new RecordInvoice(unitContext, { ...store, ...prepare }).execute({
      ...command,
      ...inputs,
      key: crypto.randomUUID(),
    }),
  ).toEqual({
    id: command.id,
    revision: 1,
  })
  expect(calls).toEqual([["tax"], ["issuer", "draft", issuer.profile.id]])
  expect(reads).toEqual([])
  expect(saved[0]?.entry).toBeNull()
})

test("連絡先、取引先、契約のどれかを確かめられない下書きは、理由ごとの符号で拒否する", async () => {
  const contact = { id: crypto.randomUUID(), revision: 1 }
  const contractId = crypto.randomUUID()
  const period = { starts_on: "2027-04-01", ends_on: "2027-04-30" }
  const command = draftOf({
    contact,
    basis: {
      type: "contract",
      contract_id: contractId,
      contract_revision: 1,
      period,
    },
  })
  const contractProof = {
    id: contractId,
    revision: 1,
    customerId: customer.id,
    from: period.starts_on,
    to: period.ends_on,
    pricing: { method: "none" as const },
    get guard(): never {
      throw new Error("Unexpected SQL access")
    },
  }
  const run = async (state: Partial<typeof inputs> & { contractProof?: null }) => {
    const { store, saved } = fake()
    const { prepare } = preparation()
    const result = await new RecordInvoice(unitContext, { ...store, ...prepare }).execute({
      ...command,
      ...inputs,
      contractProof,
      ...state,
      key: crypto.randomUUID(),
    })
    return { result, saved }
  }
  const missing = await run({ isCounterpartyRecorded: false, isContactUsable: false })
  expect(missing.result).toMatchObject({
    constructor: NotFoundError,
    code: "counterparty_not_found",
  })
  expect(missing.saved).toEqual([])
  for (const [state, code] of [
    [{ isContactUsable: false, isCustomerActive: false }, "invoice_contact_mismatch"],
    [{ isCustomerActive: false, isCustomerCurrent: false }, "invoice_customer_inactive"],
    [{ isCustomerCurrent: false, contractProof: null }, "invoice_customer_outdated"],
    [{ contractProof: null }, "invoice_contract_inactive"],
  ] as const) {
    const { result, saved } = await run(state)
    expect(result).toMatchObject({ constructor: ConflictError, code })
    expect(saved).toEqual([])
  }
  const accepted = await run({})
  expect(accepted.result).toEqual({ id: command.id, revision: 1 })
  expect(accepted.saved).toHaveLength(1)
})

test("発行者を登録していない、端数処理を決めていない、計算できない下書きは保存しない", async () => {
  for (const failure of [
    "invoice_issuer_unregistered",
    "invoice_tax_rounding_unset",
    "invoice_tax_invalid",
  ] as const) {
    const { store, saved } = fake()
    const { prepare } = preparation({ tax: new ConflictError(failure) })
    expect(
      await new RecordInvoice(unitContext, { ...store, ...prepare }).execute({
        ...draftOf(),
        ...inputs,
        key: crypto.randomUUID(),
      }),
    ).toMatchObject({ constructor: ConflictError, code: failure })
    expect(saved).toEqual([])
  }
})

test("再送は保存せずに同じ版を返し、内容が違えば冪等キーの再利用として拒否する", async () => {
  const fields = draftOf()
  const draft = draftEntity(fields)
  const { store, saved } = fake({ replay: draft, latest: draft })
  const { prepare, calls } = preparation()
  const key = crypto.randomUUID()
  expect(
    await new RecordInvoice(unitContext, { ...store, ...prepare }).execute({
      ...fields,
      ...inputs,
      key,
    }),
  ).toEqual({
    id: draft.id,
    revision: 1,
  })
  const other = { ...fields, note: "Other" }
  expect(
    await new RecordInvoice(unitContext, { ...store, ...prepare }).execute({
      ...other,
      ...inputs,
      key,
    }),
  ).toMatchObject({ constructor: ConflictError, code: "idempotency_key_reused" })
  expect([saved, calls]).toEqual([[], []])
})

test("古い版を前提にした変更は外部の確認より先に競合として拒否する", async () => {
  const fields = draftOf()
  const draft = draftEntity(fields)
  const { store, saved, reads } = fake({ latest: draft })
  const { prepare, calls } = preparation()
  const stale = { ...fields, change: { type: "revised" as const } }
  expect(
    await new RecordInvoice(unitContext, { ...store, ...prepare }).execute({
      ...stale,
      ...inputs,
      key: crypto.randomUUID(),
    }),
  ).toMatchObject({ constructor: ConflictError, code: "invoice_revision_conflict" })
  expect([saved, reads, calls]).toEqual([[], [], []])
})

test("交付は下書きを作った人と下書きの時刻で承認を確かめ、発行者の登録情報が最新なら仕訳の下書きを渡して保存する", async () => {
  const draft = draftEntity()
  const { store, saved } = fake({ latest: draft })
  const { prepare, calls } = preparation()
  expect(
    await new RecordInvoice(unitContext, { ...store, ...prepare }).execute({
      ...issuing(draft),
      ...inputs,
      submission: submissionFor(draft.approvalPayload!),
      accountId: approver,
      key: crypto.randomUUID(),
    }),
  ).toEqual({
    id: draft.id,
    revision: 2,
  })
  expect(calls).toEqual([["issuer", "issued", issuer.profile.id]])
  expect(saved[0]?.entry).toMatchObject({ id: journal.entryId })
  const outdated = fake({ latest: draft })
  expect(
    await new RecordInvoice(unitContext, {
      ...outdated.store,
      ...preparation({
        outdated: true,
      }).prepare,
    }).execute({
      ...issuing(draft),
      ...inputs,
      submission: submissionFor(draft.approvalPayload!),
      accountId: approver,
      key: crypto.randomUUID(),
    }),
  ).toMatchObject({ constructor: ConflictError, code: "invoice_issuer_outdated" })
  expect(outdated.saved).toEqual([])
})

test("履歴の無い免税の自社では税抜価格の請求でも税込総額を計上し、仮受消費税を分けない", async () => {
  const fields = draftOf({ price_basis: "exclusive", lines: [lineOf(1000)] })
  const draft = changed(
    null,
    fields,
    contextOf(fields, {
      drafting: { issuer: { ...issuer, registration_number: null }, tax: taxOf(fields.lines) },
    }),
  )
  if (draft instanceof ApplicationError) {
    throw draft
  }
  const { store, saved } = fake({ latest: draft })
  const result = await new RecordInvoice(unitContext, {
    ...store,
    ...preparation().prepare,
  }).execute({
    ...issuing(draft),
    ...inputs,
    submission: submissionFor(draft.approvalPayload!),
    accountId: approver,
    key: crypto.randomUUID(),
  })
  expect(result).toMatchObject({ id: draft.id, revision: 2 })
  expect(saved[0]?.entry).toMatchObject({
    tax: null,
    lines: [
      { side: "debit", account_code: journal.accounts.receivable, amount_minor: 1100, tax: null },
      { side: "credit", account_code: journal.accounts.revenue, amount_minor: 1100, tax: null },
    ],
  })
})

test("仕訳の下書きを保存できない交付は、その理由をそのまま返す", async () => {
  const draft = draftEntity()
  const { store, saved } = fake({
    latest: draft,
    failure: new ConflictError("journal_account_invalid"),
  })
  const { prepare } = preparation()
  expect(
    await new RecordInvoice(unitContext, { ...store, ...prepare }).execute({
      ...issuing(draft),
      ...inputs,
      submission: submissionFor(draft.approvalPayload!),
      accountId: approver,
      key: crypto.randomUUID(),
    }),
  ).toMatchObject({ constructor: ConflictError, code: "journal_account_invalid" })
  expect(saved).toEqual([])
})

test("取消は取り消す人を申請した人として承認を確かめ、取引先と元の請求書を読まない", async () => {
  const draft = draftEntity()
  const issue = issuing(draft)
  const issued = changed(draft, issue, {
    accountId: approver,
    approval: approvalFor(draft.approvalPayload!),
    drafting: null,
    original: null,
    order: null,
  })
  if (issued instanceof ApplicationError) {
    throw issued
  }
  const { store, saved, reads } = fake({ latest: issued })
  const { prepare, calls } = preparation()
  const voiding = {
    ...issue,
    expected_revision: 2,
    status: "voided",
    change: { type: "voided", application_number: 9 },
    reason: "Wrong",
  } as const
  expect(
    await new RecordInvoice(unitContext, { ...store, ...prepare }).execute({
      ...voiding,
      ...inputs,
      submission: submissionFor(issued.approvalPayload!, {
        number: 9,
        author: approver,
        decider: preparer,
      }),
      accountId: approver,
      key: crypto.randomUUID(),
    }),
  ).toEqual({
    id: draft.id,
    revision: 3,
  })
  expect(calls).toEqual([])
  expect(reads).toEqual([])
  expect(saved[0]?.entry).toMatchObject({
    reverses: { context: "invoice", record_id: draft.id, revision: 2 },
    source: { context: "invoice_void", record_id: draft.id, revision: 3 },
  })
})

test("受注から作る請求書は受注の条件と照合し、元の請求書がある請求書は元を読む", async () => {
  const orderId = crypto.randomUUID()
  const line = lineOf(1000, "standard", { description: "Plan", order_line: 1 })
  const command = draftOf({ basis: { type: "order", order_id: orderId }, lines: [line] })
  const agreement = {
    customer_id: customer.id,
    currency: "JPY",
    lines: [
      {
        offering_name: "Plan",
        quantity: 1,
        unit_minor: 1000,
        discount_minor: 0,
      },
    ],
  }
  const { store, saved } = fake()
  const { prepare, calls } = preparation()
  expect(
    await new RecordInvoice(unitContext, { ...store, ...prepare }).execute({
      ...command,
      ...inputs,
      order: agreement,
      key: crypto.randomUUID(),
    }),
  ).toMatchObject({
    revision: 1,
  })
  expect(calls).toEqual([["tax"], ["issuer", "draft", issuer.profile.id]])
  expect(saved).toHaveLength(1)
  const { prepare: missing } = preparation()
  expect(
    await new RecordInvoice(unitContext, { ...fake().store, ...missing }).execute({
      ...command,
      ...inputs,
      key: crypto.randomUUID(),
    }),
  ).toMatchObject({ constructor: ConflictError, code: "invoice_order_mismatch" })
  const returning = draftOf({
    kind: "return",
    original: { invoice_id: crypto.randomUUID() },
    due_on: null,
    lines: [lineOf(1000, "standard", { tax: { ...lineOf(1).tax, date_basis: "original_sale" } })],
  })
  const absent = fake()
  expect(
    await new RecordInvoice(unitContext, {
      ...absent.store,
      ...preparation().prepare,
    }).execute({
      ...returning,
      ...inputs,
      key: crypto.randomUUID(),
    }),
  ).toMatchObject({ constructor: ConflictError, code: "invoice_original_invalid" })
  expect(absent.reads).toEqual(["original"])
})

test("入金は消し込む先の残りを読んで照合し、取引先の版が最新なら仕訳の下書きを渡して保存する", async () => {
  const invoiceId = crypto.randomUUID()
  const saved: unknown[][] = []
  const lookups: unknown[][] = []
  const store = {
    invoicePaymentRepository: repositoryFake(InvoicePaymentRepository, {
      load: async () => ({ replay: null, latest: null, recordedAt: null }),
      save: async (
        payment: InvoicePaymentEntity,
        _key: string,
        entry: Parameters<InvoicePaymentRepository["save"]>[2],
      ) => {
        saved.push([entry])
        return { id: payment.id, revision: 1 }
      },
    }),
    invoiceReceivableAdapter: repositoryFake(InvoiceReceivableAdapter, {
      findTargets: async (ids, excluding) => {
        lookups.push([ids, excluding])
        return [
          {
            id: invoiceId,
            kind: "invoice",
            status: "issued",
            counterparty_id: customer.id,
            outstanding_minor: 1000,
          },
        ]
      },
    }),
  }
  const command: PaymentFields = {
    id: crypto.randomUUID(),
    expected_revision: 0,
    counterparty: customer,
    received_on: "2027-05-10",
    amount_minor: 1500,
    method: "bank_transfer",
    reference: null,
    allocations: [{ invoice_id: invoiceId, amount_minor: 1000 }],
    status: "active",
    change: { type: "recorded" },
    reason: "Received",
  }
  expect(
    await new RecordInvoicePayment(unitContext, store).execute({
      accountId: crypto.randomUUID(),
      procedure: undefined,
      submission: null,
      ...command,
      isPayerCurrent: true,
      journal,
      key: crypto.randomUUID(),
    }),
  ).toEqual({
    id: command.id,
    revision: 1,
  })
  expect(lookups).toEqual([[[invoiceId], command.id]])
  expect(saved).toEqual([[expect.objectContaining({ id: journal.entryId })]])
  const over = { ...command, allocations: [{ invoice_id: invoiceId, amount_minor: 1001 }] }
  expect(
    await new RecordInvoicePayment(unitContext, store).execute({
      accountId: crypto.randomUUID(),
      procedure: undefined,
      submission: null,
      ...over,
      isPayerCurrent: true,
      journal,
      key: crypto.randomUUID(),
    }),
  ).toMatchObject({ constructor: ConflictError, code: "invoice_overallocated" })
  expect(saved).toHaveLength(1)
  expect(
    await new RecordInvoicePayment(unitContext, store).execute({
      accountId: crypto.randomUUID(),
      procedure: undefined,
      submission: null,
      ...command,
      isPayerCurrent: false,
      journal,
      key: crypto.randomUUID(),
    }),
  ).toMatchObject({
    constructor: ConflictError,
    code: "invoice_payment_counterparty_outdated",
  })
  expect(saved).toHaveLength(1)
})
