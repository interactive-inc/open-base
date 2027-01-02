import { expect } from "vitest"
import { after, endOf, startCompany } from "@tests/simulation/running-company"
import type { Json } from "@tests/simulation/simulated-company"
import type { Invoice, Party } from "@tests/simulation/trade-desk"

type Terms = { from: string; revision: number; fee: number }

/** `terms` は、いつから、契約のどの版の、いくらで請求するか。更新と値上げは、効く月より前に合意して足す。 */
type Deal = { party: Party; contract: Json; terms: Terms[]; open: Invoice[] }

/**
 * 保守を月額で請け負う小さな会社の一年。契約ごとに毎月請求し、値上げ、更新、解約、一年分の前払い、支払いの遅れを
 * 途中に挟む。
 */
export async function runSubscriptionOffice(start: string, months = 12) {
  const c = await startCompany({ name: "Example 保守", month: start, capital: 2_000_000 })
  const { boss, desk, office, reached, trade, today } = c
  const engineer = await desk.hire("E003", "保守")
  await desk.assign(engineer, c.fieldRole)

  /** 契約の案を作り、条件を承認してもらって締結する。 */
  const conclude = async (
    name: string,
    fee: number,
    interval: string,
    endsOn: string,
  ): Promise<Deal> => {
    const party = await trade.party(engineer, name)
    reached("party.register")
    const draft = await trade.agree(engineer, boss, {
      id: desk.uuid(),
      expected_revision: 0,
      name: "保守の契約",
      reference: null,
      counterparty_id: party.id,
      counterparty_revision: 1,
      counterparty_name: party.name,
      counterparty_role: "customer",
      owner_employee_id: engineer.employeeId,
      kind: "quasi_mandate",
      consumer: false,
      formation: "electronic",
      concluded_on: null,
      starts_on: today(),
      ends_on: endsOn,
      renewal: { type: "automatic", term_months: 12, notice_days: 30 },
      termination_notice_days: 30,
      pricing: { method: "recurring", currency: "JPY", amount_minor: fee, interval },
      pricing_note: "税抜",
      obligations: [],
      terms: "毎月の保守を行う",
      documents: [],
      status: "draft",
      termination: null,
      change: { type: "drafted" },
      reason: "条件を相談する",
    })
    reached("contract.draft")
    const contract = await trade.agree(engineer, boss, {
      ...draft,
      status: "active",
      concluded_on: today(),
      change: { type: "concluded" },
      reason: "合意した",
    })
    reached("contract.conclude")

    return {
      party,
      contract,
      terms: [{ from: today().slice(0, 7), revision: contract.expected_revision, fee }],
      open: [],
    }
  }

  const yearEnd = endOf(after(start, 11))
  const deals = {
    steady: await conclude("Example 医院", 50_000, "monthly", endOf(after(start, 5))),
    raised: await conclude("Example 学園", 80_000, "monthly", yearEnd),
    leaving: await conclude("Example 不動産", 40_000, "monthly", yearEnd),
    slow: await conclude("Example 工務店", 60_000, "monthly", yearEnd),
  }
  const prepaid = await conclude("Example 協会", 360_000, "yearly", yearEnd)

  // 一年分を先に受け取る契約。請求の予定と、月ごとの売上の予定を立てる。
  const plan = {
    id: desk.uuid(),
    expected_revision: 0,
    name: "一年分の保守料",
    basis: { type: "contract", id: prepaid.contract.id },
    counterparty: { id: prepaid.party.id, revision: 1, name: prepaid.party.name },
    currency: "JPY",
    price_basis: "exclusive",
    total_minor: 360_000,
    lines: [
      {
        number: 1,
        billing_on: start + "-02",
        due_on: endOf(start),
        amount_minor: 360_000,
        status: "planned",
        billed_on: null,
        reference: null,
      },
    ],
    change: { type: "planned" },
    reason: "契約のとおり",
  }
  await c.ask(office, "accounting/billing-plans", plan)
  reached("receivable.plan")
  let schedule: Json = await trade.save(office, "accounting/revenue-schedules", {
    id: desk.uuid(),
    expected_revision: 0,
    name: "一年分の保守料",
    basis: plan.basis,
    counterparty: plan.counterparty,
    currency: "JPY",
    price_basis: "exclusive",
    total_minor: 360_000,
    lines: Array.from({ length: 12 }, (_, index) => ({
      month: after(start, index),
      amount_minor: 30_000,
      status: "planned",
      recorded_on: null,
    })),
    change: { type: "planned" },
    reason: "月ごとに役務を提供する",
  })
  reached("revenue.plan")
  await c.day(2)
  const yearly = await c.bill({
    party: prepaid.party,
    due: endOf(start),
    plan: { id: plan.id, revision: 1, line: 1 },
    basis: {
      type: "contract",
      contract_id: prepaid.contract.id,
      contract_revision: prepaid.contract.expected_revision,
      period: { starts_on: start + "-01", ends_on: yearEnd },
    },
    lines: [{ description: "一年分の保守料", quantity: 1, unit_minor: 360_000 }],
  })
  // 交付の下書きは全額を売上にするので、まだ提供していない分を前受金へ移す。
  await c.byHand("前受金への振り替え", { "400": 360_000, "220": -360_000 })
  c.expected.add(today(), { "400": 360_000, "220": -360_000 })

  /** 一つの契約の、今の月の分を請求する。 */
  const billMonth = async (deal: Deal) => {
    const terms = deal.terms.findLast((item) => item.from <= c.month.current)!
    const invoice = await c.bill({
      party: deal.party,
      basis: {
        type: "contract",
        contract_id: deal.contract.id,
        contract_revision: terms.revision,
        period: { starts_on: c.month.current + "-01", ends_on: endOf(c.month.current) },
      },
      lines: [{ description: "保守料", quantity: 1, unit_minor: terms.fee }],
    })
    deal.open.push(invoice)
  }

  const revise = (deal: Deal, change: Json) =>
    trade.agree(engineer, boss, { ...deal.contract, ...change }).then((contract) => {
      deal.contract = contract
    })

  const active: Deal[] = Object.values(deals)

  for (let index = 0; index < months; index += 1) {
    // 一社目の期間が終わる月に、翌月からの更新を決める。今月の分は前の版で請求する。
    await c.day(5)
    if (index === 5) {
      await revise(deals.steady, {
        starts_on: after(start, 6) + "-01",
        ends_on: endOf(after(start, 17)),
        change: { type: "renewed", decided_on: today() },
        reason: "次の一年も続ける",
      })
      deals.steady.terms.push({
        from: after(start, 6),
        revision: deals.steady.contract.expected_revision,
        fee: 50_000,
      })
      reached("contract.renew")
    }
    if (index === 2) {
      // 値上げを三か月目に合意し、五か月目の分から上げる。
      await revise(deals.raised, {
        pricing: {
          method: "recurring",
          currency: "JPY",
          amount_minor: 90_000,
          interval: "monthly",
        },
        change: { type: "amended", agreed_on: today(), effective_on: after(start, 4) + "-01" },
        reason: "対応する時間が増えた",
      })
      deals.raised.terms.push({
        from: after(start, 4),
        revision: deals.raised.contract.expected_revision,
        fee: 90_000,
      })
      reached("contract.amend")
    }
    if (index === 7) {
      await revise(deals.leaving, {
        status: "terminated",
        termination: {
          notified_on: today(),
          terminated_on: endOf(c.month.current),
          initiated_by: "counterparty",
        },
        change: { type: "terminated" },
        reason: "相手が事務所を閉じる",
      })
      reached("contract.terminate")
    }
    for (const deal of active) {
      await billMonth(deal)
    }
    if (index === 7) {
      active.splice(active.indexOf(deals.leaving), 1)
    }
    await c.day(10)
    await c.remit()
    const tool = await c.spend(engineer, boss, {
      name: "Example 部品",
      purpose: "保守の部品",
      amount: 5_500,
    })
    await c.reimburse(tool)
    await c.day(25)
    await c.payroll([
      { member: boss, gross: 100_000, withheld: 15_000 },
      { member: engineer, gross: 80_000, withheld: 12_000 },
    ])

    await c.day(Number(endOf(c.month.current).slice(8)), "10:00")
    if (index === 0) {
      await c.collect(prepaid.party, yearly.gross, [{ invoice: yearly, amount: yearly.gross }])
    }
    for (const deal of Object.values(deals)) {
      // 一社は四か月目から六か月目まで払わず、七か月目の末にまとめて払う。
      const holds = deal === deals.slow && index >= 3 && index <= 5
      const due = deal.open.slice(
        0,
        deal.open.at(-1)?.record.issued_on.startsWith(c.month.current) ? -1 : undefined,
      )
      if (holds || due.length === 0) {
        continue
      }
      const total = due.reduce((sum, invoice) => sum + invoice.gross, 0)
      await c.collect(
        deal.party,
        total,
        due.map((invoice) => ({ invoice, amount: invoice.gross })),
      )
      deal.open.splice(0, due.length)
      reached("receivable.collect")
    }
    if (index === 5) {
      const overdue = await c.ask(
        office,
        `accounting/invoices/receivables?overdue_on=${today()}&limit=100`,
      )
      const expectedLate = deals.slow.open.filter((invoice) => invoice.record.due_on < today())
      expect((overdue.data as Json[]).map((item) => item.invoice_id).toSorted()).toEqual(
        expectedLate.map((invoice) => invoice.record.id).toSorted(),
      )
      expect(expectedLate.length).toBeGreaterThan(0)
      reached("receivable.overdue")
    }

    // 前受の一か月分を売上にする。
    schedule = await trade.save(office, "accounting/revenue-schedules", {
      ...schedule,
      lines: schedule.lines.map((line: Json) =>
        line.month === c.month.current
          ? { ...line, status: "recorded", recorded_on: today() }
          : line,
      ),
      change: { type: "recorded" },
      reason: "役務を提供した",
    })
    await c.byHand("前受金の売上への振り替え", { "220": 30_000, "400": -30_000 })
    c.expected.add(today(), { "220": 30_000, "400": -30_000 })
    reached("revenue.record")
    if (index === 8) {
      await foresee()
    }
    if (index < 11) {
      await c.closeMonth()
    }
  }

  /** 翌月末までの資金の見通しを、筋書きが知っている残高と期日から数えた額と比べる。 */
  async function foresee() {
    const until = endOf(after(c.month.current, 1))
    const coming = Object.values(deals)
      .flatMap((deal) => deal.open)
      .filter((invoice) => invoice.record.due_on >= today() && invoice.record.due_on <= until)
      .reduce((sum, invoice) => sum + invoice.gross, 0)
    const forecast = await c.ask(office, `accounting/cash/forecast?until=${until}&currency=JPY`)
    expect(JSON.stringify(forecast)).toContain(String(c.expected.balance("100", today()) + coming))
    reached("account.forecast")
  }

  const year = months === 12 ? await c.closeYear(yearEnd, async () => undefined) : null

  return { ...c, deals, prepaid, schedule, engineer, year }
}
