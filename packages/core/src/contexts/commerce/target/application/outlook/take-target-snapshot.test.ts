import { ApplicationError, ConflictError, NotFoundError } from "@open-base/core/lib/errors"
import {
  fakeWriteEffect,
  repositoryFake,
  unitContext,
} from "@open-base/core/lib/database/context.test-support"
import type { WriteEffect } from "@open-base/core/lib/database/write-effect"
import { TargetSnapshotRepository } from "@open-base/core/commerce/target/infrastructure/repositories/target-snapshot.repository"
import { TargetProbabilityRepository } from "@open-base/core/commerce/target/infrastructure/repositories/target-probability.repository"
import { TargetRepository } from "@open-base/core/commerce/target/infrastructure/repositories/target.repository"
import { expect, test } from "vitest"
import { TakeTargetSnapshot } from "@open-base/core/commerce/target/application/outlook/take-target-snapshot"
import type {
  TargetSalesSource,
  TargetSalesFacts,
} from "@open-base/core/commerce/target/lib/build-target-outlook"
import type { TargetRecord } from "@open-base/core/commerce/target/domain/entities/target.entity"
import type { TargetProbabilityRecord } from "@open-base/core/commerce/target/domain/entities/target-probability.entity"
import type {
  TargetSnapshotEntity,
  TargetSnapshotRecord,
} from "@open-base/core/commerce/target/domain/entities/target-snapshot.entity"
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
const target: TargetRecord = {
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
  created_by: creator,
  status: "active",
}
const probability: TargetProbabilityRecord = {
  id: crypto.randomUUID(),
  expected_revision: 1,
  starts_on: "2027-04-01",
  ends_on: "2027-09-30",
  rates: { lead: 10, qualified: 40, negotiating: 70 },
  action: "revise",
  reason: "Sales plan",
}
const command = {
  id: crypto.randomUUID(),
  target_id: target.id,
  target_revision: 1,
  reason: "Review",
}
const manageable = fakeWriteEffect({ name: "manageable" })
const unchanged = fakeWriteEffect({ name: "unchanged" })
const sales = fakeWriteEffect({ name: "sales" })

function fake(state: {
  target?: TargetRecord
  probability?: TargetProbabilityRecord | null
  replay?: TargetSnapshotRecord
  truncated?: boolean
  snapshots?: TargetSnapshotRecord[]
}) {
  const saved: Array<{
    snapshot: TargetSnapshotEntity
    references: readonly object[]
  }> = []
  const reads: unknown[] = []
  const context = {
    targetRepository: repositoryFake(TargetRepository, {
      latest: async () => ({ revision: 1, record: state.target ?? target }),
      requireManageable: () => manageable,
    }),
    targetProbabilityRepository: repositoryFake(TargetProbabilityRepository, {
      forPeriod: async () =>
        state.probability === null
          ? null
          : { revision: 2, record: state.probability ?? probability },
      requireUnchanged: () => unchanged,
    }),
    targetSnapshotRepository: repositoryFake(TargetSnapshotRepository, {
      replay: async () => state.replay ?? null,
      forTarget: async () => state.snapshots ?? [],
      save: async (snapshot: TargetSnapshotEntity, _key: string, references: readonly object[]) => {
        saved.push({ snapshot, references })
        return { id: snapshot.id, revision: 1 }
      },
    }),
  }
  const facts: TargetSalesFacts<WriteEffect> = {
    opportunities: [
      {
        id: opportunityId,
        revision: 4,
        stage: "negotiating",
        expected_close_on: "2027-08-01",
        amount_yen: 200000,
      },
    ],
    orderedOpportunityIds: new Set(),
    orders: [],
    truncated: state.truncated ?? false,
    guards: [sales],
  }
  const preparation: TargetSalesSource<WriteEffect> = {
    employeeId: creator,
    asOf: "2027-06-15T01:00:00.000Z",
    asOfDate: "2027-06-15",
    readSales: async (period) => {
      reads.push(period)
      return facts
    },
  }
  return { context, preparation, saved, reads }
}

test("写しは読んだ目標、確度、商談と受注の版を指し、変わっていないことを同じバッチで確かめる", async () => {
  const { context, preparation, saved, reads } = fake({})
  expect(
    await new TakeTargetSnapshot(unitContext, { ...context, ...preparation }).execute({
      ...command,
      key: crypto.randomUUID(),
    }),
  ).toEqual({
    id: command.id,
    revision: 1,
  })
  expect(reads).toEqual([{ starts_on: "2027-04-01", ends_on: "2027-09-30" }])
  expect(saved[0]?.references).toEqual([manageable, unchanged, sales])
  const outlook = saved[0]!.snapshot.outlook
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

test("会社全体でない目標、確度の無い期間、管理できない人は商談と受注を読まずに拒否する", async () => {
  const organization = fake({
    target: { ...target, scope: { kind: "organization", organization_id: crypto.randomUUID() } },
  })
  expectFailure(
    await new TakeTargetSnapshot(unitContext, {
      ...organization.context,
      ...organization.preparation,
    }).execute({ ...command, key: crypto.randomUUID() }),
    ConflictError,
    "target_outlook_unattributed",
  )
  const missing = fake({ probability: null })
  expectFailure(
    await new TakeTargetSnapshot(unitContext, {
      ...missing.context,
      ...missing.preparation,
    }).execute({
      ...command,
      key: crypto.randomUUID(),
    }),
    ConflictError,
    "target_probability_unavailable",
  )
  const viewer = crypto.randomUUID()
  const shared = fake({ target: { ...target, visibility: { viewer_ids: [viewer] } } })
  expectFailure(
    await new TakeTargetSnapshot(unitContext, {
      ...shared.context,
      ...shared.preparation,
      employeeId: viewer,
    }).execute({ ...command, key: crypto.randomUUID() }),
    ConflictError,
    "target_manager_required",
  )
  const hidden = fake({})
  expectFailure(
    await new TakeTargetSnapshot(unitContext, {
      ...hidden.context,
      ...hidden.preparation,
      employeeId: crypto.randomUUID(),
    }).execute({ ...command, key: crypto.randomUUID() }),
    NotFoundError,
    "target_unavailable",
  )
  expect([organization, missing, shared, hidden].flatMap((item) => item.reads)).toEqual([])
})

test("上限を超える商談か受注は見通しを出さず、再送は指示が同じときだけ保存済みの写しを返す", async () => {
  const large = fake({ truncated: true })
  expectFailure(
    await new TakeTargetSnapshot(unitContext, {
      ...large.context,
      ...large.preparation,
    }).execute({
      ...command,
      key: crypto.randomUUID(),
    }),
    ConflictError,
    "target_outlook_too_large",
  )
  const first = fake({})
  await new TakeTargetSnapshot(unitContext, {
    ...first.context,
    ...first.preparation,
  }).execute({
    ...command,
    key: crypto.randomUUID(),
  })
  const stored = TargetSnapshotRepository.revisionOf(first.saved[0]!.snapshot)
  const replay = fake({ replay: stored })
  expect(
    await new TakeTargetSnapshot(unitContext, {
      ...replay.context,
      ...replay.preparation,
    }).execute({
      ...command,
      key: crypto.randomUUID(),
    }),
  ).toEqual({
    id: command.id,
    revision: 1,
  })
  expectFailure(
    await new TakeTargetSnapshot(unitContext, {
      ...replay.context,
      ...replay.preparation,
    }).execute({
      ...command,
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
  await new TakeTargetSnapshot(unitContext, {
    ...first.context,
    ...first.preparation,
  }).execute({
    ...command,
    key: crypto.randomUUID(),
  })
  const stored = TargetSnapshotRepository.revisionOf(first.saved[0]!.snapshot)
  const { context, preparation } = fake({ snapshots: [stored] })
  const result = await new ReadTargetOutlook(unitContext, context).execute({
    ...preparation,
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
