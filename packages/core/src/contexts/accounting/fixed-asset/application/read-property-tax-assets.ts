import type { FixedAssetRepository } from "@open-base/core/accounting/fixed-asset/infrastructure/repositories/fixed-asset.repository"

type Context = Readonly<{ assets: Pick<FixedAssetRepository, "heldOn"> }>

/** 一度に返す資産の上限。超えたら `truncated` を立てる。 */
export const MAX_PROPERTY_TAX_ASSETS = 1000

/**
 * 償却資産の申告の材料。その年の1月1日に持っていた資産のうち、申告の種類を持つものを所在の市町村ごとに並べる。
 * 一度に損金にした少額の資産と一括償却資産は申告から外せるので数だけを返し、中小企業者等の特例を使った資産は
 * 外せないので並べる。評価額の計算と申告書の提出はしない。
 */
export async function readPropertyTaxAssets(c: Context, year: number) {
  const asOf = `${String(year).padStart(4, "0")}-01-01`
  const held = await c.assets.heldOn(asOf, MAX_PROPERTY_TAX_ASSETS + 1)
  const listed = held.assets.slice(0, MAX_PROPERTY_TAX_ASSETS)
  const groups = new Map<string, { assets: unknown[]; total: number }>()
  for (const { revision, snapshot } of listed) {
    const municipality = snapshot.location.municipality
    const group = groups.get(municipality) ?? { assets: [], total: 0 }
    group.assets.push({
      id: snapshot.id,
      revision,
      name: snapshot.name,
      category: snapshot.category,
      property_tax_class: snapshot.property_tax_class,
      acquired_on: snapshot.acquired_on,
      acquisition_cost_yen: snapshot.acquisition_cost_yen,
      useful_life_years: snapshot.useful_life_years,
      method: snapshot.method,
      location_detail: snapshot.location.detail,
      status: snapshot.status,
      disposed_on: snapshot.status === "in_service" ? null : (snapshot.disposal?.on ?? null),
    })
    group.total += snapshot.acquisition_cost_yen
    groups.set(municipality, group)
  }
  return {
    as_of: asOf,
    deadline: `${String(year).padStart(4, "0")}-01-31`,
    municipalities: [...groups].map(([municipality, group]) => ({
      municipality,
      acquisition_cost_total_yen: group.total,
      assets: group.assets,
    })),
    excluded: {
      immediate: held.excluded.immediate ?? 0,
      lump_sum: held.excluded.lump_sum ?? 0,
    },
    truncated: held.assets.length > MAX_PROPERTY_TAX_ASSETS,
    records: listed.map(({ revision, snapshot }) => ({ id: snapshot.id, revision })),
  }
}
