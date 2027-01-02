import { expect } from "vitest"
import { separatedTaxAccounts } from "@tests/simulation/books-desk"
import { after, endOf, startCompany } from "@tests/simulation/running-company"
import type { Json, Member } from "@tests/simulation/simulated-company"
import type { Invoice } from "@tests/simulation/trade-desk"

/**
 * 受託で制作する会社の一年。案件ごとに見積もり、外注し、納めて請求する。月ごとに一件を受け、人の異動と、請求と入金の
 * 誤りを途中に挟む。
 */
export async function runProductionStudio(start: string, months = 12) {
  const c = await startCompany({
    name: "Example 制作",
    month: start,
    capital: 5_000_000,
    settings: separatedTaxAccounts,
  })
  const { boss, company, desk, office, reached, stages, trade } = { company: c, ...c }
  const unit = (code: string, name: string) =>
    c.ask(boss, "company/organization-units", { code, name })
  await unit("MAKE", "制作")
  await unit("SELL", "営業")
  reached("company.organize")
  const maker = await desk.hire("E003", "制作", { department: "MAKE", manager: "E001" })
  await desk.assign(maker, c.fieldRole)
  const customers = [
    await trade.party(maker, "Example 商店"),
    await trade.party(maker, "Example 旅館"),
    await trade.party(maker, "Example 出版"),
  ]
  const freelancer = await trade.party(maker, "Example デザイン", ["supplier"])
  reached("party.register")
  const site = await trade.offering(maker, "サイトの制作", 800_000)
  const care = await trade.offering(maker, "改修", 120_000)
  const stageIds = {
    open: await trade.stage(maker, "提案", "open", 30),
    won: await trade.stage(maker, "受注", "won", 100),
    lost: await trade.stage(maker, "失注", "lost", 0),
  }
  await c.ask(office, "accounting/profitability/labor-rates", {
    id: desk.uuid(),
    expected_revision: 0,
    project_id: null,
    hourly_yen: 4_000,
    effective_on: start + "-01",
    status: "active",
    reason: "標準の単価を決めた",
  })

  const staff: { member: Member; gross: number; withheld: number }[] = [
    { member: boss, gross: 400_000, withheld: 90_000 },
    { member: office, gross: 250_000, withheld: 50_000 },
    { member: maker, gross: 300_000, withheld: 65_000 },
  ]
  const people: { seller: Member; maker: Member } = { seller: maker, maker }
  const waiting: { customer: (typeof customers)[number]; invoice: Invoice }[] = []
  const bought: { purchase: Json; amount: number; request: Json }[] = []
  const projects: {
    project: Json
    price: number
    outside: number
    minutes: number
    spent: number
  }[] = []
  const overpaid: { payment: Json; amount: number }[] = []
  const assets: Json[] = []
  const fiscalYear = { starts_on: start + "-01", ends_on: endOf(after(start, 11)) }
  let leave: Json | null = null

  /** 月ごとに一度だけ起きる出来事。 */
  const happen = async (index: number) => {
    if (index === 3) {
      await refund()
      await reissueAfterClose()
    }
    if (index === 4) {
      await growTeam()
    }
    if (index === 5) {
      await desk.personnel(maker, { kind: "leave_started", eventOn: company.today() })
      await c.refused(maker, 403, "work/projects?kind=project")
      people.maker = people.seller
      reached("person.suspend")
    }
    if (index === 6) {
      await desk.personnel(maker, { kind: "returned", eventOn: company.today() })
      people.maker = maker
      reached("person.return")
    }
    if (index === 7) {
      await c.registerSupplier(freelancer)
      await desk.personnel(people.seller, {
        kind: "transferred",
        eventOn: company.today(),
        departmentCode: "MAKE",
        positionCode: null,
        managerEmployeeCode: "E001",
      })
      reached("person.transfer")
    }
    if (index === 8) {
      await c.payroll(
        staff.map((item) => ({ ...item, withheld: 30_000, gross: 200_000 })),
        "bonus",
      )
      await buyEquipment()
    }
    if (index === 9) {
      await leaveCompany()
    }
    if (index === 10) {
      await c.addToClosedMonth(
        after(start, 9),
        endOf(after(start, 9)),
        "届くのが遅れた電気代の請求",
        { "600": 18_700, "210": -18_700 },
      )
    }
  }

  const refund = async () => {
    const { payment, amount } = overpaid.shift()!
    await trade.save(office, "accounting/invoices/payments", {
      ...payment,
      refunds: [
        {
          id: desk.uuid(),
          refunded_on: company.today(),
          amount_minor: amount,
          method: "bank_transfer",
          reference: null,
          status: "active",
        },
      ],
      change: { type: "refunded" },
      reason: "多く受け取った分を返した",
    })
    c.unallocated.amount -= amount
    await c.moveCash(-amount, { "130": amount }, "過払いの返金")
    reached("receivable.refund")
  }

  /** 先月に交付して、もう締めた月の請求を取り消す。逆仕訳は、開いている今の月に計上する。 */
  const reissueAfterClose = async () => {
    const target = waiting[0]!
    await trade.voidInvoice(office, boss, target.invoice)
    await c.books.postReversalToday(office, boss, target.invoice.record.id)
    const gross = target.invoice.gross
    const net = target.invoice.record.lines.reduce(
      (sum: number, line: Json) => sum + line.amount_minor,
      0,
    )
    c.expected.add(company.today(), { "130": -gross, "400": net, "240": gross - net })
    target.invoice = await c.bill({
      party: target.customer,
      basis: target.invoice.record.basis,
      lines: target.invoice.record.lines.map((line: Json) => ({
        description: line.description,
        quantity: line.quantity,
        unit_minor: line.unit_minor,
        order_line: line.order_line,
      })),
    })
    reached("receivable.void-closed")
  }

  const growTeam = async () => {
    const seller = await desk.hire("E004", "営業", { department: "SELL", manager: "E001" })
    await desk.assign(seller, c.fieldRole)
    people.seller = seller
    staff.push({ member: seller, gross: 280_000, withheld: 60_000 })
    await takeLeave()
  }

  /** 一日休んで、翌日に取得を記録する。残りは付与から取得を引いた数になる。 */
  const takeLeave = async () => {
    const day = company.today()
    const record = {
      id: desk.uuid(),
      expected_revision: 0,
      reason: "私用",
      action: "notify",
      starts_at: new Date(day + "T00:00:00+09:00").toISOString(),
      ends_at: new Date(Date.parse(day + "T00:00:00+09:00") + 86_400_000).toISOString(),
      category: "annual",
    }
    await c.ask(maker, "attendance/leave", record)
    await c.day(Number(day.slice(8)) + 1)
    await c.ask(maker, "attendance/leave", {
      ...record,
      expected_revision: 1,
      action: "take",
      reference: "届出のとおり",
      deduction: { grant_id: leave!.id, grant_revision: 1, unit: "day", amount: 1 },
    })
    const left = await c.ask(maker, "attendance/leave/grants")
    expect(left.data[0].balance.available).toBe(9)
    reached("person.take-leave")
  }

  const buyEquipment = async () => {
    const draft = {
      id: desk.uuid(),
      expected_revision: 0,
      name: "制作の機材",
      category: "工具器具備品",
      acquired_on: company.today(),
      service_started_on: company.today(),
      acquisition_cost_yen: 480_000,
      method: "straight_line",
      useful_life_years: 4,
      property_tax_class: "tools_furniture",
      organization_unit_id: null,
      location: { municipality: "Example 市", detail: null },
      opening: null,
      correction: null,
      disposal: null,
      change: { type: "drafted" },
      reason: "機材を買った",
    }
    const saved = await trade.save(office, "accounting/fixed-assets", draft)
    const application = await desk.approval(
      office,
      boss,
      "fixed_asset_review",
      `accounting/fixed-assets?id=${draft.id}`,
    )
    assets.push(
      await trade.save(office, "accounting/fixed-assets", {
        ...saved,
        change: { type: "registered", application_number: application },
        reason: "承認された",
      }),
    )
    await c.byHand("機材の購入", { "160": 480_000, "100": -480_000 })
    await c.moveCash(-480_000, { "160": 480_000 }, "機材の購入")
    reached("asset.register")
  }

  /** 制作の人が辞める。担当の案件を引き継ぎ、残った物と権限を点検する。 */
  const leaveCompany = async () => {
    const closing = projects.at(-1)!.project
    await c.ask(maker, "work/projects", {
      ...closing,
      // 経理が入っていなくても、もう起きた下書きは計上できる。
      member_employee_ids: [],
      reason: "担当だけに限る",
    })
    await desk.personnel(maker, { kind: "retired", retirementOn: company.today() })
    people.maker = people.seller
    staff.splice(
      staff.findIndex((item) => item.member === maker),
      1,
    )
    reached("person.retire")
    await c.day(Number(company.today().slice(8)) + 1)
    await c.refused(maker, 401, "work/projects?kind=project")
    await c.ask(
      boss,
      "work/projects/handovers",
      {
        action: "transfer",
        owner_employee_id: maker.employeeId,
        id: closing.id,
        expected_revision: 2,
        successor_employee_id: people.seller.employeeId,
        reason: "退職した人から引き継ぐ",
      },
      { stepUp: true },
    )
    reached("project.hand-over")
    const check = await c.ask(
      boss,
      "company/employee-lifecycle/offboarding?employee_id=" + maker.employeeId,
    )
    expect(check).toMatchObject({ employment: "retired", recovery: "pending" })
    reached("person.offboard")
  }

  /** 年度の終わり。償却を記録し、年度を締め、翌期に売掛金を回収しても前期の決算が変わらないことを確かめる。 */
  const finish = async () => {
    await desk.personnel(maker, {
      kind: "rehire",
      eventOn: company.today(),
      employmentType: "PART_TIME",
    })
    reached("person.rehire")
    const last = endOf(after(start, 11))
    const closedYear = await c.closeYear(last, async () => {
      await c.ask(office, "accounting/fixed-assets/runs", {
        id: desk.uuid(),
        expected_revision: 0,
        fiscal_year: fiscalYear,
        through_month: after(start, 11),
        reason: "一年分の償却",
      })
      await c.books.postAll(office, boss)
      // 取得価額 480,000 円の四分の一を年の額とし、供用した月から四か月分。
      c.expected.add(last, { "650": 40_000, "169": -40_000 })
      await c.compareBooks(last)
      reached("asset.depreciate")
    })
    await c.day(10)
    const due = waiting.shift()!
    await c.collect(due.customer, due.invoice.gross, [
      { invoice: due.invoice, amount: due.invoice.gross },
    ])
    await c.books.postAll(office, boss)
    expect(await c.books.trial(office, start + "-01", last)).toEqual(closedYear.statement)
    reached("company.next-year")

    return closedYear
  }

  for (let index = 0; index < months; index += 1) {
    const customer = customers[index % customers.length]!
    const quantity = 1 + (index % 3)
    await c.day(5)

    // 商談から受注まで。三件に一件は、先に別の提案を断られる。
    if (index % 3 === 2) {
      const lost = await trade.opportunity(people.seller, customer, "追加の提案", stageIds.open)
      await c.ask(people.seller, "commerce/opportunities", {
        ...lost,
        stage_id: stageIds.lost,
        close_on: company.today(),
        loss_reason: "予算が合わなかった",
      })
      reached("deal.lose")
    }
    const opportunity = await trade.opportunity(people.seller, customer, "制作", stageIds.open)
    reached("deal.open")
    const sold = await trade.sell(people.seller, boss, {
      party: customer,
      opportunity,
      wonStageId: stageIds.won,
      items: [
        { offering: site, quantity: 1, unit: index % 4 === 3 ? 700_000 : 800_000 },
        { offering: care, quantity },
      ],
    })
    reached("deal.quote", "deal.win")
    const project = await trade.project(people.maker, sold)
    const entry = { project, price: sold.lines[0]!.unit_minor, outside: 0, minutes: 0, spent: 0 }
    projects.push(entry)
    reached("project.start")

    // 外注と工数。
    await c.day(8)
    const outside = 88_000 + index * 11_000
    let purchase = await trade.order(people.maker, boss, {
      party: freelancer,
      name: "デザイン",
      kind: "information",
      due: endOf(c.month.current),
      payOn: endOf(after(c.month.current, 1)),
      lines: [
        { description: "デザイン", quantity: 1, unit_minor: outside, project_id: project.id },
      ],
    })
    entry.outside = outside
    reached("purchase.request", "purchase.order")
    for (const day of [9, 12]) {
      await c.day(day)
      await trade.effort(people.maker, project.id, 300)
      entry.minutes += 300
    }
    reached("project.effort")
    await c.day(10 + 3)
    await c.remit()
    const trip = await c.spend(people.maker, boss, {
      name: "Example 鉄道",
      purpose: "打ち合わせの移動",
      amount: 2_200 + index * 110,
      projectId: project.id,
    })
    entry.spent = trip.amount

    // 休暇の付与と取得。
    if (index === 1) {
      leave = {
        id: desk.uuid(),
        expected_revision: 0,
        employee_id: people.maker.employeeId,
        category: "annual",
        unit: "day",
        amount: 10,
        granted_on: company.today(),
        expires_on: after(c.month.current, 23) + "-01",
        carryover: null,
        policy_version: "1",
        reference: "就業規則",
      }
      await c.ask(boss, "attendance/leave/grants", leave)
      reached("person.grant-leave")
    }

    // 検収、請求。
    await c.day(20)
    purchase = await c.accept(people.maker, purchase)
    const request = await trade.requestPayment(office, boss, {
      party: freelancer,
      purchases: [purchase],
      amount: outside,
      due: endOf(after(c.month.current, 1)),
    })
    reached("purchase.ask-payment")
    bought.push({ purchase, amount: outside, request })
    let invoice = await c.bill({
      party: customer,
      basis: { type: "order", order_id: sold.id },
      lines: sold.lines.map((line, position) => ({
        description: line.offering_name,
        quantity: line.quantity,
        unit_minor: line.unit_minor,
        order_line: position + 1,
      })),
    })
    // 売上の計上を作らなくても、交付した請求書から案件の利益が分かる。
    const profits = await c.ask(
      office,
      "accounting/profitability/projects?id=" + String(project.id),
    )
    expect(profits.data[0]).toMatchObject({
      revenue: { invoiced_minor: entry.price, actual_source: "invoice" },
      actual_profit_minor: entry.price - entry.outside - entry.spent - (entry.minutes / 60) * 4_000,
      unavailable: [],
    })
    await c.reimburse(trip)
    await c.day(25)
    await c.payroll(staff)

    await happen(index)

    // 二か月目。締める前に請求の誤りに気づき、取り消して出し直す。
    if (index === 1) {
      await c.day(26)
      await trade.voidInvoice(office, boss, invoice)
      await c.books.noDraftOf(office, invoice.record.id)
      const net = sold.total
      c.expected.add(invoice.record.issued_on, {
        "130": -invoice.gross,
        "400": net,
        "240": invoice.gross - net,
      })
      reached("receivable.void")
      invoice = await c.bill({
        party: customer,
        basis: { type: "order", order_id: sold.id },
        lines: sold.lines.map((line, position) => ({
          description: line.offering_name,
          quantity: line.quantity,
          unit_minor: line.unit_minor,
          order_line: position + 1,
        })),
      })
    }
    waiting.push({ customer, invoice })

    // 月末。先月の請求が入り、先月の外注を払う。
    await c.day(Number(endOf(c.month.current).slice(8)), "10:00")
    if (waiting.length > 1) {
      const due = waiting.shift()!
      // 三か月目の入金は一万円多い。多い分は消し込まずに預かり、翌月に返す。
      const extra = index === 2 ? 10_000 : 0
      const payment = await c.collect(due.customer, due.invoice.gross + extra, [
        { invoice: due.invoice, amount: due.invoice.gross },
      ])
      if (extra > 0) {
        overpaid.push({ payment, amount: extra })
        c.unallocated.amount += extra
        reached("receivable.overpay")
      }
      reached("receivable.collect")
      const debt = bought.shift()!
      await c.settle(debt.purchase, debt.amount, debt.request)
    }
    if (index < 11) {
      await c.closeMonth()
    }
  }
  const year = months === 12 ? await finish() : null

  return { ...c, year, stages, projects, waiting, bought, people, leave, customers }
}
