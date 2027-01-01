import { ConflictError } from "@open-base/core/lib/errors"
import type { TargetEntity } from "@open-base/core/commerce/target/domain/entities/target.entity"
import { TargetOutlookValue } from "@open-base/core/commerce/target/domain/values/target-outlook.value"

/**
 * 期日が目標の期間に入る、目標の担当の商談の最新の版。商談の公開の照会で読む。`outcome` は段階の終わりの種類で、`open` は
 * 進行中、`won` は受注。`rate` は段階の確度。
 */
type OutlookOpportunity = Readonly<{
  id: string
  revision: number
  stage_id: string
  stage_name: string
  outcome: "open" | "won"
  rate: number
  close_on: string
  amount_yen: number | null
  partial_won_yen?: number | null | undefined
}>

type TargetOutlookInput = Readonly<{
  target: TargetEntity
  asOf: string
  asOfDate: string
  opportunities: readonly OutlookOpportunity[]
}>

export class CalculateTargetOutlookService {
  private static readonly safe = (value: bigint) =>
    value <= BigInt(Number.MAX_SAFE_INTEGER) && value >= -BigInt(Number.MAX_SAFE_INTEGER)

  /**
   * 期間の達成の見通しを計算する。実績には一部受注も含める。見込みは、進行中の商談の未受注額に段階の確度を
   * 掛け、商談ごとに1円未満を切り捨てた額の合計。金額の無い商談は0円で数え、件数を残す。
   */
  calculateTargetOutlook(input: TargetOutlookInput): TargetOutlookValue | ConflictError {
    const target = input.target.version

    const opportunities = [...input.opportunities].sort((left, right) =>
      left.id < right.id ? -1 : left.id > right.id ? 1 : 0,
    )

    const open = opportunities
      .filter((item) => item.outcome === "open")
      .map((item) => ({
        ...item,
        amount_yen: item.amount_yen === null ? null : item.amount_yen - (item.partial_won_yen ?? 0),
      }))
      .map((item) => ({
        opportunity_id: item.id,
        opportunity_revision: item.revision,
        stage_id: item.stage_id,
        stage_name: item.stage_name,
        close_on: item.close_on,
        amount_yen: item.amount_yen,
        rate: item.rate,
        weighted_yen: Number((BigInt(item.amount_yen ?? 0) * BigInt(item.rate)) / 100n),
      }))

    const won = opportunities
      .filter((item) => item.outcome === "won" || item.partial_won_yen != null)
      .map((item) => ({
        opportunity_id: item.id,
        opportunity_revision: item.revision,
        close_on: item.close_on,
        amount_yen: item.partial_won_yen ?? item.amount_yen,
      }))

    const forecast = open.reduce((sum, line) => sum + BigInt(line.weighted_yen), 0n)
    const actual = won.reduce((sum, line) => sum + BigInt(line.amount_yen ?? 0), 0n)
    const projected = actual + forecast
    const gap = BigInt(target.amount_yen) - projected

    if (
      !CalculateTargetOutlookService.safe(forecast) ||
      !CalculateTargetOutlookService.safe(actual) ||
      !CalculateTargetOutlookService.safe(projected) ||
      !CalculateTargetOutlookService.safe(gap)
    ) {
      return new ConflictError("target_outlook_overflow")
    }

    return new TargetOutlookValue({
      target: {
        id: target.id,
        revision: input.target.revision,
        starts_on: target.starts_on,
        ends_on: target.ends_on,
        amount_yen: target.amount_yen,
      },
      as_of: input.asOf,
      as_of_date: input.asOfDate,
      forecast: {
        total_yen: Number(forecast),
        unpriced_count: open.filter((line) => line.amount_yen === null).length,
        lines: open,
      },
      actual: {
        total_yen: Number(actual),
        unpriced_count: won.filter((line) => line.amount_yen === null).length,
        lines: won,
      },
      projected_yen: Number(projected),
      gap_yen: Number(gap),
    })
  }
}
