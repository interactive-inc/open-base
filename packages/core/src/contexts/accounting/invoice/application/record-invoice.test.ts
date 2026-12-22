import { ApplicationError, ConflictError, NotFoundError } from "@open-base/core/lib/errors"
import {
  fakeWriteEffect,
  repositoryFake,
  unitContext,
} from "@open-base/core/lib/database/context.test-support"
import type { InvoicePaymentEntity } from "@open-base/core/accounting/invoice/domain/entities/invoice-payment.entity"
import { InvoiceReceivableAdapter } from "@open-base/core/accounting/invoice/infrastructure/adapters/invoice-receivable.adapter"
import { InvoicePaymentRepository } from "@open-base/core/accounting/invoice/infrastructure/repositories/invoice-payment.repository"
import { InvoiceRepository } from "@open-base/core/accounting/invoice/infrastructure/repositories/invoice.repository"
import { expect, test } from "vitest"
import { RecordInvoice } from "@open-base/core/accounting/invoice/application/record-invoice"
import { CalculateInvoiceTax } from "@open-base/core/accounting/invoice/interface/queries/calculate-invoice-tax"
import { IsTaxProfileVersionCurrent } from "@open-base/core/accounting/tax/interface/queries/is-tax-profile-version-current"
import { IsContractActive } from "@open-base/core/commerce/contract/interface/queries/is-contract-active"
import { ReadOrderAgreement } from "@open-base/core/commerce/order/interface/queries/read-order-agreement"
import { IsSubjectContact } from "@open-base/core/external/contact/interface/queries/is-subject-contact"
import { IsCustomerVersionCurrent } from "@open-base/core/external/counterparty/interface/queries/is-customer-version-current"
import { IsPartyActive } from "@open-base/core/external/counterparty/interface/queries/is-party-active"
import { ReadCounterpartySubject } from "@open-base/core/external/counterparty/interface/queries/read-counterparty-subject"
import { VerifyApprovedSubmission } from "@open-base/core/system/workflow/interface/operations/verify-approved-submission"
import { RecordInvoicePayment } from "@open-base/core/accounting/invoice/application/record-invoice-payment"
import {
  type InvoiceSnapshot,
  InvoiceEntity,
} from "@open-base/core/accounting/invoice/domain/entities/invoice.entity"
import type { InvoiceChangeValue } from "@open-base/core/accounting/invoice/domain/values/invoice-change.value"
import type { InvoiceOriginalTarget } from "@open-base/core/accounting/invoice/domain/services/check-invoice-original.service"
import type { PaymentChangeValue } from "@open-base/core/accounting/invoice/domain/values/payment-change.value"
import {
  approvalFor,
  approver,
  customer,
  draftOf,
  draftSnapshot,
  issuer,
  lineOf,
  preparer,
  taxOf,
} from "@open-base/core/accounting/invoice/test/invoice.test-support"

/** 承認の照合が返す文。ユースケースは使わない。 */
const unusedGuard = fakeWriteEffect({ kind: "approval-guard" })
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
  at: new Date("2027-04-12T00:00:00Z"),
  journal,
}

function fake(
  state: {
    replay?: { snapshot: InvoiceSnapshot; revision: number }
    latest?: InvoiceSnapshot
    original?: InvoiceOriginalTarget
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
        return { id: invoice.id, revision: invoice.expectedRevision + 1 }
      },
    }),
  }
  return { store, saved, reads }
}

type Agreement = NonNullable<Awaited<ReturnType<ReadOrderAgreement["execute"]>>>

function preparation(
  state: {
    approval?: ReturnType<typeof approvalFor>
    tax?: ConflictError
    order?: Agreement["agreement"]
    subject?: { type: "person"; id: string } | null
    invalid?: "contact" | "active" | "current" | "issuer" | "contract"
  } = {},
) {
  const calls: unknown[][] = []
  const prepare = {
    approval: repositoryFake(VerifyApprovedSubmission, {
      execute: async (props) => {
        calls.push(["authorize", props.number, props.author, props.submittedAt])
        if (!state.approval) {
          throw new Error("unexpected authorization")
        }
        return { approval: state.approval, guard: unusedGuard }
      },
    }),
    calculateInvoiceTax: repositoryFake(CalculateInvoiceTax, {
      execute: async (props) => {
        calls.push(["tax"])
        return (state.tax ?? {
          issuer,
          tax: taxOf(props.invoice.lines, props.invoice.price_basis),
        }) as Awaited<ReturnType<CalculateInvoiceTax["execute"]>>
      },
    }),
    readOrderAgreement: repositoryFake(ReadOrderAgreement, {
      execute: async (props) => {
        calls.push(["order", props.id])
        return state.order ? { agreement: state.order, guard: unusedGuard } : null
      },
    }),
    readCounterpartySubject: repositoryFake(ReadCounterpartySubject, {
      execute: async (props) => {
        calls.push(["subject", props.id])
        return state.subject ?? null
      },
    }),
    isSubjectContact: repositoryFake(IsSubjectContact, {
      execute: async (props) => {
        calls.push(["contact", props.contact.id, props.on])
        return state.invalid !== "contact"
      },
    }),
    isPartyActive: repositoryFake(IsPartyActive, {
      execute: async (props) => {
        calls.push(["active", props.id, props.role, props.date])
        return state.invalid !== "active"
      },
    }),
    isCustomerVersionCurrent: repositoryFake(IsCustomerVersionCurrent, {
      execute: async (props) => {
        calls.push(["current", props.id])
        return state.invalid !== "current"
      },
    }),
    isTaxProfileVersionCurrent: repositoryFake(IsTaxProfileVersionCurrent, {
      execute: async (props) => {
        calls.push(["issuer", props.id])
        return state.invalid !== "issuer"
      },
    }),
    isContractActive: repositoryFake(IsContractActive, {
      execute: async (props) => {
        calls.push(["contract", props.date])
        return state.invalid !== "contract"
      },
    }),
  }
  return { prepare, calls }
}

/** 取引先が交付の日に有効で、名称と版が最新かを確かめた呼び出し。 */
const customerCalls = (on: string) => [
  ["active", customer.id, "customer", on],
  ["current", customer.id],
]

function issuing(draft: InvoiceSnapshot): Readonly<InvoiceChangeValue> {
  return {
    ...InvoiceEntity.commandOf(draft),
    expected_revision: 1,
    status: "issued",
    change: { type: "issued", application_number: 7 },
    reason: "Issue",
  }
}

test("下書きは発行者と税額を求め、取引先が有効で最新の版かを確かめて保存する", async () => {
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
  expect(calls).toEqual([["tax"], ...customerCalls(command.issued_on)])
  expect(reads).toEqual([])
  expect(saved[0]?.entry).toBeNull()
})

test("連絡先、取引先、契約のどれかを確かめられない下書きは、理由ごとの符号で拒否する", async () => {
  const contact = { id: crypto.randomUUID(), revision: 1 }
  const period = { starts_on: "2027-04-01", ends_on: "2027-04-30" }
  const command = draftOf({
    contact,
    basis: {
      type: "contract",
      contract_id: crypto.randomUUID(),
      contract_revision: 1,
      period,
    },
  })
  const subject = { type: "person" as const, id: crypto.randomUUID() }
  const run = async (state: Parameters<typeof preparation>[0]) => {
    const { store, saved } = fake()
    const { prepare, calls } = preparation(state)
    const result = await new RecordInvoice(unitContext, { ...store, ...prepare }).execute({
      ...command,
      ...inputs,
      key: crypto.randomUUID(),
    })
    return { result, saved, calls }
  }
  const missing = await run({ subject: null })
  expect(missing.result).toMatchObject({
    constructor: NotFoundError,
    code: "counterparty_not_found",
  })
  expect(missing.saved).toEqual([])
  for (const [invalid, code] of [
    ["contact", "invoice_contact_mismatch"],
    ["active", "invoice_customer_inactive"],
    ["current", "invoice_customer_outdated"],
    ["contract", "invoice_contract_inactive"],
  ] as const) {
    const { result, saved } = await run({ subject, invalid })
    expect(result).toMatchObject({ constructor: ConflictError, code })
    expect(saved).toEqual([])
  }
  const accepted = await run({ subject })
  expect(accepted.result).toEqual({ id: command.id, revision: 1 })
  expect(accepted.calls).toEqual([
    ["tax"],
    ["subject", customer.id],
    ["contact", contact.id, command.issued_on],
    ...customerCalls(command.issued_on),
    ["contract", period.starts_on],
    ["contract", period.ends_on],
  ])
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
  const draft = draftSnapshot()
  const { store, saved } = fake({ replay: { snapshot: draft, revision: 1 }, latest: draft })
  const { prepare, calls } = preparation()
  const key = crypto.randomUUID()
  expect(
    await new RecordInvoice(unitContext, { ...store, ...prepare }).execute({
      ...InvoiceEntity.commandOf(draft),
      ...inputs,
      key,
    }),
  ).toEqual({
    id: draft.id,
    revision: 1,
  })
  const other = { ...InvoiceEntity.commandOf(draft), note: "Other" }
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
  const draft = draftSnapshot()
  const { store, saved, reads } = fake({ latest: draft })
  const { prepare, calls } = preparation()
  const stale = { ...InvoiceEntity.commandOf(draft), change: { type: "revised" as const } }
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
  const draft = draftSnapshot()
  const { store, saved } = fake({ latest: draft })
  const { prepare, calls } = preparation({
    approval: approvalFor(InvoiceEntity.approvalPayloadOf(draft)!),
  })
  expect(
    await new RecordInvoice(unitContext, { ...store, ...prepare }).execute({
      ...issuing(draft),
      ...inputs,
      accountId: approver,
      key: crypto.randomUUID(),
    }),
  ).toEqual({
    id: draft.id,
    revision: 2,
  })
  expect(calls).toEqual([
    ["authorize", 7, preparer, recordedAt],
    ...customerCalls(draft.issued_on),
    ["issuer", issuer.profile.id],
  ])
  expect(saved[0]?.entry).toMatchObject({ id: journal.entryId })
  const outdated = fake({ latest: draft })
  expect(
    await new RecordInvoice(unitContext, {
      ...outdated.store,
      ...preparation({
        approval: approvalFor(InvoiceEntity.approvalPayloadOf(draft)!),
        invalid: "issuer",
      }).prepare,
    }).execute({
      ...issuing(draft),
      ...inputs,
      accountId: approver,
      key: crypto.randomUUID(),
    }),
  ).toMatchObject({ constructor: ConflictError, code: "invoice_issuer_outdated" })
  expect(outdated.saved).toEqual([])
})

test("仕訳の下書きを保存できない交付は、その理由をそのまま返す", async () => {
  const draft = draftSnapshot()
  const { store, saved } = fake({
    latest: draft,
    failure: new ConflictError("journal_account_invalid"),
  })
  const { prepare } = preparation({
    approval: approvalFor(InvoiceEntity.approvalPayloadOf(draft)!),
  })
  expect(
    await new RecordInvoice(unitContext, { ...store, ...prepare }).execute({
      ...issuing(draft),
      ...inputs,
      accountId: approver,
      key: crypto.randomUUID(),
    }),
  ).toMatchObject({ constructor: ConflictError, code: "journal_account_invalid" })
  expect(saved).toEqual([])
})

test("取消は取り消す人を申請した人として承認を確かめ、取引先と元の請求書を読まない", async () => {
  const draft = draftSnapshot()
  const issued = InvoiceEntity.change(draft, issuing(draft), {
    accountId: approver,
    approval: approvalFor(InvoiceEntity.approvalPayloadOf(draft)!),
    drafting: null,
    original: null,
    order: null,
  })
  if (issued instanceof ApplicationError) {
    throw issued
  }
  const { store, saved, reads } = fake({ latest: issued.toSnapshot() })
  const { prepare, calls } = preparation({
    approval: approvalFor(InvoiceEntity.approvalPayloadOf(issued.toSnapshot())!, {
      number: 9,
      author: approver,
      decider: preparer,
    }),
  })
  const voiding = {
    ...InvoiceEntity.commandOf(issued.toSnapshot()),
    expected_revision: 2,
    status: "voided",
    change: { type: "voided", application_number: 9 },
    reason: "Wrong",
  } as const
  expect(
    await new RecordInvoice(unitContext, { ...store, ...prepare }).execute({
      ...voiding,
      ...inputs,
      accountId: approver,
      key: crypto.randomUUID(),
    }),
  ).toEqual({
    id: draft.id,
    revision: 3,
  })
  expect(calls).toEqual([["authorize", 9, approver, recordedAt]])
  expect(reads).toEqual([])
  expect(saved[0]?.entry).toBeNull()
})

test("受注から作る請求書は受注の条件を読み、元の請求書がある請求書は元を読む", async () => {
  const orderId = crypto.randomUUID()
  const line = lineOf(1000, "standard", { description: "Plan", order_line: 1 })
  const command = draftOf({ basis: { type: "order", order_id: orderId }, lines: [line] })
  const agreement = {
    customer_id: customer.id,
    customer_revision: customer.revision,
    customer_name: customer.name,
    currency: "JPY",
    total_minor: 1000,
    lines: [
      {
        offering_id: crypto.randomUUID(),
        offering_name: "Plan",
        quantity: 1,
        unit_minor: 1000,
        discount_minor: 0,
      },
    ],
  }
  const { store, saved } = fake()
  const { prepare, calls } = preparation({ order: agreement })
  expect(
    await new RecordInvoice(unitContext, { ...store, ...prepare }).execute({
      ...command,
      ...inputs,
      key: crypto.randomUUID(),
    }),
  ).toMatchObject({
    revision: 1,
  })
  expect(calls).toEqual([["tax"], ["order", orderId], ...customerCalls(command.issued_on)])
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
  const command: Readonly<PaymentChangeValue> = {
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
  const prepare = preparation().prepare
  expect(
    await new RecordInvoicePayment(unitContext, { ...store, ...prepare }).execute({
      ...command,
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
    await new RecordInvoicePayment(unitContext, { ...store, ...prepare }).execute({
      ...over,
      journal,
      key: crypto.randomUUID(),
    }),
  ).toMatchObject({ constructor: ConflictError, code: "invoice_overallocated" })
  expect(saved).toHaveLength(1)
  expect(
    await new RecordInvoicePayment(unitContext, {
      ...store,
      ...preparation({ invalid: "current" }).prepare,
    }).execute({ ...command, journal, key: crypto.randomUUID() }),
  ).toMatchObject({
    constructor: ConflictError,
    code: "invoice_payment_counterparty_outdated",
  })
  expect(saved).toHaveLength(1)
})
