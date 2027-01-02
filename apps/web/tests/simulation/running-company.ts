import { expect } from "vitest"
import { journalAccounts, openBooks } from "@tests/simulation/books-desk"
import { openDesk } from "@tests/simulation/company-desk"
import { ExpectedBooks } from "@tests/simulation/expected-books"
import { openSimulatedCompany } from "@tests/simulation/simulated-company"
import type { Json, Member } from "@tests/simulation/simulated-company"
import { openTrade } from "@tests/simulation/trade-desk"
import type { Invoice, Party } from "@tests/simulation/trade-desk"

const both = (...features: readonly string[]) =>
  features.flatMap((feature) => [feature + ":read", feature + ":write"])

/** 経理の人が持つ権限。 */
const OFFICE = [
  ...both("counterparty", "organization", "purchase", "invoice", "billing", "revenue", "journal"),
  ...both("tax", "expense", "payment_request", "bank_account", "cash", "payroll", "fixed_asset"),
  ...both("credit_limit", "budget", "profitability"),
  ...["employee:read", "offering:read", "opportunity:read", "order:read", "quotation:read"],
  ...["contract:read", "project:read", "inventory:read", "iam:read", "application:read:all"],
  ...["invoice:payment", "journal:chart", "journal:close", "expense:settle"],
  ...["payment_request:request", "credit_limit:request", "fixed_asset:depreciate"],
  ...["fixed_asset:dispose", "leave:read", "shift:read", "shift:read:all", "audit:read"],
]

/** 売って納める人が持つ権限。 */
const FIELD = [
  ...both("counterparty", "organization", "offering", "opportunity", "order", "quotation"),
  ...both("contract", "project", "purchase", "expense", "shift", "leave", "inventory", "lead"),
  ...both("person", "affiliation", "contact"),
  ...["employee:read", "opportunity:stage", "project:record", "tax:read", "payroll:read_own"],
  ...["inventory:movement", "inventory:stocktake"],
]

const PROCEDURES = [
  "quotation_review",
  "contract_review",
  "purchase_review",
  "credit_limit_review",
  "journal_review",
  "invoice_review",
  "expense_review",
  "payment_request_review",
  "budget_review",
  "fixed_asset_review",
] as const

const addMonths = (month: string, count: number) => {
  const [year, number] = month.split("-").map(Number)

  return new Date(Date.UTC(year!, number! - 1 + count, 1)).toISOString().slice(0, 7)
}

/** その月の末日。 */
export const endOf = (month: string) => {
  const [year, number] = month.split("-").map(Number)

  return new Date(Date.UTC(year!, number!, 0)).toISOString().slice(0, 10)
}

export const after = addMonths

type Options = Readonly<{
  name: string
  /** 事業年度の最初の月。 */
  month: string
  capital: number
  settings?: Record<string, string>
}>

/**
 * 経理が回り始めた架空の会社。お金が動く仕事は、製品への記録と、筋書きから数えるあるべき帳簿への記録を一組にする。
 * 月末には二つを全ての科目で比べてから締める。
 */
export async function startCompany(options: Options) {
  const stages = new Set<string>()
  const reached = (...keys: readonly string[]) => keys.forEach((key) => stages.add(key))
  const company = await openSimulatedCompany({
    name: options.name,
    founder: "代表",
    starts: options.month + "-01",
    fiscalYearStartMonth: Number(options.month.slice(5)),
    features: ["all", "cash", "payroll"],
    settings: { ...journalAccounts, EXPENSE_TAX_PERIOD_START: options.month.slice(5) + "-01" },
  })
  Object.assign(company.settings, options.settings)
  const desk = openDesk(company)
  const trade = openTrade(company, desk)
  const books = openBooks(company, desk)
  const expected = new ExpectedBooks()
  const boss = company.founder
  reached("company.found")

  const officeRole = await desk.role("custom:office", "経理", OFFICE)
  const fieldRole = await desk.role("custom:field", "営業と納品", FIELD)
  const office = await desk.hire("E002", "経理", { type: "FULL_TIME" })
  await desk.assign(office, officeRole)
  reached("person.hire")
  await company.goTo(options.month + "-01", "10:00")
  for (const key of PROCEDURES) {
    await desk.procedure(key, [boss])
  }
  reached("company.policies")
  await books.chart(office)
  await books.taxProfile(office)
  const bank = await books.cashAccount(office)
  reached("account.open")
  const month = { current: options.month }
  const closed = new Map<string, Json>()

  /** 預金を動かす。入出金の台帳と、あるべき帳簿の相手科目へ書く。 */
  const moveCash = async (
    amount: number,
    against: Readonly<Record<string, number>>,
    description: string,
    paymentRequestId: string | null = null,
  ) => {
    await books.cashMovement(office, bank, amount, description, paymentRequestId)
    expected.add(company.today(), { "100": amount, ...against })
    reached("account.move")
  }

  /** 元の記録から仕訳が起きない動き。仕訳の下書きを手で作る。 */
  const byHand = async (description: string, amounts: Readonly<Record<string, number>>) => {
    await books.draft(
      office,
      description,
      Object.entries(amounts).map(
        ([code, amount]) => [amount > 0 ? "debit" : "credit", code, Math.abs(amount)] as const,
      ),
    )
  }

  await byHand("出資", { "100": options.capital, "300": -options.capital })
  await moveCash(options.capital, { "300": -options.capital }, "出資の払い込み")
  await books.cashBalance(office, bank, options.capital)
  reached("account.confirm")

  const bill = async (
    input: Omit<Parameters<typeof trade.issue>[2], "due"> & { due?: string },
  ): Promise<Invoice> => {
    const invoice = await trade.issue(office, boss, {
      due: endOf(after(month.current, 1)),
      ...input,
    })
    const net = input.lines.reduce((sum, line) => sum + line.quantity * line.unit_minor, 0)
    expected.add(company.today(), {
      "130": net + Math.floor(net / 10),
      "400": -net,
      "240": -Math.floor(net / 10),
    })
    reached("receivable.issue")

    return invoice
  }

  /** 値引きや返品の分を返す請求書。元の請求書の売掛金を減らす。 */
  const credit = async (input: {
    party: Party
    invoice: Invoice
    lines: readonly Json[]
    taxedOn: string
  }) => {
    const issued = await trade.issue(office, boss, {
      party: input.party,
      basis: null,
      due: null,
      kind: "return",
      original: input.invoice.record.id,
      taxedOn: input.taxedOn,
      lines: input.lines,
    })
    const net = input.lines.reduce((sum, line) => sum + line.quantity * line.unit_minor, 0)
    expected.add(company.today(), {
      "130": -(net + Math.floor(net / 10)),
      "400": net,
      "240": Math.floor(net / 10),
    })
    reached("receivable.return")

    return issued
  }

  const collect = async (
    party: Party,
    amount: number,
    allocations: readonly { invoice: Invoice; amount: number }[],
  ) => {
    const payment = await trade.receive(office, party, amount, allocations)
    await moveCash(amount, { "130": -amount }, party.name + "からの入金")

    return payment
  }

  /**
   * 税込の仕入のうち、仮払消費税へ分ける額。分けない会社では0。登録の無い仕入先からの仕入は、2030年9月まで税額の
   * 5割、その後の一年は3割だけを控除できる。
   */
  const inputTax = (amount: number, registered: boolean) => {
    if (!company.settings.PURCHASE_JOURNAL_ACCOUNTS?.includes("tax=")) {
      return 0
    }
    const tax = Math.floor((amount * 10) / 110)
    const tenths = company.today() < "2030-10-01" ? 5 : 3

    return registered ? tax : Math.floor((tax * tenths) / 10)
  }

  const registeredSuppliers = new Set<string>()

  /** 仕入先が適格請求書発行事業者になった。この日から、税額の全てを控除できる。 */
  const registerSupplier = async (party: Party) => {
    await company.ask(office, "accounting/taxes/profiles", {
      id: desk.uuid(),
      expected_revision: 0,
      name: party.name,
      subject: {
        type: "counterparty",
        counterparty_id: party.id,
        counterparty_revision: 1,
        counterparty_name: party.name,
      },
      taxable: "taxable",
      registrations: [
        { number: "T1234567890123", effective_on: company.today(), expires_on: null },
      ],
      confirmation: { checked_on: company.today(), source: "public_registry", note: null },
      invoice_rounding: null,
      status: "active",
      change: { type: "registered" },
      reason: "公表サイトで登録を確かめた",
    })
    registeredSuppliers.add(party.id)
  }

  /** 検収した分を負債にする。在庫の品目を指す行だけを商品へ、ほかを経費へ置く。 */
  const accept = async (member: Member, purchase: Json, quantities?: readonly number[]) => {
    const receivedLines: Json[] = purchase.lines
    const accepted = await trade.accept(member, purchase, quantities)
    let stock = 0
    let cost = 0
    receivedLines.forEach((line, index) => {
      const amount = (quantities?.[index] ?? line.quantity) * line.unit_minor
      if (line.item_id === undefined) {
        cost += amount
      } else {
        stock += amount
      }
    })
    // 税を分ける会社は、在庫の品目を仕入れない。
    const separated = inputTax(cost, registeredSuppliers.has(purchase.counterparty_id))
    expected.add(company.today(), {
      "150": stock,
      "180": separated,
      "600": cost - separated,
      "200": -(stock + cost),
    })
    reached("purchase.accept")

    return accepted
  }

  const settle = async (purchase: Json, amount: number, request: Json | null) => {
    const paid = await trade.pay(office, purchase, amount)
    await moveCash(-amount, { "200": amount }, purchase.name + "の支払", request?.id ?? null)
    reached("purchase.pay")

    return paid
  }

  const spend = async (
    member: Member,
    approver: Member,
    cost: Parameters<typeof trade.spend>[2],
  ) => {
    const expense = await trade.spend(member, approver, cost)
    const separated = inputTax(cost.amount, true)
    expected.add(company.today(), {
      "180": separated,
      "600": cost.amount - separated,
      "210": -cost.amount,
    })
    reached("expense.draft", "expense.approve")

    return { expense, amount: cost.amount }
  }

  const reimburse = async (item: { expense: Json; amount: number }) => {
    await trade.reimburse(office, item.expense)
    await moveCash(-item.amount, { "210": item.amount }, "立替の払い戻し")
    reached("expense.reimburse")
  }

  /** 外で計算した給与の結果を受け取って払う。仕訳は手で起こす。 */
  const payroll = async (
    members: readonly { member: Member; gross: number; withheld: number }[],
    kind: "salary" | "bonus" = "salary",
  ) => {
    for (const { member, gross, withheld } of members) {
      await company.ask(office, "accounting/payroll/results", {
        id: desk.uuid(),
        expected_revision: 0,
        employee_id: member.employeeId,
        kind,
        period: { starts_on: month.current + "-01", ends_on: endOf(month.current) },
        paid_on: company.today(),
        source: { name: "給与の製品", reference: null },
        attendance:
          kind === "salary"
            ? {
                work_days_hundredths: 2000,
                work_minutes: 9600,
                overtime_minutes: 0,
                holiday_minutes: 0,
                night_minutes: 0,
              }
            : null,
        earnings: [{ name: "基本の支給", amount_yen: gross }],
        deductions: [{ name: "社会保険料と税", amount_yen: withheld }],
        employer_costs: [],
        gross_yen: gross,
        deductions_yen: withheld,
        net_yen: gross - withheld,
        status: "recorded",
        reason: "計算の結果を写した",
      })
    }
    const gross = members.reduce((sum, item) => sum + item.gross, 0)
    const withheld = members.reduce((sum, item) => sum + item.withheld, 0)
    await byHand(kind === "salary" ? "給与" : "賞与", {
      "610": gross,
      "100": -(gross - withheld),
      "250": -withheld,
    })
    await moveCash(-(gross - withheld), { "610": gross, "250": -withheld }, "給与の振込")
    reached("person.pay")
  }

  /** 前の月に預かった保険料と税を納める。 */
  const remit = async () => {
    const held = expected.balance("250", company.today())
    if (held > 0) {
      await byHand("預り金の納付", { "250": held, "100": -held })
      await moveCash(-held, { "250": held }, "預り金の納付")
    }
  }

  /** 全ての科目で、製品の試算表と、筋書きから数えた残高を比べる。 */
  const compareBooks = async (through: string, from = options.month + "-01") => {
    const actual = await books.trial(office, from, through)
    const closing = Object.fromEntries(
      (actual.accounts as Json[])
        .filter((account) => account.closing_minor !== 0)
        .map((account) => [account.code, account.closing_minor]),
    )
    const wanted = Object.fromEntries(
      expected
        .codes()
        .map((code) => [code, expected.balance(code, through)] as const)
        .filter(([, amount]) => amount !== 0),
    )
    expect(closing, `${options.name} ${through} の残高`).toEqual(wanted)
    expect(actual.balanced).toBe(true)
  }

  /** 売掛の一覧と入出金の台帳も、帳簿と同じ残高を指すことを確かめる。 */
  const compareLedgers = async () => {
    const today = company.today()
    const receivables = await company.ask(
      office,
      `accounting/invoices/receivables?as_of=${today}&limit=100`,
    )
    const open = (receivables.data as Json[]).reduce((sum, item) => sum + item.outstanding_minor, 0)
    expect(open - unallocated.amount, `${today} の売掛金`).toBe(expected.balance("130", today))
    await books.cashBalance(office, bank, expected.balance("100", today))
    const checked = await company.ask(
      office,
      `accounting/cash/reconciliations?account_id=${bank}&from=${month.current}-01&to=${today}`,
    )
    for (const row of checked.data as Json[]) {
      expect(row, `${today} の入出金の照合`).toMatchObject({ difference_minor: 0 })
    }
    reached("account.reconcile")
  }

  /** 請求書に消し込んでいない、預かったままの入金。 */
  const unallocated = { amount: 0 }

  /** 翌月の初めに、先月の下書きを計上して残高を照合し、先月を締める。 */
  const closeMonth = async (beforeClose: () => Promise<void> = async () => {}) => {
    const target = month.current
    await company.goTo(endOf(target), "18:00")
    await compareLedgers()
    month.current = after(target, 1)
    await company.goTo(month.current + "-01")
    await books.postAll(office, boss)
    await compareBooks(endOf(target))
    await beforeClose()
    closed.set(target, await books.closeMonth(office, boss, target))
    reached("books.post", "company.close-month")
  }

  /** 締めた月に漏れていた費用を足す。承認を受けて開け、計上し、もう一度締める。 */
  const addToClosedMonth = async (
    target: string,
    on: string,
    description: string,
    amounts: Readonly<Record<string, number>>,
  ) => {
    const before = closed.get(target)
    if (before === undefined) {
      throw new Error("締めていない月です " + target)
    }
    const id = await books.draft(
      office,
      description,
      Object.entries(amounts).map(
        ([code, amount]) => [amount > 0 ? "debit" : "credit", code, Math.abs(amount)] as const,
      ),
      { entry_date: on },
    )
    const waiting = (await books.drafts(office)).find((entry) => entry.id === id)!
    const refused = await books.post(office, boss, waiting).catch((error: Error) => error)
    expect(String(refused), "締めた月への計上").toContain("journal_period_closed")
    const opened = await books.reopenMonth(office, boss, target, before)
    reached("company.reopen-month")
    await books.post(office, boss, waiting)
    expected.add(on, amounts)
    await compareBooks(endOf(target))
    closed.set(target, await books.closeMonth(office, boss, target, opened))
  }

  /** 年度の最後の月を締める前に、損益を繰越利益へ振り替え、全ての月の後に年度を締める。 */
  const closeYear = async (through: string, beforeTransfer: () => Promise<void>) => {
    const from = options.month + "-01"
    const profit = { amount: 0 }
    await closeMonth(async () => {
      await beforeTransfer()
      const income = expected.codes().filter((code) => /^[4567]/.test(code))
      const clearing = Object.fromEntries(
        income.map((code) => {
          const credit = code === "400" || code === "710"
          const amount = expected.balance(code, through)
          profit.amount += credit ? amount : -amount

          return [code, credit ? amount : -amount]
        }),
      )
      const result = await books.trial(office, from, through, "&transfer_to=310")
      expect(result.statements.profit_and_loss.profit_minor, "当期の利益").toBe(profit.amount)
      await company.ask(office, "accounting/journals/entries", {
        ...result.statements.transfer,
        id: desk.uuid(),
      })
      await books.postAll(office, boss)
      expected.add(through, { ...clearing, "310": -profit.amount })
      await compareBooks(through)
    })
    await books.closeYear(office, boss, from, through)
    reached("company.close-year")

    return { profit: profit.amount, statement: await books.trial(office, from, through) }
  }

  return {
    ...company,
    addToClosedMonth,
    closeYear,
    desk,
    trade,
    books,
    expected,
    boss,
    office,
    officeRole,
    fieldRole,
    bank,
    month,
    closed,
    stages,
    reached,
    unallocated,
    moveCash,
    byHand,
    bill,
    credit,
    collect,
    accept,
    registerSupplier,
    settle,
    spend,
    reimburse,
    payroll,
    remit,
    compareBooks,
    closeMonth,
    /** 今の月の、その日まで時計を進める。 */
    day: (day: number, time?: string) =>
      company.goTo(`${month.current}-${String(day).padStart(2, "0")}`, time),
  }
}

export type RunningCompany = Awaited<ReturnType<typeof startCompany>>
