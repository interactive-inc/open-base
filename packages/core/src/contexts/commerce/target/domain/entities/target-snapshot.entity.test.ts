import { ApplicationError, ConflictError } from "@open-base/core/lib/errors"
import { expect, test } from "vitest"
import { TargetSnapshotEntity } from "@open-base/core/commerce/target/domain/entities/target-snapshot.entity"
import { TargetOutlookValue } from "@open-base/core/commerce/target/domain/values/target-outlook.value"
import { TargetSnapshotRequestValue } from "@open-base/core/commerce/target/domain/values/target-snapshot-request.value"
import { TargetChangeValue } from "@open-base/core/commerce/target/domain/values/target-change.value"
import { TargetEntity } from "@open-base/core/commerce/target/domain/entities/target.entity"

function expectFailure(
  result: unknown,
  kind: new (message: string) => ApplicationError,
  code: string,
) {
  expect(result).toBeInstanceOf(kind)
  expect(result).toMatchObject({ code })
}

const creator = crypto.randomUUID()
const record: ConstructorParameters<typeof TargetChangeValue>[0] = {
  id: crypto.randomUUID(),
  expected_revision: 0,
  title: "First half orders",
  scope: { kind: "company" },
  starts_on: "2027-04-01",
  ends_on: "2027-09-30",
  amount_yen: 1000,
  owner_id: crypto.randomUUID(),
  objective: null,
  visibility: { viewer_ids: [] },
  action: "register",
  reason: "Sales plan",
}
const outlook = new TargetOutlookValue({
  target: {
    id: record.id,
    revision: 1,
    starts_on: "2027-04-01",
    ends_on: "2027-09-30",
    amount_yen: 1000,
  },
  probability: {
    id: crypto.randomUUID(),
    revision: 1,
    rates: { lead: 10, qualified: 40, negotiating: 70 },
  },
  as_of: "2027-06-15T01:00:00.000Z",
  as_of_date: "2027-06-15",
  forecast: { total_yen: 0, unpriced_count: 0, ordered_count: 0, lines: [] },
  actual: { total_yen: 0, other_currency_count: 0, orders: [] },
  projected_yen: 0,
  gap_yen: 1000,
})
const command = {
  id: crypto.randomUUID(),
  target_id: record.id,
  target_revision: 1,
  reason: "Review",
}

test("写しは有効な目標を管理できる人が最新の版を指定したときだけ取れる", () => {
  const target = new TargetEntity({
    version: new TargetChangeValue(record),
    createdBy: creator,
  })
  const taken = TargetSnapshotEntity.take(new TargetSnapshotRequestValue(command), {
    employeeId: creator,
    target,
    outlook,
  })
  if (taken instanceof ApplicationError) {
    throw taken
  }
  expect(taken).toMatchObject({
    revision: 1,
    takenBy: creator,
    outlook,
  })
  expectFailure(
    TargetSnapshotEntity.take(new TargetSnapshotRequestValue(command), {
      employeeId: crypto.randomUUID(),
      target,
      outlook,
    }),
    ConflictError,
    "target_manager_required",
  )
  expectFailure(
    TargetSnapshotEntity.take(new TargetSnapshotRequestValue({ ...command, target_revision: 2 }), {
      employeeId: creator,
      target,
      outlook,
    }),
    ConflictError,
    "target_revision_conflict",
  )
  expectFailure(
    TargetSnapshotEntity.take(new TargetSnapshotRequestValue(command), {
      employeeId: creator,
      target: new TargetEntity({
        version: new TargetChangeValue({ ...record, action: "cancel" }),
        createdBy: creator,
      }),
      outlook,
    }),
    ConflictError,
    "target_cancelled",
  )
})

test("写しの時点の見通しと今の実績を、写しに残した値だけで比べる", () => {
  const outlook = new TargetOutlookValue({
    target: {
      id: record.id,
      revision: 2,
      starts_on: "2027-04-01",
      ends_on: "2027-09-30",
      amount_yen: 1000,
    },
    probability: {
      id: crypto.randomUUID(),
      revision: 1,
      rates: { lead: 10, qualified: 40, negotiating: 70 },
    },
    as_of: "2027-06-15T01:00:00.000Z",
    as_of_date: "2027-06-15",
    forecast: { total_yen: 300, unpriced_count: 0, ordered_count: 0, lines: [] },
    actual: { total_yen: 200, other_currency_count: 0, orders: [] },
    projected_yen: 500,
    gap_yen: 500,
  })

  const snapshot = new TargetSnapshotEntity({
    request: new TargetSnapshotRequestValue({ ...command, target_revision: 2 }),
    takenBy: creator,
    outlook,
  })
  expect(snapshot.compareWith({ actual: { ...outlook.actual, total_yen: 450 } })).toEqual({
    snapshot_id: command.id,
    as_of: outlook.as_of,
    target_revision: 2,
    probability_revision: 1,
    forecast_yen: 300,
    actual_yen_then: 200,
    projected_yen: 500,
    actual_yen_now: 450,
    difference_yen: -50,
  })
})
