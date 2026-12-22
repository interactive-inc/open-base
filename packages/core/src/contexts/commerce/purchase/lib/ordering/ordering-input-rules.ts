export type PurchaseKind = (typeof PURCHASE_KINDS)[number]
export type NoticeItem = (typeof NOTICE_ITEMS)[number]

export type OrderingFacts = Readonly<{
  kind: PurchaseKind
  scale: Readonly<{
    self_capital_yen: number | null
    self_employees: number | null
    supplier_capital_yen: number | null
    supplier_employees: number | null
  }>
  notice: Readonly<
    Record<NoticeItem, string | null> & {
      ordered_on: string
      inspects: boolean
      pending: readonly Readonly<{ item: NoticeItem }>[]
    }
  > | null
  receipts: readonly Readonly<{ received_on: string }>[]
}>

/**
 * 取引の類型。`goods` は委託ではない物品の購入。残りは委託で、取適法の資本金と従業員数の基準は
 * `manufacturing` から `processing` までと、`information` と `service` で分かれる。
 */
const PURCHASE_KINDS = [
  "goods",
  "manufacturing",
  "repair",
  "transport",
  "program",
  "processing",
  "information",
  "service",
] as const

/** 決められないときに理由と予定の日を記録できる明示事項。 */
const NOTICE_ITEMS = [
  "delivery_due_on",
  "delivery_place",
  "inspection_due_on",
  "payment_due_on",
  "payment_method",
] as const
export const orderingInputRules = Object.freeze({ PURCHASE_KINDS, NOTICE_ITEMS })
