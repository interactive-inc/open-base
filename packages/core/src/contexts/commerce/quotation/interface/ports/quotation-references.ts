type CustomerVersion = Readonly<{
  id: string
  revision: number
  name: string
}>

type OfferingVersion = Readonly<{
  offering_id: string
  offering_revision: number
  offering_name: string
}>

/** 見積がほかの業務に確かめること。取引先、商談、商品を知る合成側が実装する。 */
export interface QuotationReferences {
  /** 取引先が利用中で、名前と版が最新か。 */
  isCustomerCurrent(customer: CustomerVersion): Promise<boolean>
  /** 商談がその顧客のもので、見積を出せる段階か。 */
  isOpportunityQualified(opportunityId: string, customerId: string): Promise<boolean>
  /** 商品の名前と版が最新で、いま提供しているか。 */
  areOfferingsCurrent(offerings: readonly OfferingVersion[]): Promise<boolean>
}
