import { expect } from "vitest"
import { after, endOf, startCompany } from "@tests/simulation/running-company"
import type { Json } from "@tests/simulation/simulated-company"
import type { Invoice, Offering, Order, Party } from "@tests/simulation/trade-desk"

/** 筋書きの側の在庫。移動平均の単価で、出た分の原価を数える。円未満は出た分で切り捨てる。 */
class Shelf {
  quantity = 0
  amount = 0

  take(count: number, unit: number) {
    this.quantity += count
    this.amount += count * unit
  }

  /** 出た分の原価を返す。 */
  give(count: number) {
    const cost = Math.floor((this.amount * count) / this.quantity)

    this.quantity -= count
    this.amount -= cost

    return cost
  }
}

type Goods = { itemId: string; offering: Offering; cost: number; shelf: Shelf }

/**
 * 仕入れた商品を掛けで売る会社の一年。毎月仕入れて、引き当て、分けて出荷し、返品と棚卸の差を直す。仕入の代金は二回に
 * 分けて払い、得意先の一社は遅れて半分ずつ払う。
 */
export async function runWholesaler(start: string, months = 12) {
  const c = await startCompany({ name: "Example 物産", month: start, capital: 8_000_000 })
  const { boss, desk, office, reached, trade, today } = c
  const clerk = await desk.hire("E003", "仕入と出荷")
  await desk.assign(clerk, c.fieldRole)
  const shops = [await trade.party(clerk, "Example 食堂"), await trade.party(clerk, "Example 市場")]
  const maker = await trade.party(clerk, "Example 製造", ["supplier"])
  reached("party.register")
  const open = await trade.stage(clerk, "商談中", "open", 50)
  const won = await trade.stage(clerk, "受注", "won", 100)

  // 得意先ごとに、掛けで売ってよい額を決める。
  const limit = async (party: Party, amount: number, reason: string) => {
    const request = await trade.save(office, "external/credit-limits", {
      id: desk.uuid(),
      expected_revision: 0,
      counterparty_id: party.id,
      counterparty_revision: 1,
      counterparty_name: party.name,
      currency: "JPY",
      limit_minor: amount,
      effective_on: today(),
      review_on: null,
      basis: reason,
      status: "requested",
      application_number: null,
      reason,
    })
    const application = await desk.approval(
      office,
      boss,
      "credit_limit_review",
      `external/credit-limits?id=${request.id}`,
    )
    await trade.save(office, "external/credit-limits", {
      ...request,
      status: "approved",
      application_number: application,
      reason: "承認された",
    })
    reached("party.credit")
  }
  for (const shop of shops) {
    await limit(shop, 2_000_000, "取引を始める")
  }

  const warehouse = desk.uuid()
  await c.ask(clerk, "commerce/inventory/locations", {
    id: warehouse,
    expected_revision: 0,
    name: "倉庫",
    code: null,
    status: "active",
    effective_on: today(),
  })
  const stock = async (name: string, price: number, cost: number): Promise<Goods> => {
    const offering = await trade.offering(clerk, name, price, "product")
    const itemId = desk.uuid()
    await c.ask(clerk, "commerce/inventory/items", {
      id: itemId,
      expected_revision: 0,
      offering: { id: offering.id, revision: 1 },
      name,
      code: null,
      unit: "piece",
      valuation_method: "moving_average",
      status: "active",
      effective_on: today(),
    })

    return { itemId, offering, cost, shelf: new Shelf() }
  }
  const goods = [await stock("茶葉", 1_800, 1_100), await stock("急須", 4_200, 2_310)]

  const receive = async (purchase: Json, quantities: readonly number[]) => {
    await c.ask(clerk, "commerce/inventory/movements", {
      id: desk.uuid(),
      expected_revision: 0,
      kind: "receipt",
      effective_on: today(),
      reason: "検収した分を入庫する",
      evidence: [],
      location_id: warehouse,
      purchase_id: purchase.id,
      lines: goods.map((item, index) => ({
        item_id: item.itemId,
        quantity: quantities[index],
        unit: "piece",
        unit_cost_yen: purchase.lines[index].unit_minor,
      })),
    })
    goods.forEach((item, index) =>
      item.shelf.take(quantities[index]!, purchase.lines[index].unit_minor),
    )
    reached("stock.receive")
  }

  const dispatch = async (record: Json) => {
    await c.ask(clerk, "commerce/inventory/dispatches", record)

    return { ...record, expected_revision: record.expected_revision + 1 }
  }

  const reserve = async (sold: Order, index: number, quantity: number) => {
    const record = await dispatch({
      id: desk.uuid(),
      expected_revision: 0,
      status: "reserved",
      stock: {
        item_id: goods[index]!.itemId,
        order_line: index + 1,
        location_id: warehouse,
        quantity,
        unit: "piece",
      },
      order_id: sold.id,
      movement_id: null,
      reason: "受注の分を取り置く",
    })
    reached("stock.reserve")

    return record
  }

  const ship = async (reservation: Json) => {
    const instructed = await dispatch({ ...reservation, status: "instructed", reason: "出す" })
    await dispatch({
      ...instructed,
      status: "shipped",
      movement_id: desk.uuid(),
      reason: "出荷した",
    })
    const item = goods.find((entry) => entry.itemId === reservation.stock.item_id)!
    reached("stock.ship")

    return item.shelf.give(reservation.stock.quantity)
  }

  const adjust = async (item: Goods, quantity: number, cause: string, reason: string) => {
    await c.ask(clerk, "commerce/inventory/movements", {
      id: desk.uuid(),
      expected_revision: 0,
      kind: "adjustment",
      effective_on: today(),
      reason,
      evidence: [],
      location_id: warehouse,
      cause,
      stocktake: null,
      lines: [{ item_id: item.itemId, quantity, unit: "piece" }],
    })
    reached("stock.adjust")
  }

  const sell = (shop: Party, quantities: readonly number[], name: string) =>
    trade.opportunity(clerk, shop, name, open).then((opportunity) =>
      trade.sell(clerk, boss, {
        party: shop,
        opportunity,
        wonStageId: won,
        items: goods.map((item, index) => ({
          offering: item.offering,
          quantity: quantities[index]!,
        })),
      }),
    )

  const billOf = (sold: Order, ranges: readonly { start: number; quantity: number }[]) => ({
    party: sold.party,
    basis: { type: "order", order_id: sold.id },
    lines: ranges.flatMap(({ start: first, quantity }, index) =>
      quantity === 0
        ? []
        : [
            {
              description: sold.lines[index]!.offering_name,
              quantity,
              unit_minor: sold.lines[index]!.unit_minor,
              order_line: index + 1,
              order_start: first,
            },
          ],
    ),
  })

  /** 棚に残った数を数え、帳簿の数との差を確定する。 */
  const countStock = async (missing: number) => {
    const counted = goods.map((item, index) => item.shelf.quantity - (index === 0 ? missing : 0))
    const record = {
      id: desk.uuid(),
      expected_revision: 0,
      location_id: warehouse,
      counted_on: today(),
      status: "counting",
      lines: goods.map((item, index) => ({
        item_id: item.itemId,
        counted_quantity: counted[index],
        unit: "piece",
      })),
      adjustment_id: null,
      reason: "棚卸",
    }
    await c.ask(clerk, "commerce/inventory/stocktakes", record)
    await c.ask(clerk, "commerce/inventory/stocktakes", {
      ...record,
      expected_revision: 1,
      status: "fixed",
      adjustment_id: desk.uuid(),
      reason: "数え終えた",
    })
    const lost = missing === 0 ? 0 : goods[0]!.shelf.give(missing)
    reached("stock.count")

    return lost
  }

  const late: { shop: Party; invoice: Invoice; left: number }[] = []
  const debts: { purchase: Json; request: Json; left: number }[] = []

  for (let index = 0; index < months; index += 1) {
    let cost = 0
    let lost = 0

    // 仕入。七か月目から急須の仕入値が上がる。
    await c.day(3)
    const plan = [60 + index * 5, 20 + index * 2]
    if (index === 6) {
      goods[1]!.cost = 2_530
    }
    if (index === 2) {
      const opportunity = await sell(shops[0]!, [5, 1], "取りやめになる注文")
      const held = await reserve(opportunity, 0, 5)
      await dispatch({ ...held, status: "released", reason: "注文が取り消された" })
      await c.ask(clerk, "commerce/orders", {
        id: opportunity.id,
        expected_revision: 1,
        quotation_id: opportunity.quotationId,
        quotation_revision: 2,
        application_number: opportunity.application,
        confirmation_reference: "発注書を受け取った",
        status: "cancelled",
        reason: "相手が取りやめた",
      })
      reached("stock.release", "deal.cancel")
    }
    let purchase = await trade.order(clerk, boss, {
      party: maker,
      name: "仕入",
      kind: "goods",
      due: endOf(c.month.current),
      payOn: endOf(after(c.month.current, 1)),
      lines: goods.map((item, position) => ({
        description: item.offering.name,
        quantity: plan[position],
        unit: "piece",
        unit_minor: item.cost,
        item_id: item.itemId,
      })),
    })
    reached("purchase.request", "purchase.order")

    // 半分ずつ届く。四か月目は、届いた物が違い、作り直してもらう。
    await c.day(8)
    if (index === 3) {
      purchase = await trade.reject(clerk, purchase, "違う色が届いた")
      reached("purchase.reject")
      await c.day(9)
    }
    const first = plan.map((quantity) => Math.floor(quantity / 2))
    purchase = await c.accept(clerk, purchase, first)
    await receive(purchase, first)
    await c.day(12)
    await c.remit()
    const rest = plan.map((quantity, position) => quantity - first[position]!)
    purchase = await c.accept(clerk, purchase, rest)
    await receive(purchase, rest)
    reached("purchase.accept-part")
    const request = await trade.requestPayment(office, boss, {
      party: maker,
      purchases: [purchase],
      amount: purchase.total_minor,
      due: endOf(after(c.month.current, 1)),
    })
    reached("purchase.ask-payment")
    debts.push({ purchase, request, left: purchase.total_minor })

    // 受注。一件目は分けて出荷し、分けて請求する。
    await c.day(14)
    const sold = await sell(shops[0]!, [20 + index * 2, 8], "毎月の注文")
    const other = await sell(shops[1]!, [16, 6 + (index % 3)], "毎月の注文")
    reached("deal.open", "deal.quote", "deal.win")
    const half = [10, 4]
    cost += await ship(await reserve(sold, 0, half[0]!))
    cost += await ship(await reserve(sold, 1, half[1]!))
    const early = await c.bill(
      billOf(
        sold,
        half.map((quantity) => ({ start: 1, quantity })),
      ),
    )
    await c.day(20)
    const remaining = sold.lines.map((line, position) => line.quantity - half[position]!)
    cost += await ship(await reserve(sold, 0, remaining[0]!))
    cost += await ship(await reserve(sold, 1, remaining[1]!))
    const second = await c.bill(
      billOf(
        sold,
        remaining.map((quantity, position) => ({ start: half[position]! + 1, quantity })),
      ),
    )
    reached("receivable.split")
    for (const [position, line] of other.lines.entries()) {
      cost += await ship(await reserve(other, position, line.quantity))
    }
    const slow = await c.bill(
      billOf(
        other,
        other.lines.map((line) => ({ start: 1, quantity: line.quantity })),
      ),
    )
    late.push({ shop: shops[1]!, invoice: slow, left: slow.gross })

    // 五か月目。急須が二つ戻る。売掛を減らし、棚へ戻す。
    let returned = 0
    if (index === 4) {
      await c.day(22)
      const back = await c.credit({
        party: shops[0]!,
        invoice: second,
        taxedOn: second.record.issued_on,
        lines: [{ description: "急須の返品", quantity: 2, unit_minor: 4_200 }],
      })
      returned = back.gross
      const shelf = goods[1]!.shelf
      const value = Math.floor((shelf.amount * 2) / shelf.quantity)
      await adjust(goods[1]!, 2, "other", "返品を棚へ戻す")
      shelf.quantity += 2
      shelf.amount += value
      cost -= value
    }
    if (index === 7) {
      await c.day(23)
      await adjust(goods[0]!, -3, "damage", "濡れて売れなくなった")
      lost += goods[0]!.shelf.give(3)
    }
    await c.day(25)
    await c.payroll([
      { member: boss, gross: 300_000, withheld: 65_000 },
      { member: clerk, gross: 90_000, withheld: 15_000 },
    ])

    // 月末。一社目は当月に全額、二社目は翌月と翌々月に半分ずつ入る。
    await c.day(Number(endOf(c.month.current).slice(8)), "10:00")
    await c.collect(shops[0]!, early.gross + second.gross - returned, [
      { invoice: early, amount: early.gross },
      { invoice: second, amount: second.gross - returned },
    ])
    for (const item of late.slice(0, -1)) {
      const part = item.left === item.invoice.gross ? Math.floor(item.left / 2) : item.left
      await c.collect(item.shop, part, [{ invoice: item.invoice, amount: part }])
      item.left -= part
      reached("receivable.collect-part")
    }
    late.splice(0, late.length, ...late.filter((item) => item.left > 0))
    for (const debt of debts.slice(0, -1)) {
      const part = debt.left === debt.purchase.total_minor ? Math.floor(debt.left / 2) : debt.left
      debt.purchase = await c.settle(debt.purchase, part, debt.request)
      debt.left -= part
      reached("purchase.pay-part")
    }
    debts.splice(0, debts.length, ...debts.filter((debt) => debt.left > 0))

    // 半年ごとの棚卸。茶葉が二つ足りない。
    if (index % 6 === 5) {
      lost += await countStock(index === 5 ? 2 : 0)
    }

    // 在庫の評価を筋書きの数と比べ、出た分の原価を仕訳にする。
    const issued = { amount: 0 }
    for (const item of goods) {
      const value = await c.ask(
        office,
        `commerce/inventory/valuation?item_id=${item.itemId}&as_of=${today()}&period_starts_on=${c.month.current}-01`,
      )
      expect(value, `${today()} ${item.offering.name} の評価`).toMatchObject({
        quantity: item.shelf.quantity,
        amount_yen: item.shelf.amount,
      })
      issued.amount += value.issued.amount_yen
    }
    const shipped = index === 4 ? cost + Math.round(issued.amount - cost) : cost
    expect(issued.amount, `${today()} の出庫の原価`).toBe(shipped)
    await c.byHand("売上原価", { "500": cost, "150": -cost })
    c.expected.add(today(), { "500": cost, "150": -cost })
    if (lost > 0) {
      await c.byHand("棚卸と破損の差", { "600": lost, "150": -lost })
      c.expected.add(today(), { "600": lost, "150": -lost })
    }
    reached("stock.value")
    expect(c.expected.balance("150", today())).toBe(
      goods.reduce((sum, item) => sum + item.shelf.amount, 0),
    )
    if (index < 11) {
      await c.closeMonth()
    }
  }

  const year =
    months === 12 ? await c.closeYear(endOf(after(start, 11)), async () => undefined) : null

  return { ...c, clerk, goods, late, debts, shops, year }
}
