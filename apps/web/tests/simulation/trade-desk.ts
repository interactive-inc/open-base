import type { Json, Member, SimulatedCompany } from "@tests/simulation/simulated-company"
import type { Desk } from "@tests/simulation/company-desk"

export type Party = { id: string; name: string; organizationId: string }

export type Offering = { id: string; name: string; planId: string; unit: number }

export type Order = {
  id: string
  party: Party
  lines: readonly Json[]
  total: number
  opportunityId: string
  quotationId: string
  application: number
}

export type Invoice = { record: Json; gross: number }

const quotations = "commerce/quotations"
const invoices = "accounting/invoices"
const purchases = "commerce/purchases"
const requests = "accounting/payment-requests"
const expenses = "accounting/expenses"

/** 売る、請求する、買う、立て替える仕事。記録の版は、手元の本文に次の版の番号を持って続ける。 */
export function openTrade(company: SimulatedCompany, desk: Desk) {
  const { ask, today } = company
  const { uuid, approval } = desk

  /** 一つの版を書き、次に書く本文を返す。 */
  const save = async (member: Member, path: string, record: Json): Promise<Json> => {
    await ask(member, path, record)

    return { ...record, expected_revision: record.expected_revision + 1 }
  }

  const reference = (party: Party) => ({ id: party.id, revision: 1, name: party.name })

  const party = async (
    member: Member,
    name: string,
    roles: readonly string[] = ["customer"],
  ): Promise<Party> => {
    const organizationId = uuid()
    await ask(member, "external/organizations", {
      id: organizationId,
      expected_revision: 0,
      name,
      aliases: [],
      corporate_number: null,
      status: "active",
    })
    const id = uuid()
    await ask(member, "external/counterparties", {
      id,
      expected_revision: 0,
      name,
      subject: { type: "organization", id: organizationId },
      relationships: roles.map((role) => ({ role, starts_on: today(), ends_on: null })),
      status: "active",
    })

    return { id, name, organizationId }
  }

  const offering = async (
    member: Member,
    name: string,
    unit: number,
    type = "service",
  ): Promise<Offering> => {
    const id = uuid()
    const planId = uuid()
    await ask(member, "catalog/offerings", {
      id,
      expected_revision: 0,
      name,
      type,
      plans: [
        {
          id: planId,
          name: "標準",
          prices: [{ currency: "JPY", amount_minor: unit, starts_on: today(), ends_on: null }],
        },
      ],
      status: "active",
    })

    return { id, name, planId, unit }
  }

  const stage = async (member: Member, name: string, outcome: string, probability: number) => {
    const id = uuid()
    const position = { open: 1, won: 2, lost: 3 }[outcome]
    await ask(member, "commerce/opportunities/stages", {
      id,
      expected_revision: 0,
      name,
      outcome,
      probability,
      position,
      status: "active",
    })

    return id
  }

  const opportunity = async (member: Member, party: Party, name: string, stageId: string) => {
    const record = {
      id: uuid(),
      expected_revision: 0,
      name,
      customer_id: party.id,
      stage_id: stageId,
      close_on: null,
      amount_yen: null,
      owner_employee_id: member.employeeId,
      organization_unit_id: null,
      stakeholders: [],
    }

    return save(member, "commerce/opportunities", record)
  }

  /** 見積を作って提出し、承認を受け、相手の合意を受注として確定する。 */
  const sell = async (
    member: Member,
    approver: Member,
    sale: Readonly<{
      party: Party
      opportunity: Json
      wonStageId: string
      items: readonly { offering: Offering; quantity: number; unit?: number }[]
    }>,
  ): Promise<Order> => {
    const lines = sale.items.map(({ offering, quantity, unit }) => ({
      offering_id: offering.id,
      offering_revision: 1,
      offering_name: offering.name,
      plan_id: offering.planId,
      quantity,
      list_unit_minor: offering.unit,
      unit_minor: unit ?? offering.unit,
      discount_minor: 0,
    }))
    const total = lines.reduce((sum, line) => sum + line.quantity * line.unit_minor, 0)
    const draft = await save(member, quotations, {
      id: uuid(),
      expected_revision: 0,
      name: sale.opportunity.name,
      opportunity_id: sale.opportunity.id,
      customer_id: sale.party.id,
      customer_revision: 1,
      customer_name: sale.party.name,
      currency: "JPY",
      valid_through: "2099-12-31",
      lines,
      total_minor: total,
      ...(lines.some((line) => line.unit_minor !== line.list_unit_minor)
        ? { discount_reason: "継続の取引" }
        : {}),
      terms: "納品の翌月末払い",
      status: "draft",
      reason: "見積を作る",
    })
    await save(member, quotations, { ...draft, status: "submitted", reason: "提出する" })
    const application = await approval(
      member,
      approver,
      "quotation_review",
      `${quotations}?id=${draft.id}`,
    )
    const id = uuid()
    await ask(member, "commerce/orders", {
      id,
      expected_revision: 0,
      quotation_id: draft.id,
      quotation_revision: 2,
      application_number: application,
      confirmation_reference: "発注書を受け取った",
      status: "confirmed",
      reason: "合意した",
    })
    await ask(member, "commerce/opportunities", {
      ...sale.opportunity,
      stage_id: sale.wonStageId,
      close_on: today(),
      amount_yen: total,
    })

    return {
      id,
      party: sale.party,
      lines,
      total,
      opportunityId: sale.opportunity.id,
      quotationId: draft.id,
      application,
    }
  }

  /** 請求書を下書きし、承認を受けて交付する。受注の明細の一部だけを請求するときは、行に範囲を書く。 */
  const issue = async (
    member: Member,
    approver: Member,
    bill: Readonly<{
      party: Party
      basis: Json | null
      lines: readonly Json[]
      due: string | null
      kind?: string
      original?: string
      taxedOn?: string
      plan?: Json
    }>,
  ): Promise<Invoice> => {
    const draft = await save(member, invoices, {
      id: uuid(),
      expected_revision: 0,
      kind: bill.kind ?? "invoice",
      original: bill.original === undefined ? null : { invoice_id: bill.original },
      basis: bill.basis,
      ...(bill.plan === undefined ? {} : { billing_plan: bill.plan }),
      counterparty: reference(bill.party),
      issued_on: today(),
      due_on: bill.due,
      price_basis: "exclusive",
      lines: bill.lines.map((line) => ({
        order_line: null,
        ...line,
        discount_minor: 0,
        amount_minor: line.quantity * line.unit_minor,
        tax: {
          category: "standard",
          taxed_on: bill.taxedOn ?? today(),
          date_basis: bill.kind === "return" ? "original_sale" : "delivery",
          transitional: null,
        },
      })),
      note: null,
      status: "draft",
      change: { type: "drafted" },
      reason: "請求する",
    })
    const application = await approval(
      member,
      approver,
      "invoice_review",
      `${invoices}?id=${draft.id}`,
    )
    const record = await save(member, invoices, {
      ...draft,
      status: "issued",
      change: { type: "issued", application_number: application },
      reason: "承認された",
    })
    const net = bill.lines.reduce((sum, line) => sum + line.quantity * line.unit_minor, 0)

    return { record, gross: net + Math.floor(net / 10) }
  }

  const voidInvoice = async (member: Member, approver: Member, invoice: Invoice) => {
    const application = await approval(
      member,
      approver,
      "invoice_review",
      `${invoices}?id=${invoice.record.id}`,
    )
    invoice.record = await save(member, invoices, {
      ...invoice.record,
      status: "voided",
      change: { type: "voided", application_number: application },
      reason: "内容を誤った",
    })
  }

  const receive = (
    member: Member,
    party: Party,
    amount: number,
    allocations: readonly { invoice: Invoice; amount: number }[],
  ) =>
    save(member, invoices + "/payments", {
      id: uuid(),
      expected_revision: 0,
      counterparty: reference(party),
      received_on: today(),
      amount_minor: amount,
      method: "bank_transfer",
      reference: null,
      allocations: allocations.map((item) => ({
        invoice_id: item.invoice.record.id,
        amount_minor: item.amount,
      })),
      status: "active",
      change: { type: "recorded" },
      reason: "入金を確かめた",
    })

  /** 購買を依頼し、承認を受けて発注する。 */
  const order = async (
    member: Member,
    approver: Member,
    request: Readonly<{
      party: Party
      name: string
      kind: string
      due: string
      payOn: string
      lines: readonly Json[]
    }>,
  ): Promise<Json> => {
    const lines = request.lines.map((line) => ({
      unit: null,
      tax_category: "standard",
      ...line,
      amount_minor: line.quantity * line.unit_minor,
    }))
    const draft = await save(member, purchases, {
      id: uuid(),
      expected_revision: 0,
      name: request.name,
      purpose: request.name,
      counterparty_id: request.party.id,
      counterparty_revision: 1,
      counterparty_name: request.party.name,
      contract: null,
      kind: request.kind,
      currency: "JPY",
      lines,
      total_minor: lines.reduce((sum, line) => sum + line.amount_minor, 0),
      scale: {
        self_capital_yen: 5_000_000,
        self_employees: 4,
        supplier_capital_yen: 1_000_000,
        supplier_employees: 2,
        supplier_declared_on: today(),
        supplier_declaration: "相手が書面で知らせた",
      },
      notice: null,
      receipts: [],
      inspections: [],
      nonconformities: [],
      negotiations: [],
      payment: null,
      status: "requested",
      change: { type: "requested" },
      reason: "仕事に要る",
    })
    const application = await approval(
      member,
      approver,
      "purchase_review",
      `${purchases}?id=${draft.id}`,
    )

    return save(member, purchases, {
      ...draft,
      notice: {
        ordered_on: today(),
        buyer_name: "Example",
        delivery_due_on: request.due,
        delivery_place: "本社",
        inspects: true,
        inspection_due_on: request.due,
        payment_due_on: request.payOn,
        payment_method: "bank_transfer",
        payment_note: null,
        pending: [],
        delivery: "electronic",
        notified_on: today(),
      },
      status: "ordered",
      change: { type: "ordered", application_number: application },
      reason: "承認された",
    })
  }

  const receiveGoods = (member: Member, purchase: Json, quantities?: readonly number[]) =>
    save(member, purchases, {
      ...purchase,
      status: "received",
      receipts: [
        ...purchase.receipts,
        { received_on: today(), note: null, ...(quantities ? { quantities } : {}) },
      ],
      change: { type: "received" },
      reason: "届いた",
    })

  /** 納品を受け取り、検収する。数量を渡すと一部だけを受け取り、残りを待つ。 */
  const accept = async (member: Member, purchase: Json, quantities?: readonly number[]) => {
    const received = await receiveGoods(member, purchase, quantities)
    const inspections: Json[] = [
      ...received.inspections,
      { inspected_on: today(), result: "accepted", note: null },
    ]
    const complete = (received.lines as Json[]).every((line, index) => {
      const taken = (received.receipts as Json[])
        .filter((_, position) => inspections[position]!.result === "accepted")
        .reduce((sum, receipt) => sum + (receipt.quantities?.[index] ?? line.quantity), 0)

      return taken >= line.quantity
    })

    return save(member, purchases, {
      ...received,
      status: complete ? "accepted" : "received",
      inspections,
      change: { type: "inspected" },
      reason: "確かめた",
    })
  }

  /** 届いた物が注文と違い、検収で断る。相手の直しを待つ。 */
  const reject = async (member: Member, purchase: Json, note: string) => {
    const received = await receiveGoods(member, purchase)

    return save(member, purchases, {
      ...received,
      status: "redo",
      inspections: [...received.inspections, { inspected_on: today(), result: "rejected", note }],
      change: { type: "inspected" },
      reason: note,
    })
  }

  /** 届いた請求書の支払を依頼し、承認を受ける。 */
  const requestPayment = async (
    member: Member,
    approver: Member,
    bill: Readonly<{ party: Party; purchases: readonly Json[]; amount: number; due: string }>,
  ) => {
    const file = await desk.upload(member, "請求書.pdf", uuid())
    const draft = await save(member, requests, {
      id: uuid(),
      expected_revision: 0,
      name: bill.party.name + "への支払",
      payee: { name: bill.party.name, counterparty: { id: bill.party.id, revision: 1 } },
      currency: "JPY",
      amount_minor: bill.amount,
      issued_on: today(),
      due_on: bill.due,
      method: "bank_transfer",
      bank_account: null,
      purchase_ids: bill.purchases.map((purchase) => purchase.id),
      evidence: [{ ...file, form: "electronic", received_on: today() }],
      note: null,
      status: "draft",
      application_number: null,
      reason: "請求書が届いた",
    })
    const application = await approval(
      member,
      approver,
      "payment_request_review",
      `${requests}?id=${draft.id}`,
    )

    return save(member, requests, {
      ...draft,
      status: "approved",
      application_number: application,
      reason: "承認された",
    })
  }

  /** 購買に、実際に払った額を書く。 */
  const pay = (member: Member, purchase: Json, amount: number) => {
    const part = { paid_on: today(), amount_minor: amount, method: "bank_transfer", note: null }
    const before: Json[] = purchase.payment?.parts ?? []

    return save(member, purchases, {
      ...purchase,
      payment: {
        ...part,
        amount_minor: amount + before.reduce((sum, item) => sum + item.amount_minor, 0),
        parts: [...before, part],
      },
      change: { type: "paid" },
      reason: "振り込んだ",
    })
  }

  /** 立て替えた経費を、領収書と一緒に申請し、承認を受ける。 */
  const spend = async (
    member: Member,
    approver: Member,
    cost: Readonly<{ name: string; purpose: string; amount: number; projectId?: string }>,
  ) => {
    const file = await desk.upload(member, "領収書.pdf", uuid())
    const draft = await save(member, expenses, {
      id: uuid(),
      expected_revision: 0,
      spent_on: today(),
      payee: { name: cost.name, registration_number: "T1234567890123", counterparty: null },
      purpose: cost.purpose,
      account_code: null,
      lines: [
        {
          category: "standard",
          amount_minor: cost.amount,
          stated_tax_minor: null,
          transitional: null,
          ...(cost.projectId === undefined ? {} : { project_id: cost.projectId }),
        },
      ],
      evidence: [{ ...file, form: "scan", received_on: today() }],
      corrects: null,
      note: null,
      status: "draft",
      change: { type: "drafted" },
      reason: "立て替えた",
    })
    const application = await approval(
      member,
      approver,
      "expense_review",
      `${expenses}?id=${draft.id}`,
    )

    return save(member, expenses, {
      ...draft,
      status: "approved",
      change: { type: "approved", application_number: application },
      reason: "承認された",
    })
  }

  const reimburse = (member: Member, expense: Json) =>
    save(member, expenses, {
      ...expense,
      status: "reimbursed",
      change: {
        type: "reimbursed",
        reimbursed_on: today(),
        method: "bank_transfer",
        reference: null,
      },
      reason: "本人へ払った",
    })

  /** 契約の版を足す。締結前の案のほかは、保存する前に内容を確かめてもらう。 */
  const agree = async (member: Member, approver: Member, contract: Json): Promise<Json> => {
    if (contract.status === "draft") {
      return save(member, "commerce/contracts", contract)
    }
    const prepared = await ask(member, "commerce/contracts", {
      ...contract,
      prepare_approval: true,
    })
    const application = await desk.submit(member, "contract_review", prepared.approval_payload)
    await desk.decide(approver, application)

    return {
      ...(await save(member, "commerce/contracts", {
        ...contract,
        application_number: application.id,
      })),
      application_number: undefined,
    }
  }

  /** 受注の明細を引き受ける案件を始める。 */
  const project = (member: Member, sold: Order, line = 1) =>
    save(member, "work/projects", {
      id: uuid(),
      kind: "project",
      expected_revision: 0,
      name: sold.party.name + "の案件",
      customer_id: sold.party.id,
      allocation: {
        order_id: sold.id,
        line_number: line,
        quantity: sold.lines[line - 1]!.quantity,
      },
      offering_id: sold.lines[line - 1]!.offering_id,
      owner_employee_id: member.employeeId,
      description: "",
      status: "active",
      starts_on: today(),
      due_on: null,
      planned_minutes: null,
      remaining_minutes: null,
      work_items: [],
    })

  const effort = (member: Member, projectId: string, minutes: number) =>
    ask(member, "work/projects", {
      id: uuid(),
      kind: "effort",
      expected_revision: 0,
      project_id: projectId,
      work_item_id: null,
      worked_on: today(),
      minutes,
      status: "recorded",
    })

  return {
    save,
    party,
    offering,
    stage,
    opportunity,
    sell,
    issue,
    voidInvoice,
    receive,
    order,
    accept,
    reject,
    requestPayment,
    pay,
    spend,
    reimburse,
    agree,
    project,
    effort,
  }
}

export type Trade = ReturnType<typeof openTrade>
