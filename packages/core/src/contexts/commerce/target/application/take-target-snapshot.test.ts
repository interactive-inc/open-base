import { ApplicationError, ConflictError } from "@open-base/core/lib/errors"
import { repositoryFake, unitContext } from "@open-base/core/lib/database/context.test-support"
import { TargetOutlookAdapter } from "@open-base/core/commerce/target/infrastructure/adapters/target-outlook.adapter"
import { TargetSnapshotRepository } from "@open-base/core/commerce/target/infrastructure/repositories/target-snapshot.repository"
import { CalculateTargetOutlookService } from "@open-base/core/commerce/target/domain/services/calculate-target-outlook.service"
import { expect, test } from "vitest"
import { TakeTargetSnapshot } from "@open-base/core/commerce/target/application/take-target-snapshot"
import { TargetChangeValue } from "@open-base/core/commerce/target/domain/values/target-change.value"
import { TargetEntity } from "@open-base/core/commerce/target/domain/entities/target.entity"
import { TargetSnapshotTotalsValue } from "@open-base/core/commerce/target/domain/values/target-snapshot-totals.value"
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
const stage = { stage_id: crypto.randomUUID(), stage_name: "Negotiating", rate: 70 }
const wonId = crypto.randomUUID()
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
  organizationUnits: [{ id: crypto.randomUUID(), parentId: null }],
}

/** 進行中の商談を一つ見込み、受注の商談を一つ実績に数えた見通し。 */
function outlookOf() {
  const outlook = new CalculateTargetOutlookService().calculateTargetOutlook({
    target,
    asOf: reader.asOf,
    asOfDate: reader.asOfDate,
    opportunities: [
      {
        id: opportunityId,
        revision: 4,
        ...stage,
        outcome: "open",
        close_on: "2027-08-01",
        amount_yen: 200000,
      },
      {
        id: wonId,
        revision: 2,
        stage_id: crypto.randomUUID(),
        stage_name: "Won",
        rate: 100,
        outcome: "won",
        close_on: "2027-06-01",
        amount_yen: 50000,
      },
    ],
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
  totals?: TargetSnapshotTotalsValue[]
}) {
  const saved: TargetSnapshotEntity[] = []
  const reads: unknown[] = []
  const context = {
    targetSnapshotRepository: repositoryFake(TargetSnapshotRepository, {
      replay: async () => state.replay ?? null,
      totalsFor: async () => state.totals ?? [],
      save: async (snapshot: TargetSnapshotEntity) => {
        saved.push(snapshot)
        return { id: snapshot.id, revision: 1 }
      },
    }),
    targetOutlookAdapter: repositoryFake(TargetOutlookAdapter, {
      execute: async (props) => {
        reads.push(props)
        return state.built ?? { target, outlook: outlookOf() }
      },
    }),
  }
  return { context, saved, reads }
}

test("写しは読んだ目標と商談の版を指し、段階の名前と確度を残す", async () => {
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
  expect(outlook.forecast.lines).toEqual([
    {
      opportunity_id: opportunityId,
      opportunity_revision: 4,
      ...stage,
      close_on: "2027-08-01",
      amount_yen: 200000,
      weighted_yen: 140000,
    },
  ])
  expect(outlook.actual.lines).toEqual([
    {
      opportunity_id: wonId,
      opportunity_revision: 2,
      close_on: "2027-06-01",
      amount_yen: 50000,
    },
  ])
})

test("見通しを組み立てられなければ、その理由を返して保存しない", async () => {
  const refused = fake({ built: new ConflictError("target_outlook_overflow") })
  expectFailure(
    await new TakeTargetSnapshot(unitContext, refused.context).execute({
      ...command,
      ...reader,
      key: crypto.randomUUID(),
    }),
    ConflictError,
    "target_outlook_overflow",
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
  const totals = {
    snapshot_id: command.id,
    as_of: reader.asOf,
    target_revision: 1,
    forecast_yen: 140000,
    actual_yen_then: 0,
    projected_yen: 140000,
  }
  const { context } = fake({ totals: [new TargetSnapshotTotalsValue(totals)] })
  const result = await new ReadTargetOutlook(unitContext, context).execute({
    ...reader,
    targetId: target.id,
  })
  if (result instanceof ApplicationError) {
    throw result
  }
  expect(result.outlook.projected_yen).toBe(190000)
  expect(result.comparisons).toEqual([{ ...totals, actual_yen_now: 50000, difference_yen: -90000 }])
})
