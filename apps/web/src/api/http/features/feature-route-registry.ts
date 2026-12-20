/**
 * 機能キーは、有効と無効を切り替える業務contextの名前（`.docs/decisions/004-domain-taxonomy-and-naming.md`）。
 * 値はそのcontextが所有するAPIの接頭辞。分類の名前は機能キーに使わない。
 */
export const optInAppRoutePrefixes: Readonly<Record<string, ReadonlyArray<string>>> = {
  recognition: ["/talent/recognition"],
  development: ["/talent/development"],
  meeting: ["/talent/meetings"],
  recruitment: ["/talent/recruitments"],
  survey: ["/talent/surveys", "/talent/responses"],
  shift: ["/attendance/shifts"],
  schedule: ["/attendance/schedules"],
  leave: ["/attendance/leave"],
  counterparty: ["/external/counterparties"],
  contact: ["/external/contacts"],
  organization: ["/external/organizations"],
  person: ["/external/people"],
  affiliation: ["/external/affiliations"],
  offering: ["/catalog/offerings"],
  opportunity: ["/commerce/opportunities"],
  activity: ["/commerce/activities"],
  quotation: ["/commerce/quotations"],
  order: ["/commerce/orders"],
  contract: ["/commerce/contracts"],
  purchase: ["/commerce/purchases"],
  target: ["/commerce/targets"],
  project: ["/work/projects"],
  plan: ["/work/plans"],
  routine: ["/work/routines"],
  equipment: ["/asset/equipment"],
  booking: ["/asset/bookings"],
  license: ["/asset/licenses"],
  objective: ["/goal/objectives"],
  document: ["/knowledge/documents"],
  announcement: ["/knowledge/announcements"],
  collection: ["/app/collections"],
  tax: ["/accounting/taxes"],
  journal: ["/accounting/journals"],
  budget: ["/accounting/budgets"],
  "fixed-asset": ["/accounting/fixed-assets"],
  regulation: ["/governance/regulations"],
  shareholder: [
    "/governance/shareholders",
    "/governance/shareholder-classes",
    "/governance/shareholder-movements",
    "/governance/shareholder-register",
    "/governance/shareholder-inspections",
  ],
  resolution: [
    "/governance/meetings",
    "/governance/written-resolutions",
    "/governance/resolution-articles",
    "/governance/resolution-inspections",
  ],
  inquiry: ["/support/inquiries"],
  privacy: [
    "/compliance/privacy-requests",
    "/compliance/privacy-provisions",
    "/compliance/privacy-notices",
  ],
  incident: ["/compliance/incidents", "/compliance/incident-deadlines"],
  invoice: ["/accounting/invoices"],
  expense: ["/accounting/expenses"],
}
export const defaultAppRoutePrefixes: Readonly<Record<string, ReadonlyArray<string>>> = {
  review: ["/talent/reviews"],
}

/**
 * 記録の作成に別のcontextの記録が欠かせない機能。前提の機能が無効なら、この機能も無効にする。
 * 分類をまたぐ参照（見積の取引先、案件の受注など）は、参照する時点に合成側で確かめる。
 */
export const featurePrerequisites: Readonly<Record<string, ReadonlyArray<string>>> = {
  affiliation: ["person", "organization"],
  contact: ["person", "organization", "affiliation"],
  activity: ["opportunity"],
  quotation: ["opportunity"],
  order: ["quotation"],
  contract: ["counterparty"],
  purchase: ["counterparty"],
  target: ["opportunity", "order"],
  invoice: ["counterparty", "tax"],
  expense: ["tax"],
  budget: ["journal"],
  "fixed-asset": ["journal"],
  booking: ["equipment"],
  plan: ["project"],
}
