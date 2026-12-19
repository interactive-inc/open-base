import { expect, test } from "vitest"
import { projectOrganizationUnitSnapshot } from "@open-base/core/company/organization/lib/workforce/organization-unit-row.adapter"
import { organizationUnitKinds } from "@open-base/core/company/organization/domain/definitions/organization-unit.definition"

test("遅れて届いた旧版が期間の訂正を上書きしない", () => {
  const unit = {
    periodId: crypto.randomUUID(),
    revision: 1,
    organizationUnitId: crypto.randomUUID(),
    code: "A",
    officialName: "旧名称",
    kind: organizationUnitKinds[0],
    parentOrganizationUnitId: null,
    startsOn: "2026-01-01",
    endsOn: null,
    isVoid: false,
    recordedByActionId: crypto.randomUUID(),
    recordedAt: 1,
  }
  const revised = { ...unit, revision: 2, officialName: "新名称", recordedAt: 2 }
  for (const rows of [
    [unit, revised],
    [revised, unit],
  ]) {
    const snapshot = projectOrganizationUnitSnapshot({ rows, asOf: "2026-02-01", revision: 2 })
    expect(snapshot.units.map((item) => item.officialName)).toEqual(["新名称"])
  }
})
