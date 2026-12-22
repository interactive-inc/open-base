import { FixedAssetRepository } from "@open-base/core/accounting/fixed-asset/infrastructure/repositories/fixed-asset.repository"
import type { Context } from "@open-base/core/lib/database/execution-context"

/** 一度に返す資産の上限。超えたら `truncated` を立てる。 */
export const MAX_PROPERTY_TAX_ASSETS = 1000

type Props = Readonly<{ year: number }>

/**
 * 償却資産の申告の材料。その年の1月1日に持っていた資産のうち、申告の種類を持つものを所在の市町村ごとに並べる。
 * 一度に損金にした少額の資産と一括償却資産は申告から外せるので数だけを返し、中小企業者等の特例を使った資産は
 * 外せないので並べる。評価額の計算と申告書の提出はしない。
 */
export class ReadPropertyTaxAssets {
  constructor(
    c: Context,
    private readonly fixedAssetRepository: FixedAssetRepository = new FixedAssetRepository(c),
  ) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const asOf = `${String(props.year).padStart(4, "0")}-01-01`
    const held = await this.fixedAssetRepository.heldOn(asOf, MAX_PROPERTY_TAX_ASSETS + 1)
    const listed = held.assets.slice(0, MAX_PROPERTY_TAX_ASSETS)
    const groups = new Map<string, { assets: unknown[]; total: number }>()

    for (const record of listed) {
      const municipality = record.snapshot.location.municipality
      const group = groups.get(municipality) ?? { assets: [], total: 0 }

      group.assets.push({
        id: record.snapshot.id,
        revision: record.revision,
        name: record.snapshot.name,
        category: record.snapshot.category,
        property_tax_class: record.snapshot.property_tax_class,
        acquired_on: record.snapshot.acquired_on,
        acquisition_cost_yen: record.snapshot.acquisition_cost_yen,
        useful_life_years: record.snapshot.useful_life_years,
        method: record.snapshot.method,
        location_detail: record.snapshot.location.detail,
        status: record.snapshot.status,
        disposed_on:
          record.snapshot.status === "in_service" ? null : (record.snapshot.disposal?.on ?? null),
      })

      group.total += record.snapshot.acquisition_cost_yen
      groups.set(municipality, group)
    }

    return {
      as_of: asOf,
      deadline: `${String(props.year).padStart(4, "0")}-01-31`,
      municipalities: [...groups].map((entry) => ({
        municipality: entry[0],
        acquisition_cost_total_yen: entry[1].total,
        assets: entry[1].assets,
      })),
      excluded: {
        immediate: held.excluded.immediate ?? 0,
        lump_sum: held.excluded.lump_sum ?? 0,
      },
      truncated: held.assets.length > MAX_PROPERTY_TAX_ASSETS,
      records: listed.map((record) => ({ id: record.snapshot.id, revision: record.revision })),
    }
  }
}
