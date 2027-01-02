/**
 * 記録の作成に別のcontextの記録が欠かせない機能。前提の機能が無効なら、この機能も無効にする。
 * 分類をまたぐ参照（見積の取引先、案件の受注など）は、参照する時点に合成側で確かめる。
 */
export const featurePrerequisites: Readonly<Record<string, ReadonlyArray<string>>> = {
  affiliation: ["person", "organization"],
  contact: ["person", "organization", "affiliation"],
  "bank-account": ["counterparty"],
  "credit-limit": ["counterparty"],
  quotation: ["opportunity"],
  order: ["quotation"],
  contract: ["counterparty"],
  purchase: ["counterparty"],
  inventory: ["offering"],
  driving: ["vehicle"],
  target: ["opportunity"],
  invoice: ["counterparty", "tax"],
  billing: ["counterparty"],
  revenue: ["counterparty"],
  expense: ["tax"],
  profitability: ["project"],
  budget: ["journal"],
  "fixed-asset": ["journal"],
  booking: ["equipment"],
  plan: ["project"],
}
