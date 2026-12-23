import { ApplicationError, ConflictError } from "@open-base/core/lib/errors"
import { TargetSnapshotRepository } from "@open-base/core/commerce/target/infrastructure/repositories/target-snapshot.repository"
import { expect, test } from "vitest"
import { TargetSnapshotEntity } from "@open-base/core/commerce/target/domain/entities/target-snapshot.entity"
import type { TargetOutlook } from "@open-base/core/commerce/target/lib/target-outlook-rules"
import { TargetSnapshotRequestValue } from "@open-base/core/commerce/target/domain/values/target-snapshot-request.value"
import type { TargetRepository } from "@open-base/core/commerce/target/infrastructure/repositories/target.repository"

function expectFailure(
  result: unknown,
  kind: new (message: string) => ApplicationError,
  code: string,
) {
  expect(result).toBeInstanceOf(kind)
  expect(result).toMatchObject({ code })
}

const creator = crypto.randomUUID()
const record: ReturnType<typeof TargetRepository.revisionOf> = {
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
  created_by: creator,
  status: "active",
}
const outlook: TargetOutlook = {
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
}
const command = {
  id: crypto.randomUUID(),
  target_id: record.id,
  target_revision: 1,
  reason: "Review",
}

test("写しは有効な目標を管理できる人が最新の版を指定したときだけ取れる", () => {
  const target = { revision: 1, record }
  const taken = TargetSnapshotEntity.take(new TargetSnapshotRequestValue(command), {
    employeeId: creator,
    target,
    outlook,
  })
  if (taken instanceof ApplicationError) {
    throw taken
  }
  expect(TargetSnapshotRepository.revisionOf(taken)).toMatchObject({
    expected_revision: 0,
    taken_by: creator,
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
      target: { revision: 1, record: { ...record, status: "cancelled" } },
      outlook,
    }),
    ConflictError,
    "target_cancelled",
  )
})
