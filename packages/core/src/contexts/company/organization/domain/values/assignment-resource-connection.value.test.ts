import { expect, test } from "vitest"
import { ResourceRevisionValue } from "@open-base/core/company/revision/domain/values/resource-revision.value"
import type { ResourceRevisionInput } from "@open-base/core/company/revision/domain/values/resource-revision.value"
import { AssignmentResourceConnectionValue } from "@open-base/core/company/organization/domain/values/assignment-resource-connection.value"
import { CalendarDateValue } from "@open-base/core/company/kernel/domain/values/calendar-date.value"
import { restoreOpaqueWorkforceId } from "@open-base/core/company/kernel/lib/opaque-workforce-id"
import type { OrgAssignmentPeriod } from "@open-base/core/company/workforce/lib/workforce-schedule"
import { COMPANY_DEFAULT_ORGANIZATION_ID } from "@open-base/core/company/kernel/lib/company-organization-identity"

function resource(overrides: Partial<ResourceRevisionInput> = {}) {
  const created = ResourceRevisionValue.create({
    organizationId: COMPANY_DEFAULT_ORGANIZATION_ID,
    type: "assignment",
    id: "existing:assignment",
    revision: 1,
    state: "active",
    effectiveFrom: CalendarDateValue.restore("2020-01-01"),
    effectiveTo: null,
    attributes: {
      employeeId: "b4b9edaa-1e08-46d5-b0bc-1798cc369fd1",
      employmentId: "4b97a400-e084-4aa7-9ec9-c3344438b6c8",
      organizationUnitId: "0190005f-0000-7000-8000-2fcb85764fe2",
      assignmentType: "PRIMARY",
      positionTitle: "Staff",
    },
    ...overrides,
  })
  if (created instanceof Error) {
    throw created
  }
  return created
}

function period(overrides: Partial<OrgAssignmentPeriod> = {}): OrgAssignmentPeriod {
  return {
    periodId: restoreOpaqueWorkforceId("period", "legacy:1"),
    revision: 1,
    employeeId: restoreOpaqueWorkforceId("employee", "b4b9edaa-1e08-46d5-b0bc-1798cc369fd1"),
    employmentId: restoreOpaqueWorkforceId("employment", "4b97a400-e084-4aa7-9ec9-c3344438b6c8"),
    organizationUnitId: restoreOpaqueWorkforceId(
      "organization_unit",
      "0190005f-0000-7000-8000-2fcb85764fe2",
    ),
    assignmentType: "PRIMARY",
    positionTitle: "Staff",
    managerEmployeeId: null,
    startsOn: CalendarDateValue.restore("2020-01-01"),
    endsOn: null,
    isVoid: false,
    recordedByActionId: restoreOpaqueWorkforceId("personnel_action", "record:1"),
    recordedAt: 1,
    ...overrides,
  }
}

test("所属内容が同じ隣接期間を統合し、既存IDと全改訂を保持する", () => {
  const history = [
    resource(),
    resource({ revision: 2, effectiveFrom: CalendarDateValue.restore("2025-01-01") }),
  ]
  const connected = AssignmentResourceConnectionValue.create({
    history: history.toReversed(),
    periods: [period()],
  })
  if (connected instanceof Error) {
    throw connected
  }
  expect(connected.head).toBe(history[1]!)
  expect(history.map((entry) => entry.revision)).toEqual([1, 2])
})

test("過去の所属内容の違いを、現在の一致で上書きしない", () => {
  const current = resource({ revision: 2, effectiveFrom: CalendarDateValue.restore("2025-01-01") })
  const changes: ReadonlyArray<ResourceRevisionInput["attributes"]> = [
    { employmentId: "3e6eb832-d676-4481-b703-1265880c377e" },
    { organizationUnitId: "0190005f-0000-7000-8000-c81109c4de10" },
    { assignmentType: "CONCURRENT" },
    { positionTitle: "Manager" },
  ]
  for (const changed of changes) {
    const history = [resource({ attributes: { ...resource().attributes, ...changed } }), current]
    expect(
      AssignmentResourceConnectionValue.create({ history, periods: [period()] }),
    ).toBeInstanceOf(Error)
  }
})

test("同じ公開所属内の異動と役職変更を、対応する各期間と照合する", () => {
  const history = [
    resource(),
    resource({
      revision: 2,
      effectiveFrom: CalendarDateValue.restore("2025-01-01"),
      attributes: {
        ...resource().attributes,
        organizationUnitId: "0190005f-0000-7000-8000-c81109c4de10",
        positionTitle: "Manager",
      },
    }),
  ]
  const periods = [
    period({ endsOn: CalendarDateValue.restore("2025-01-01") }),
    period({
      periodId: restoreOpaqueWorkforceId("period", "legacy:2"),
      startsOn: CalendarDateValue.restore("2025-01-01"),
      organizationUnitId: restoreOpaqueWorkforceId(
        "organization_unit",
        "0190005f-0000-7000-8000-c81109c4de10",
      ),
      positionTitle: "Manager",
    }),
  ]
  expect(
    AssignmentResourceConnectionValue.create({ history, periods: periods.toReversed() }),
  ).not.toBeInstanceOf(Error)
})

test("過去の開始日・空白・将来終了の相違を補完しない", () => {
  for (const periods of [
    [period({ startsOn: CalendarDateValue.restore("2021-01-01") })],
    [period({ endsOn: CalendarDateValue.restore("2030-01-01") })],
    [
      period({ endsOn: CalendarDateValue.restore("2024-01-01") }),
      period({
        periodId: restoreOpaqueWorkforceId("period", "legacy:2"),
        startsOn: CalendarDateValue.restore("2025-01-01"),
      }),
    ],
  ]) {
    expect(
      AssignmentResourceConnectionValue.create({ history: [resource()], periods }),
    ).toBeInstanceOf(Error)
  }
})

test("将来の取消を期間の終端として扱い、取消前の所属を保全する", () => {
  const history = [
    resource(),
    resource({
      revision: 2,
      state: "void",
      effectiveFrom: CalendarDateValue.restore("2030-01-01"),
    }),
  ]
  expect(
    AssignmentResourceConnectionValue.create({
      history,
      periods: [period({ endsOn: CalendarDateValue.restore("2030-01-01") })],
    }),
  ).not.toBeInstanceOf(Error)
  expect(AssignmentResourceConnectionValue.create({ history, periods: [period()] })).toBeInstanceOf(
    Error,
  )
})

test("履歴欠落・別従業員・重複ID・期間重複を拒否する", () => {
  expect(
    AssignmentResourceConnectionValue.create({
      history: [resource({ revision: 2 })],
      periods: [period()],
    }),
  ).toBeInstanceOf(Error)
  for (const periods of [
    [],
    [period(), period()],
    [period({ employeeId: restoreOpaqueWorkforceId("employee", "employee:2") })],
    [
      period(),
      period({
        periodId: restoreOpaqueWorkforceId("period", "legacy:2"),
        startsOn: CalendarDateValue.restore("2025-01-01"),
      }),
    ],
  ]) {
    expect(
      AssignmentResourceConnectionValue.create({ history: [resource()], periods }),
    ).toBeInstanceOf(Error)
  }
})
