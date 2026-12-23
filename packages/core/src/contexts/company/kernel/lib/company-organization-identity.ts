/**
 * 導入ごとに一つだけの会社組織の ID。どの導入でも同じ既知の値を使い、変更しない。
 * 旧来の `organization:default` は migration でこの値へ置き換え、旧値を legacy_id に残した。
 */
export const COMPANY_DEFAULT_ORGANIZATION_ID = "ad4f6cb1-774b-43ae-950f-80e9bc67c66d" as const
