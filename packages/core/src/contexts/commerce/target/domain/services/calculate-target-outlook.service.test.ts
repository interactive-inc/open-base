import { ApplicationError, ConflictError } from "@open-base/core/lib/errors"
import { expect, test } from "vitest"
import { CalculateTargetOutlookService } from "@open-base/core/commerce/target/domain/services/calculate-target-outlook.service"
import { TargetOutlookValue } from "@open-base/core/commerce/target/domain/values/target-outlook.value"
import { TargetChangeValue } from "@open-base/core/commerce/target/domain/values/target-change.value"
import { TargetEntity } from "@open-base/core/commerce/target/domain/entities/target.entity"

const ids = Array.from({ length: 6 }, (_, index) => `0000000${index}-0000-4000-8000-000000000000`)
const stageId = crypto.randomUUID()
const lead = { stage_id: stageId, stage_name: "Lead", outcome: "open" as const, rate: 10 }
const qualified = { ...lead, stage_name: "Qualified", rate: 33 }
const negotiating = { ...lead, stage_name: "Negotiating", rate: 70 }
const won = { stage_id: stageId, stage_name: "Won", outcome: "won" as const, rate: 100 }

const targetId = crypto.randomUUID()
const base = {
  target: new TargetEntity({
    version: new TargetChangeValue({
      id: targetId,
      expected_revision: 1,
      title: "First half orders",
      scope: { kind: "company" },
      starts_on: "2027-04-01",
      ends_on: "2027-09-30",
      amount_yen: 1000000,
      owner_id: crypto.randomUUID(),
      objective: null,
      visibility: { viewer_ids: [] },
      action: "amend",
      reason: "Sales plan",
    }),
    createdBy: crypto.randomUUID(),
  }),
  asOf: "2027-06-15T01:00:00.000Z",
  asOfDate: "2027-06-15",
}

function outlookOf(
  opportunities: Parameters<
    CalculateTargetOutlookService["calculateTargetOutlook"]
  >[0]["opportunities"],
) {
  const outlook = new CalculateTargetOutlookService().calculateTargetOutlook({
    ...base,
    opportunities,
  })
  if (outlook instanceof ApplicationError) {
    throw outlook
  }
  return outlook
}

test("実績は受注の商談の金額をそのまま、見込みは進行中の商談の金額に確度を掛けて1円未満を切り捨てて数える", () => {
  const outlook = outlookOf([
    { id: ids[2]!, revision: 3, ...qualified, close_on: "2027-07-01", amount_yen: 1001 },
    { id: ids[4]!, revision: 5, ...won, close_on: "2027-05-10", amount_yen: 400001 },
    { id: ids[1]!, revision: 1, ...negotiating, close_on: "2027-09-30", amount_yen: 300000 },
    { id: ids[3]!, revision: 2, ...lead, close_on: "2027-04-01", amount_yen: null },
    { id: ids[0]!, revision: 2, ...won, close_on: "2027-06-01", amount_yen: null },
  ])
  expect(new TargetOutlookValue(outlook)).toEqual(outlook)
  expect(outlook.target).toEqual({
    id: targetId,
    revision: 2,
    starts_on: "2027-04-01",
    ends_on: "2027-09-30",
    amount_yen: 1000000,
  })
  // 1001 円の 33% は 330.33 円で、330 円に切り捨てる。金額の無い商談は0円で数え、件数を残す。
  expect(outlook.forecast).toMatchObject({ total_yen: 210330, unpriced_count: 1 })
  expect(
    outlook.forecast.lines.map((line) => [
      line.opportunity_id,
      line.opportunity_revision,
      line.weighted_yen,
    ]),
  ).toEqual([
    [ids[1], 1, 210000],
    [ids[2], 3, 330],
    [ids[3], 2, 0],
  ])
  expect(outlook.forecast.lines[1]).toEqual({
    opportunity_id: ids[2],
    opportunity_revision: 3,
    stage_id: stageId,
    stage_name: "Qualified",
    close_on: "2027-07-01",
    amount_yen: 1001,
    rate: 33,
    weighted_yen: 330,
  })
  expect(outlook.actual).toEqual({
    total_yen: 400001,
    unpriced_count: 1,
    lines: [
      {
        opportunity_id: ids[0],
        opportunity_revision: 2,
        close_on: "2027-06-01",
        amount_yen: null,
      },
      {
        opportunity_id: ids[4],
        opportunity_revision: 5,
        close_on: "2027-05-10",
        amount_yen: 400001,
      },
    ],
  })
  expect(outlook).toMatchObject({ projected_yen: 610331, gap_yen: 389669, as_of: base.asOf })
})

test("同じ入力から同じ結果を返し、入力の順序に左右されない", () => {
  const opportunities = [
    { id: ids[2]!, revision: 1, ...lead, close_on: "2027-05-01", amount_yen: 100 },
    { id: ids[1]!, revision: 1, ...won, close_on: "2027-05-01", amount_yen: 200 },
    { id: ids[3]!, revision: 1, ...won, close_on: "2027-05-01", amount_yen: 300 },
    { id: ids[0]!, revision: 1, ...lead, close_on: "2027-05-01", amount_yen: 400 },
  ]
  expect(outlookOf(opportunities)).toEqual(outlookOf([...opportunities].reverse()))
})

test("一つの商談は安全な整数の上限まで計算し、合計が上限を超えれば計算しない", () => {
  const big = Number.MAX_SAFE_INTEGER
  const deal = { revision: 1, ...negotiating, close_on: "2027-05-01", amount_yen: big }
  expect(outlookOf([{ ...deal, id: ids[1]! }]).forecast.lines[0]?.weighted_yen).toBe(
    Number((BigInt(big) * 70n) / 100n),
  )
  const refused = new CalculateTargetOutlookService().calculateTargetOutlook({
    ...base,
    opportunities: [
      { ...deal, ...won, id: ids[1]! },
      { ...deal, ...won, id: ids[2]! },
    ],
  })
  expect(refused).toBeInstanceOf(ConflictError)
  expect(refused).toMatchObject({ code: "target_outlook_overflow" })
})
