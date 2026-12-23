import { ConflictError } from "@open-base/core/lib/errors"
import type { TargetOutlook } from "@open-base/core/commerce/target/lib/target-outlook-rules"
import type { TargetChangeValue } from "@open-base/core/commerce/target/domain/values/target-change.value"

/** 見込みに数える商談の最新の版。商談の公開の照会で読む。 */
type OutlookOpportunity = Readonly<{
  id: string
  revision: number
  stage: (typeof TargetChangeValue.FORECAST_STAGES)[number]
  expected_close_on: string
  amount_yen: number | null
}>

/** 確定して取り消していない受注。`confirmed_on` は確定した時刻の会社の日付で、会社のタイムゾーンで求める。 */
type OutlookOrder = Readonly<{
  id: string
  opportunity_id: string
  currency: string
  total_minor: number
  confirmed_on: string
}>

/** 見通しを計算する目標の内容。 */
type OutlookTarget = Readonly<{
  id: string
  scope:
    | { kind: "company" }
    | { kind: "organization"; organization_id: string }
    | { kind: "employee"; employee_id: string }
  starts_on: string
  ends_on: string
  amount_yen: number
}>

/** 見通しの計算に使う確度の内容。 */
type OutlookProbability = Readonly<{
  id: string
  starts_on: string
  ends_on: string
  rates: { lead: number; qualified: number; negotiating: number }
}>

type TargetOutlookInput = Readonly<{
  target: Readonly<{ revision: number; record: OutlookTarget }>
  probability: Readonly<{ revision: number; record: OutlookProbability }>
  asOf: string
  asOfDate: string
  opportunities: readonly OutlookOpportunity[]
  /** 確定して取り消していない受注を持つ商談。 */
  orderedOpportunityIds: ReadonlySet<string>
  orders: readonly OutlookOrder[]
}>

export class CalculateTargetOutlookService {
  private static readonly safe = (value: bigint) =>
    value <= BigInt(Number.MAX_SAFE_INTEGER) && value >= -BigInt(Number.MAX_SAFE_INTEGER)

  /**
   * 期間の達成の見通しを計算する。見込みは、成約予定日が期間に入り、確定した受注を持たない商談の金額に、段階ごとの確度を
   * 掛けて1円未満を切り捨てた額の合計。実績は、期間の日に確定した円の受注の合意した総額の合計。商談と受注に担当が無いため、
   * 会社全体の目標だけを計算し、組織と担当者の目標は計算しない。
   */
  calculateTargetOutlook(input: TargetOutlookInput): TargetOutlook | ConflictError {
    const target = input.target.record
    const probability = input.probability.record

    if (target.scope.kind !== "company") {
      return new ConflictError("target_outlook_unattributed")
    }

    if (probability.starts_on !== target.starts_on || probability.ends_on !== target.ends_on) {
      return new ConflictError("target_probability_mismatch")
    }

    const within = (day: string) => target.starts_on <= day && day <= target.ends_on

    const candidates = input.opportunities.filter((item) => within(item.expected_close_on))
    const open = candidates.filter((item) => !input.orderedOpportunityIds.has(item.id))

    const lines = [...open]
      .sort((left, right) => (left.id < right.id ? -1 : left.id > right.id ? 1 : 0))
      .map((item) => {
        const rate = probability.rates[item.stage]

        const weighted =
          item.amount_yen === null ? 0n : (BigInt(item.amount_yen) * BigInt(rate)) / 100n

        return {
          opportunity_id: item.id,
          opportunity_revision: item.revision,
          stage: item.stage,
          expected_close_on: item.expected_close_on,
          amount_yen: item.amount_yen,
          rate,
          weighted_yen: Number(weighted),
        }
      })

    const forecast = lines.reduce((sum, line) => sum + BigInt(line.weighted_yen), 0n)

    const confirmed = input.orders.filter((order) => within(order.confirmed_on))

    const counted = confirmed
      .filter((order) => order.currency === "JPY")
      .sort((left, right) => (left.id < right.id ? -1 : left.id > right.id ? 1 : 0))

    const actual = counted.reduce((sum, order) => sum + BigInt(order.total_minor), 0n)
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

    return {
      target: {
        id: target.id,
        revision: input.target.revision,
        starts_on: target.starts_on,
        ends_on: target.ends_on,
        amount_yen: target.amount_yen,
      },
      probability: {
        id: probability.id,
        revision: input.probability.revision,
        rates: probability.rates,
      },
      as_of: input.asOf,
      as_of_date: input.asOfDate,
      forecast: {
        total_yen: Number(forecast),
        unpriced_count: lines.filter((line) => line.amount_yen === null).length,
        ordered_count: candidates.length - open.length,
        lines,
      },
      actual: {
        total_yen: Number(actual),
        other_currency_count: confirmed.length - counted.length,
        orders: counted.map((order) => ({
          order_id: order.id,
          order_revision: 1 as const,
          opportunity_id: order.opportunity_id,
          confirmed_on: order.confirmed_on,
          total_yen: order.total_minor,
        })),
      },
      projected_yen: Number(projected),
      gap_yen: Number(gap),
    }
  }
}
