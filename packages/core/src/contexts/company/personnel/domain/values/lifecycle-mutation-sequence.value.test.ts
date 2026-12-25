import { expect, test } from "vitest"
import { WorkforceIdValue } from "@open-base/core/company/kernel/domain/values/workforce-id.value"
import { LifecycleMutationSequenceValue } from "@open-base/core/company/personnel/domain/values/lifecycle-mutation-sequence.value"
import type { LifecycleVersionMutation } from "@open-base/core/company/personnel/domain/values/lifecycle-version-mutation.value"

type Assignment = Extract<LifecycleVersionMutation, { periodType: "assignment" }>["after"]

const period = (periodId: string, version: Partial<Assignment>): Assignment => ({
  periodId,
  employmentPeriodId: WorkforceIdValue.restore("employment", "employment:1"),
  employeeId: WorkforceIdValue.restore("employee", "employee:1"),
  organizationUnitId: WorkforceIdValue.restore("organization_unit", "unit:1"),
  departmentCode: "TEAM",
  assignmentType: "primary",
  positionTitle: null,
  managerEmployeeId: null,
  startsOn: "2020-01-01",
  endsOn: null,
  isVoid: false,
  revision: 1,
  recordedByActionId: "action:1",
  recordedAt: 0,
  ...version,
})

test("訂正の訂正で復元する期間は、読んだ順によらず、続いている期間を戻した後に書く", () => {
  const live = [
    period("live", { revision: 4, endsOn: "2022-01-01" }),
    period("live", { revision: 5 }),
    period("live", { revision: 6, endsOn: "2021-01-01" }),
  ]
  const restored = period("restored", { revision: 3, startsOn: "2021-01-01" })
  const mutations: LifecycleVersionMutation[] = [
    {
      periodType: "assignment",
      before: { ...restored, revision: 2, isVoid: true },
      after: restored,
    },
    { periodType: "assignment", before: live[0]!, after: live[1]! },
    { periodType: "assignment", before: live[1]!, after: live[2]! },
  ]
  const written = (order: ReadonlyArray<LifecycleVersionMutation>) =>
    new LifecycleMutationSequenceValue({ mutations: order }).inWriteOrder.map((mutation) => [
      mutation.after.periodId,
      mutation.after.revision,
    ])

  const expected = [
    ["live", 5],
    ["live", 6],
    ["restored", 3],
  ]
  expect(written(mutations)).toEqual(expected)
  expect(written([...mutations.slice(1), ...mutations.slice(0, 1)])).toEqual(expected)
})
