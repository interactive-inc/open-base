import { expect, test } from "vitest"
import {
  saveInvoice,
  type InvoicePreparation,
  type InvoiceStore,
} from "@open-base/core/accounting/invoice/application/save-invoice"
import {
  saveInvoicePayment,
  type InvoicePaymentStore,
} from "@open-base/core/accounting/invoice/application/save-invoice-payment"
import {
  InvoiceEntity,
  invoiceApprovalPayloadOf,
  invoiceCommandOf,
  type InvoiceSnapshot,
} from "@open-base/core/accounting/invoice/domain/entities/invoice.entity"
import type { InvoiceCommand } from "@open-base/core/accounting/invoice/domain/invoice-command"
import type { InvoiceOriginalTarget } from "@open-base/core/accounting/invoice/domain/policies/check-invoice-original.policy"
import type { InvoicePaymentCommand } from "@open-base/core/accounting/invoice/domain/payment-command"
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
} from "@open-base/core/accounting/invoice/domain/invoice.test-support"

const guard = { kind: "approval-guard" } as unknown as D1PreparedStatement
const taxGuard = { kind: "tax-guard" } as unknown as D1PreparedStatement
const orderGuard = { kind: "order-guard" } as unknown as D1PreparedStatement
const reference = { kind: "reference" } as unknown as D1PreparedStatement
const effect = { kind: "journal-draft" } as unknown as D1PreparedStatement
const recordedAt = "2027-04-10T00:00:00Z"

function fake(
  state: {
    replay?: { snapshot: InvoiceSnapshot; revision: number }
    latest?: InvoiceSnapshot
    original?: InvoiceOriginalTarget
  } = {},
) {
  const saved: {
    invoice: InvoiceEntity
    references: readonly D1PreparedStatement[]
    effects: readonly D1PreparedStatement[]
  }[] = []
  const reads: string[] = []
  const store: InvoiceStore = {
    invoices: {
      load: async () => ({
        replay: state.replay ?? null,
        latest: state.latest ?? null,
        recordedAt: state.latest ? recordedAt : null,
      }),
      findOriginal: async () => {
        reads.push("original")
        return state.original ?? null
      },
      save: async (invoice, _key, references, effects) => {
        saved.push({ invoice, references, effects: effects ?? [] })
        return { id: invoice.snapshot.id, revision: invoice.snapshot.expected_revision + 1 }
      },
    },
  }
  return { store, saved, reads }
}

function preparation(overrides: Partial<InvoicePreparation> = {}) {
  const calls: unknown[][] = []
  const prepare: InvoicePreparation = {
    accountId: preparer,
    authorize: async (...args) => {
      calls.push(["authorize", ...args])
      throw new Error("unexpected authorization")
    },
    draft: async (invoice) => {
      calls.push(["draft"])
      return { issuer, tax: taxOf(invoice.lines, invoice.price_basis), guards: [taxGuard] }
    },
    order: async (id) => {
      calls.push(["order", id])
      return null
    },
    references: async (invoice) => (invoice.checksReferences ? [reference] : []),
    effects: async (invoice) => (invoice.snapshot.status === "issued" ? [effect] : []),
    ...overrides,
  }
  return { prepare, calls }
}

function issuing(draft: InvoiceSnapshot): InvoiceCommand {
  return {
    ...invoiceCommandOf(draft),
    expected_revision: 1,
    status: "issued",
    change: { type: "issued", application_number: 7 },
    reason: "Issue",
  }
}

test("下書きは発行者と税額を消費税の公開操作で求め、計算の照合と取引先の確認を同じバッチに並べる", async () => {
  const { store, saved, reads } = fake()
  const { prepare, calls } = preparation()
  const command = draftOf({ lines: [lineOf(1000), lineOf(1000, "reduced_food")] })
  expect(await saveInvoice(store, command, crypto.randomUUID(), prepare)).toEqual({
    id: command.id,
    revision: 1,
  })
  expect(calls).toEqual([["draft"]])
  expect(reads).toEqual([])
  expect(saved[0]?.references).toEqual([taxGuard, reference])
  expect(saved[0]?.effects).toEqual([])
})

test("発行者を登録していない、端数処理を決めていない、計算できない下書きは保存しない", async () => {
  for (const failure of [
    "invoice_issuer_unregistered",
    "invoice_tax_rounding_unset",
    "invoice_tax_invalid",
  ] as const) {
    const { store, saved } = fake()
    const { prepare } = preparation({ draft: async () => failure })
    expect(await saveInvoice(store, draftOf(), crypto.randomUUID(), prepare)).toBe(failure)
    expect(saved).toEqual([])
  }
})

test("再送は保存せずに同じ版を返し、内容が違えば冪等キーの再利用として拒否する", async () => {
  const draft = draftSnapshot()
  const { store, saved } = fake({ replay: { snapshot: draft, revision: 1 }, latest: draft })
  const { prepare, calls } = preparation()
  const key = crypto.randomUUID()
  expect(await saveInvoice(store, invoiceCommandOf(draft), key, prepare)).toEqual({
    id: draft.id,
    revision: 1,
  })
  const other = { ...invoiceCommandOf(draft), note: "Other" }
  expect(await saveInvoice(store, other, key, prepare)).toBe("idempotency_key_reused")
  expect([saved, calls]).toEqual([[], []])
})

test("古い版を前提にした変更は外部の確認より先に競合として拒否する", async () => {
  const draft = draftSnapshot()
  const { store, saved, reads } = fake({ latest: draft })
  const { prepare, calls } = preparation()
  const stale = { ...invoiceCommandOf(draft), change: { type: "revised" as const } }
  expect(await saveInvoice(store, stale, crypto.randomUUID(), prepare)).toBe(
    "invoice_revision_conflict",
  )
  expect([saved, reads, calls]).toEqual([[], [], []])
})

test("交付は下書きを作った人と下書きの時刻で承認を確かめ、仕訳の下書きを同じバッチに並べる", async () => {
  const draft = draftSnapshot()
  const { store, saved } = fake({ latest: draft })
  const { prepare, calls } = preparation({
    accountId: approver,
    authorize: async (...args) => {
      calls.push(["authorize", ...args])
      return { approval: approvalFor(invoiceApprovalPayloadOf(draft)!), guard }
    },
  })
  expect(await saveInvoice(store, issuing(draft), crypto.randomUUID(), prepare)).toEqual({
    id: draft.id,
    revision: 2,
  })
  expect(calls).toEqual([["authorize", 7, preparer, recordedAt]])
  expect(saved[0]?.references).toEqual([guard, reference])
  expect(saved[0]?.effects).toEqual([effect])
})

test("仕訳の下書きを作れない交付は保存しない", async () => {
  const draft = draftSnapshot()
  const { store, saved } = fake({ latest: draft })
  const { prepare } = preparation({
    authorize: async () => ({ approval: approvalFor(invoiceApprovalPayloadOf(draft)!), guard }),
    effects: async () => "journal_account_invalid",
  })
  expect(await saveInvoice(store, issuing(draft), crypto.randomUUID(), prepare)).toBe(
    "journal_account_invalid",
  )
  expect(saved).toEqual([])
})

test("取消は取り消す人を申請した人として承認を確かめ、取引先と元の請求書を読まない", async () => {
  const draft = draftSnapshot()
  const issued = InvoiceEntity.change(draft, issuing(draft), {
    accountId: approver,
    approval: approvalFor(invoiceApprovalPayloadOf(draft)!),
    drafting: null,
    original: null,
    order: null,
  })
  if (typeof issued === "string") throw new Error(issued)
  const { store, saved, reads } = fake({ latest: issued.snapshot })
  const { prepare, calls } = preparation({
    accountId: approver,
    authorize: async (...args) => {
      calls.push(["authorize", ...args])
      return {
        approval: approvalFor(invoiceApprovalPayloadOf(issued.snapshot)!, {
          number: 9,
          author: approver,
          decider: preparer,
        }),
        guard,
      }
    },
  })
  const voiding = {
    ...invoiceCommandOf(issued.snapshot),
    expected_revision: 2,
    status: "voided",
    change: { type: "voided", application_number: 9 },
    reason: "Wrong",
  } as const
  expect(await saveInvoice(store, voiding, crypto.randomUUID(), prepare)).toEqual({
    id: draft.id,
    revision: 3,
  })
  expect(calls).toEqual([["authorize", 9, approver, recordedAt]])
  expect(reads).toEqual([])
  expect(saved[0]?.references).toEqual([guard])
  expect(saved[0]?.effects).toEqual([])
})

test("受注から作る請求書は受注の条件と受注の照合を読み、元の請求書がある請求書は元を読む", async () => {
  const orderId = crypto.randomUUID()
  const line = lineOf(1000, "standard", { description: "Plan", order_line: 1 })
  const command = draftOf({ basis: { type: "order", order_id: orderId }, lines: [line] })
  const agreement = {
    customer_id: customer.id,
    currency: "JPY",
    lines: [{ offering_name: "Plan", quantity: 1, unit_minor: 1000, discount_minor: 0 }],
  }
  const { store, saved } = fake()
  const { prepare, calls } = preparation({
    order: async (id) => {
      calls.push(["order", id])
      return { agreement, guard: orderGuard }
    },
  })
  expect(await saveInvoice(store, command, crypto.randomUUID(), prepare)).toMatchObject({
    revision: 1,
  })
  expect(calls).toEqual([["draft"], ["order", orderId]])
  expect(saved[0]?.references).toEqual([taxGuard, orderGuard, reference])
  const { prepare: missing } = preparation()
  expect(await saveInvoice(fake().store, command, crypto.randomUUID(), missing)).toBe(
    "invoice_order_mismatch",
  )
  const returning = draftOf({
    kind: "return",
    original: { invoice_id: crypto.randomUUID() },
    due_on: null,
    lines: [lineOf(1000, "standard", { tax: { ...lineOf(1).tax, date_basis: "original_sale" } })],
  })
  const absent = fake()
  expect(
    await saveInvoice(absent.store, returning, crypto.randomUUID(), preparation().prepare),
  ).toBe("invoice_original_invalid")
  expect(absent.reads).toEqual(["original"])
})

test("入金は消し込む先の残りを読んで照合し、記録の版にだけ取引先の確認と仕訳の下書きを並べる", async () => {
  const invoiceId = crypto.randomUUID()
  const saved: unknown[][] = []
  const lookups: unknown[][] = []
  const store: InvoicePaymentStore = {
    payments: {
      load: async () => ({ replay: null, latest: null, recordedAt: null }),
      save: async (payment, _key, references, effects) => {
        saved.push([references, effects])
        return { id: payment.snapshot.id, revision: 1 }
      },
    },
    receivables: {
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
    },
  }
  const command: InvoicePaymentCommand = {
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
  const prepare = {
    references: async () => [reference],
    effects: async () => [effect],
  }
  expect(await saveInvoicePayment(store, command, crypto.randomUUID(), prepare)).toEqual({
    id: command.id,
    revision: 1,
  })
  expect(lookups).toEqual([[[invoiceId], command.id]])
  expect(saved).toEqual([[[reference], [effect]]])
  const over = { ...command, allocations: [{ invoice_id: invoiceId, amount_minor: 1001 }] }
  expect(await saveInvoicePayment(store, over, crypto.randomUUID(), prepare)).toBe(
    "invoice_overallocated",
  )
  expect(saved).toHaveLength(1)
})
