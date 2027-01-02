/** 予定の一回と照らす請求書の情報。額は予定と同じ税の扱いで、明細の合計を円で受け取る。 */
export type BillingInvoice = Readonly<{
  id: string
  status: "draft" | "issued" | "voided"
  number: string | null
  revisionOfPlan: number
  line: number
  basis: { type: "order" | "contract"; id: string } | null
  counterpartyId: string
  issuedOn: string
  dueOn: string | null
  priceBasis: "inclusive" | "exclusive"
  amountMinor: bigint
}>
