import { ApplicationError, ConflictError } from "@open-base/core/lib/errors"
import { repositoryFake, unitContext } from "@open-base/core/lib/database/context.test-support"
import { TargetOutlookAdapter } from "@open-base/core/commerce/target/infrastructure/adapters/target-outlook.adapter"
import { TargetSnapshotRepository } from "@open-base/core/commerce/target/infrastructure/repositories/target-snapshot.repository"
import { CalculateTargetOutlookService } from "@open-base/core/commerce/target/domain/services/calculate-target-outlook.service"
import { expect, test } from "vitest"
import { TakeTargetSnapshot } from "@open-base/core/commerce/target/application/take-target-snapshot"
import { TargetChangeValue } from "@open-base/core/commerce/target/domain/values/target-change.value"
import { TargetProbabilityChangeValue } from "@open-base/core/commerce/target/domain/values/target-probability-change.value"
import { TargetEntity } from "@open-base/core/commerce/target/domain/entities/target.entity"
import { TargetProbabilityEntity } from "@open-base/core/commerce/target/domain/entities/target-probability.entity"
import type { TargetSnapshotEntity } from "@open-base/core/commerce/target/domain/entities/target-snapshot.entity"
import { ReadTargetOutlook } from "@open-base/core/commerce/target/interface/queries/read-target-outlook"

function expectFailure(
  result: unknown,
  kind: new (message: string) => ApplicationError,
  code: string,
) {
  expect(result).toBeInstanceOf(kind)
  expect(result).toMatchObject({ code })
}

const creator = crypto.randomUUID()
const opportunityId = crypto.randomUUID()
const target = new TargetEntity({
  version: new TargetChangeValue({
    id: crypto.randomUUID(),
    expected_revision: 0,
    title: "First half orders",
    scope: { kind: "company" },
    starts_on: "2027-04-01",
    ends_on: "2027-09-30",
    amount_yen: 1000000,
    owner_id: crypto.randomUUID(),
    objective: null,
    visibility: { viewer_ids: [] },
    action: "register",
    reason: "Sales plan",
  }),
  createdBy: creator,
})
const probability = new TargetProbabilityEntity({
  version: new TargetProbabilityChangeValue({
    id: crypto.randomUUID(),
    expected_revision: 1,
    starts_on: "2027-04-01",
    ends_on: "2027-09-30",
    rates: { lead: 10, qualified: 40, negotiating: 70 },
    action: "revise",
    reason: "Sales plan",
  }),
})
const command = {
  id: crypto.randomUUID(),
  target_id: target.id,
  target_revision: 1,
  reason: "Review",
}

const reader = {
  employeeId: creator,
  asOf: "2027-06-15T01:00:00.000Z",
  asOfDate: "2027-06-15",
  timeZone: "Asia/Tokyo",
  canReadSales: true,
}

const built = { target, probability }

/** 商談一つを見込む見通し。 */
function outlookOf() {
  const outlook = new CalculateTargetOutlookService().calculateTargetOutlook({
    ...built,
    asOf: reader.asOf,
    asOfDate: reader.asOfDate,
    opportunities: [
      {
        id: opportunityId,
        revision: 4,
        stage: "negotiating",
        expected_close_on: "2027-08-01",
        amount_yen: 200000,
      },
    ],
    orderedOpportunityIds: new Set<string>(),
    orders: [],
  })
  if (outlook instanceof ApplicationError) {
    throw outlook
  }
  return outlook
}

type Built = Awaited<ReturnType<TargetOutlookAdapter["execute"]>>

function fake(state: {
  built?: Built
  replay?: TargetSnapshotEntity
  snapshots?: TargetSnapshotEntity[]
}) {
  const saved: TargetSnapshotEntity[] = []
  const reads: unknown[] = []
  const context = {
    targetSnapshotRepository: repositoryFake(TargetSnapshotRepository, {
      replay: async () => state.replay ?? null,
      forTarget: async () => state.snapshots ?? [],
      save: async (snapshot: TargetSnapshotEntity) => {
        saved.push(snapshot)
        return { id: snapshot.id, revision: 1 }
      },
    }),
    targetOutlookAdapter: repositoryFake(TargetOutlookAdapter, {
      execute: async (props) => {
        reads.push(props)
        return state.built ?? { ...built, outlook: outlookOf() }
      },
    }),
  }
  return { context, saved, reads }
}

test("写しは読んだ目標、確度、商談と受注の版を指す", async () => {
  const { context, saved, reads } = fake({})
  expect(
    await new TakeTargetSnapshot(unitContext, context).execute({
      ...command,
      ...reader,
      key: crypto.randomUUID(),
    }),
  ).toEqual({
    id: command.id,
    revision: 1,
  })
  expect(reads).toEqual([{ ...reader, targetId: target.id, access: "manage" }])
  const outlook = saved[0]!.outlook
  expect(outlook.probability.revision).toBe(2)
  expect(outlook.forecast.lines).toEqual([
    {
      opportunity_id: opportunityId,
      opportunity_revision: 4,
      stage: "negotiating",
      expected_close_on: "2027-08-01",
      amount_yen: 200000,
      rate: 70,
      weighted_yen: 140000,
    },
  ])
})

test("見通しを組み立てられなければ、その理由を返して保存しない", async () => {
  const refused = fake({ built: new ConflictError("target_outlook_too_large") })
  expectFailure(
    await new TakeTargetSnapshot(unitContext, refused.context).execute({
      ...command,
      ...reader,
      key: crypto.randomUUID(),
    }),
    ConflictError,
    "target_outlook_too_large",
  )
  expect(refused.saved).toEqual([])
})

test("再送は見通しを読まず、指示が同じときだけ保存済みの写しを返す", async () => {
  const first = fake({})
  await new TakeTargetSnapshot(unitContext, first.context).execute({
    ...command,
    ...reader,
    key: crypto.randomUUID(),
  })
  const stored = first.saved[0]!
  const replay = fake({ replay: stored })
  expect(
    await new TakeTargetSnapshot(unitContext, replay.context).execute({
      ...command,
      ...reader,
      key: crypto.randomUUID(),
    }),
  ).toEqual({
    id: command.id,
    revision: 1,
  })
  expectFailure(
    await new TakeTargetSnapshot(unitContext, replay.context).execute({
      ...command,
      ...reader,
      reason: "Other",
      key: crypto.randomUUID(),
    }),
    ConflictError,
    "idempotency_key_reused",
  )
  expect(replay.reads).toEqual([])
})

test("見通しを読むと、取った写しを今の実績と比べて返す", async () => {
  const first = fake({})
  await new TakeTargetSnapshot(unitContext, first.context).execute({
    ...command,
    ...reader,
    key: crypto.randomUUID(),
  })
  const stored = first.saved[0]!
  const { context } = fake({ snapshots: [stored] })
  const result = await new ReadTargetOutlook(unitContext, context).execute({
    ...reader,
    targetId: target.id,
  })
  if (result instanceof ApplicationError) {
    throw result
  }
  expect(result.outlook.projected_yen).toBe(140000)
  expect(result.comparisons).toEqual([
    expect.objectContaining({
      snapshot_id: command.id,
      projected_yen: 140000,
      actual_yen_now: 0,
      difference_yen: -140000,
    }),
  ])
})
