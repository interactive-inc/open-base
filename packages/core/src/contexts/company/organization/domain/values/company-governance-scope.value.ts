/** 会社上の責務が及ぶ範囲。組織や拠点は公開したID、地域は地域コード、金額は通貨と額で指す。 */
export type CompanyGovernanceScope =
  | Readonly<{
      scopeType: "organization-unit" | "legal-entity" | "site" | "workplace"
      scopeId: string
    }>
  | Readonly<{ scopeType: "region"; regionCode: string }>
  | Readonly<{ scopeType: "amount"; currencyCode: string; amount: number }>
