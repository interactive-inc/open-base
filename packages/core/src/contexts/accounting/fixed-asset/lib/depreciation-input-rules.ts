export type FixedAssetMethod = (typeof FIXED_ASSET_METHODS)[number]

export type DepreciableAsset = Readonly<{
  method: FixedAssetMethod
  acquired_on: string
  acquisition_cost_yen: number
  service_started_on: string
  useful_life_years: number | null
  opening: Readonly<{ on: string; accumulated_yen: number; revised_base_yen: number | null }> | null
  non_core_lending?: boolean
}>

/**
 * 償却の方法と税務上の処理の区分。定額法（straight_line）、200%定率法（declining_balance）、
 * 3年で均等に損金にする一括償却資産（lump_sum）、一度に損金にする少額の資産（immediate）、
 * 中小企業者等の少額減価償却資産の特例（immediate_sme）。どれを使うかは導入先が判断する。
 */
const FIXED_ASSET_METHODS = [
  "straight_line",
  "declining_balance",
  "lump_sum",
  "immediate",
  "immediate_sme",
] as const
export const depreciationInputRules = Object.freeze({ FIXED_ASSET_METHODS })
