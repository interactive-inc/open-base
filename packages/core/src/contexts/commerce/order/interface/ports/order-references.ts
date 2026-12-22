import type { WriteEffect } from "@open-base/core/lib/database/write-effect"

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
  /** 見積とその参照先が、受注を保存するときも変わっていないことを確かめる文。 */
  guards: () => readonly WriteEffect[]
}>

/** 受注がほかの業務に確かめること。見積と案件を知る合成側が実装する。 */
export interface OrderReferences {
  readQuotation(id: string, revision: number): Promise<SubmittedQuotation | null>
  /** どの案件にも割り当てられていないことを、取消と同じバッチで確かめる文。 */
  requireUnallocated(orderId: string): WriteEffect
}
