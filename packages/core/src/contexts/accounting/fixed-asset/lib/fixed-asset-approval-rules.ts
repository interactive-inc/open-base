/**
 * 承認の申請の本文。登録（register）、訂正（correct）、除却と売却（dispose）を判断する。版は追記だけで
 * 変えないため、資産の識別子と申請の版で承認する内容が一つに決まる。`fixed_asset_terms` は判断の画面に
 * 出す要約。
 */
export type FixedAssetApprovalPayload = Readonly<{
  fixed_asset_action: "register" | "correct" | "dispose"
  fixed_asset_record_id: string
  fixed_asset_record_revision: number
  fixed_asset_terms: string
}>

function payload(
  action: FixedAssetApprovalPayload["fixed_asset_action"],
  record: Readonly<{ id: string; expected_revision: number }>,
  terms: Readonly<Record<string, string | number | boolean | null>>,
): FixedAssetApprovalPayload {
  return {
    fixed_asset_action: action,
    fixed_asset_record_id: record.id,
    fixed_asset_record_revision: record.expected_revision + 1,
    fixed_asset_terms: JSON.stringify(terms),
  }
}
export const fixedAssetApprovalRules = Object.freeze({ payload })
