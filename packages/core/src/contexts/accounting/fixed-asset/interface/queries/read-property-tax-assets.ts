import { FixedAssetRepository } from "@open-base/core/accounting/fixed-asset/infrastructure/repositories/fixed-asset.repository"
import type { Context } from "@open-base/core/lib/database/execution-context"

/** 一度に返す資産の上限。超えたら `truncated` を立てる。 */
const MAX_PROPERTY_TAX_ASSETS = 1000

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
    const review = []
    const groups = new Map<string, { assets: unknown[]; total: number }>()

    for (const record of listed) {
      const municipality = record.version.location.municipality

      if (
        (record.status !== "in_service" && record.version.disposal?.on === asOf) ||
        record.ruleReview === "acquisition_fiscal_year_required"
      ) {
        review.push({
          id: record.id,
          revision: record.revision,
          municipality,
          acquired_on: record.version.acquired_on,
          disposed_on: record.status === "in_service" ? null : record.version.disposal?.on,
          rule_review: record.ruleReview,
          reason:
            record.status !== "in_service" && record.version.disposal?.on === asOf
              ? "disposed_on_assessment_date"
              : "acquisition_fiscal_year_required",
        })

        continue
      }

      const group = groups.get(municipality) ?? { assets: [], total: 0 }

      group.assets.push({
        id: record.id,
        revision: record.revision,
        name: record.version.name,
        category: record.version.category,
        property_tax_class: record.version.property_tax_class,
        acquired_on: record.version.acquired_on,
        acquisition_cost_yen: record.version.acquisition_cost_yen,
        useful_life_years: record.version.useful_life_years,
        method: record.version.method,
        location_detail: record.version.location.detail,
        status: record.status,
        disposed_on: record.status === "in_service" ? null : (record.version.disposal?.on ?? null),
      })

      group.total += record.version.acquisition_cost_yen
      groups.set(municipality, group)
    }

    return {
      as_of: asOf,
      review_required: review,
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
      records: listed.map((record) => ({ id: record.id, revision: record.revision })),
    }
  }
}
