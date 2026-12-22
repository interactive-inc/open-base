import { expect, test } from "vitest"
import { CompareTargetSnapshotService } from "@open-base/core/commerce/target/domain/services/compare-target-snapshot.service"
import type { TargetOutlook } from "@open-base/core/commerce/target/lib/target-outlook-rules"

const outlook: TargetOutlook = {
  target: {
    id: crypto.randomUUID(),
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
}

test("写しの時点の見通しと今の実績を、写しに残した値だけで比べる", () => {
  const id = crypto.randomUUID()
  expect(
    new CompareTargetSnapshotService().compareTargetSnapshot(
      { id, outlook },
      { actual: { ...outlook.actual, total_yen: 450 } },
    ),
  ).toEqual({
    snapshot_id: id,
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
