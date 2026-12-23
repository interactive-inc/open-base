import { ApplicationError, ConflictError } from "@open-base/core/lib/errors"
import { expect, test } from "vitest"
import { CalculateTargetOutlookService } from "@open-base/core/commerce/target/domain/services/calculate-target-outlook.service"
import { TargetOutlookValue } from "@open-base/core/commerce/target/domain/values/target-outlook.value"
import { TargetChangeValue } from "@open-base/core/commerce/target/domain/values/target-change.value"
import { TargetEntity } from "@open-base/core/commerce/target/domain/entities/target.entity"
import { TargetProbabilityChangeValue } from "@open-base/core/commerce/target/domain/values/target-probability-change.value"
import { TargetProbabilityEntity } from "@open-base/core/commerce/target/domain/entities/target-probability.entity"

function expectFailure(
  result: unknown,
  kind: new (message: string) => ApplicationError,
  code: string,
) {
  expect(result).toBeInstanceOf(kind)
  expect(result).toMatchObject({ code })
}

const ids = Array.from({ length: 6 }, (_, index) => `0000000${index}-0000-4000-8000-000000000000`)
const target: ConstructorParameters<typeof TargetChangeValue>[0] = {
  id: crypto.randomUUID(),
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
}
const probability: ConstructorParameters<typeof TargetProbabilityChangeValue>[0] = {
  id: crypto.randomUUID(),
  expected_revision: 0,
  starts_on: "2027-04-01",
  ends_on: "2027-09-30",
  rates: { lead: 10, qualified: 33, negotiating: 70 },
  action: "define",
  reason: "Sales plan",
}
const targetOf = (fields: typeof target) =>
  new TargetEntity({ version: new TargetChangeValue(fields), createdBy: crypto.randomUUID() })

const probabilityOf = (fields: typeof probability) =>
  new TargetProbabilityEntity({ version: new TargetProbabilityChangeValue(fields) })

const base = {
  target: targetOf(target),
  probability: probabilityOf(probability),
  asOf: "2027-06-15T01:00:00.000Z",
  asOfDate: "2027-06-15",
}

test("見込みは確度を掛けて1円未満を切り捨て、受注した商談を外し、実績は期間に確定した円の受注を数える", () => {
  const outlook = new CalculateTargetOutlookService().calculateTargetOutlook({
    ...base,
    opportunities: [
      {
        id: ids[2]!,
        revision: 3,
        stage: "qualified",
        expected_close_on: "2027-07-01",
        amount_yen: 1001,
      },
      {
        id: ids[1]!,
        revision: 1,
        stage: "negotiating",
        expected_close_on: "2027-09-30",
        amount_yen: 300000,
      },
      {
        id: ids[3]!,
        revision: 2,
        stage: "lead",
        expected_close_on: "2027-04-01",
        amount_yen: null,
      },
      {
        id: ids[4]!,
        revision: 5,
        stage: "negotiating",
        expected_close_on: "2027-05-01",
        amount_yen: 900000,
      },
      {
        id: ids[5]!,
        revision: 1,
        stage: "lead",
        expected_close_on: "2027-10-01",
        amount_yen: 500000,
      },
    ],
    orderedOpportunityIds: new Set([ids[4]!]),
    orders: [
      {
        id: ids[0]!,
        opportunity_id: ids[4]!,
        currency: "JPY",
        total_minor: 400000,
        confirmed_on: "2027-05-10",
      },
      {
        id: ids[1]!,
        opportunity_id: ids[5]!,
        currency: "USD",
        total_minor: 999,
        confirmed_on: "2027-05-11",
      },
      {
        id: ids[2]!,
        opportunity_id: ids[5]!,
        currency: "JPY",
        total_minor: 7000,
        confirmed_on: "2027-03-31",
      },
    ],
  })
  if (outlook instanceof ApplicationError) {
    throw outlook
  }
  expect(new TargetOutlookValue(outlook)).toEqual(outlook)
  expect(outlook.target).toEqual({
    id: target.id,
    revision: 2,
    starts_on: "2027-04-01",
    ends_on: "2027-09-30",
    amount_yen: 1000000,
  })
  expect(outlook.probability).toEqual({ id: probability.id, revision: 1, rates: probability.rates })
  // 1001 円の 33% は 330.33 円で、330 円に切り捨てる。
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
  expect(outlook.forecast).toMatchObject({ total_yen: 210330, unpriced_count: 1, ordered_count: 1 })
  expect(outlook.actual).toEqual({
    total_yen: 400000,
    other_currency_count: 1,
    orders: [
      {
        order_id: ids[0],
        order_revision: 1,
        opportunity_id: ids[4],
        confirmed_on: "2027-05-10",
        total_yen: 400000,
      },
    ],
  })
  expect(outlook.projected_yen).toBe(610330)
  expect(outlook.gap_yen).toBe(389670)
  expect(outlook.as_of).toBe(base.asOf)
})

test("同じ入力から同じ結果を返し、入力の順序に左右されない", () => {
  const opportunities = [
    {
      id: ids[2]!,
      revision: 1,
      stage: "lead" as const,
      expected_close_on: "2027-05-01",
      amount_yen: 100,
    },
    {
      id: ids[1]!,
      revision: 1,
      stage: "lead" as const,
      expected_close_on: "2027-05-01",
      amount_yen: 200,
    },
  ]
  const input = { ...base, opportunities, orderedOpportunityIds: new Set<string>(), orders: [] }
  expect(new CalculateTargetOutlookService().calculateTargetOutlook(input)).toEqual(
    new CalculateTargetOutlookService().calculateTargetOutlook({
      ...input,
      opportunities: [...opportunities].reverse(),
    }),
  )
})

test("組織と担当者の目標、期間の違う確度、安全な整数を超える額は計算しない", () => {
  const empty = { opportunities: [], orderedOpportunityIds: new Set<string>(), orders: [] }
  expectFailure(
    new CalculateTargetOutlookService().calculateTargetOutlook({
      ...base,
      ...empty,
      target: targetOf({
        ...target,
        scope: { kind: "organization", organization_id: crypto.randomUUID() },
      }),
    }),
    ConflictError,
    "target_outlook_unattributed",
  )
  expectFailure(
    new CalculateTargetOutlookService().calculateTargetOutlook({
      ...base,
      ...empty,
      probability: probabilityOf({ ...probability, ends_on: "2027-12-31" }),
    }),
    ConflictError,
    "target_probability_mismatch",
  )
  const big = Number.MAX_SAFE_INTEGER
  expectFailure(
    new CalculateTargetOutlookService().calculateTargetOutlook({
      ...base,
      ...empty,
      orders: [
        {
          id: ids[0]!,
          opportunity_id: ids[1]!,
          currency: "JPY",
          total_minor: big,
          confirmed_on: "2027-05-01",
        },
        {
          id: ids[1]!,
          opportunity_id: ids[2]!,
          currency: "JPY",
          total_minor: big,
          confirmed_on: "2027-05-01",
        },
      ],
    }),
    ConflictError,
    "target_outlook_overflow",
  )
  const negotiating = new CalculateTargetOutlookService().calculateTargetOutlook({
    ...base,
    ...empty,
    opportunities: [
      {
        id: ids[1]!,
        revision: 1,
        stage: "negotiating",
        expected_close_on: "2027-05-01",
        amount_yen: big,
      },
    ],
  })
  expect(
    !(negotiating instanceof ApplicationError) && negotiating.forecast.lines[0]?.weighted_yen,
  ).toBe(Number((BigInt(big) * 70n) / 100n))
})
