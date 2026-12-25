import { TargetSnapshotTotalsValue } from "@open-base/core/commerce/target/domain/values/target-snapshot-totals.value"
import { expect, test } from "vitest"

test("写しの時点の見通しと今の実績を、写しに残した合計だけで比べる", () => {
  const totals = {
    snapshot_id: crypto.randomUUID(),
    as_of: "2027-06-15T01:00:00.000Z",
    target_revision: 2,
    forecast_yen: 300,
    actual_yen_then: 200,
    projected_yen: 500,
  }
  expect(new TargetSnapshotTotalsValue(totals).compareWith(450)).toEqual({
    ...totals,
    actual_yen_now: 450,
    difference_yen: -50,
  })
})
