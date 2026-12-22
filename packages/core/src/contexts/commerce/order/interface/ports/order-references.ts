/** 承認へ出した見積の版。 */
type SubmittedQuotation = Readonly<{
  payload: Readonly<{
    quotation_id: string
    quotation_revision: number
    currency: string
    total_minor: number
    quotation_terms: string
  }>
  submittedBy: string
  submittedAt: string
  /** 期限内の最新の版で、取引先、商談、商品も見積を出したときから変わっていないか。 */
  isCurrent: boolean
}>

/** 受注がほかの業務に確かめること。見積と案件を知る合成側が実装する。 */
export interface OrderReferences {
  readQuotation(id: string, revision: number): Promise<SubmittedQuotation | null>
  /** 取り消していない案件に割り当てているか。 */
  isAllocated(orderId: string): Promise<boolean>
}
