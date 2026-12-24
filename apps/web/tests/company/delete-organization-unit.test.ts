import { COMPANY_PERMISSION_KEYS } from "@open-base/core/company/workforce/permissions"
import { ValidateOrganizationChangeAdapter } from "@open-base/core/company/organization/infrastructure/adapters/validate-organization-change.adapter"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { createContext } from "@open-base/core/lib/database/create-context"
import { expect, vi, test } from "vitest"
import { DeleteOrganizationUnit } from "@open-base/core/company/organization/application/delete-organization-unit"
import { CompanyOrganizationIdValue } from "@open-base/core/company/kernel/domain/values/company-organization-id.value"
import { WorkforceIdValue } from "@open-base/core/company/kernel/domain/values/workforce-id.value"
import { OrganizationUnitPeriodValue } from "@open-base/core/company/organization/domain/values/organization-unit-period.value"
import { CalendarDateValue } from "@open-base/core/company/kernel/domain/values/calendar-date.value"
import { CompanyValidationError } from "@open-base/core/company/kernel/domain/errors"
import { CompanyActorValue } from "@open-base/core/company/workforce/domain/values/company-actor.value"
import { ReadOrganizationUnits } from "@open-base/core/company/organization/interface/queries/read-organization-units"
import { ReadOrganizationWorkforceSnapshot } from "@open-base/core/company/organization/interface/queries/read-organization-workforce-snapshot"
import { OrganizationWorkforceChangeRepository } from "@open-base/core/company/organization/infrastructure/repositories/organization-workforce-change.repository"
import { testLiteralId } from "@tests/system/system-test-id.test-support"
import { OrganizationUnitSnapshotValue } from "@open-base/core/company/organization/domain/values/organization-unit-snapshot.value"
import { WorkforceMemberValue } from "@open-base/core/company/organization/domain/values/workforce-member.value"
import { EmployeeSnapshotValue } from "@open-base/core/company/workforce/domain/values/employee-snapshot.value"
import { WorkforceScheduleValue } from "@open-base/core/company/workforce/domain/values/workforce-schedule.value"

const AS_OF = CalendarDateValue.restore("2026-10-12")
const UNIT_ID = WorkforceIdValue.restore("organization_unit", testLiteralId("department"))
const EMPLOYEE_ID = WorkforceIdValue.restore("employee", testLiteralId("employee"))
const EMPLOYMENT_ID = WorkforceIdValue.restore("employment", testLiteralId("employment"))
const ACTION_ID = WorkforceIdValue.restore("personnel_action", testLiteralId("prior-action"))

/** I/Oは全てspyで差し替え、実際の期間検証だけを通す。 */
function unexpectedPersistence(): never {
  throw new Error("unexpected persistence")
}

const binding: D1Database = {
  prepare: unexpectedPersistence,
  batch: unexpectedPersistence,
  exec: unexpectedPersistence,
  dump: unexpectedPersistence,
  withSession: unexpectedPersistence,
}

function period(name: string, startsOn: string, endsOn: string | null = null) {
  return {
    periodId: WorkforceIdValue.restore("period", testLiteralId(name)),
    revision: 1,
    startsOn: CalendarDateValue.restore(startsOn),
    endsOn: endsOn === null ? null : CalendarDateValue.restore(endsOn),
    isVoid: false,
    recordedByActionId: ACTION_ID,
    recordedAt: 1,
  }
}

test.each([
  {
    name: "過去の所属",
    hasAssignment: true,
    hasChild: false,
    isCurrent: false,
    startsToday: false,
  },
  {
    name: "過去の子組織",
    hasAssignment: false,
    hasChild: true,
    isCurrent: false,
    startsToday: false,
  },
  { name: "現在の所属", hasAssignment: true, hasChild: false, isCurrent: true, startsToday: false },
  {
    name: "現在の子組織",
    hasAssignment: false,
    hasChild: true,
    isCurrent: true,
    startsToday: false,
  },
  {
    name: "当日開始の期間",
    hasAssignment: false,
    hasChild: false,
    isCurrent: false,
    startsToday: true,
  },
])("組織削除は過去を保ち現在の参照だけ拒否する: $name", async (scenario) => {
  const root = new OrganizationUnitPeriodValue({
    ...period("root-period", "2020-01-01"),
    organizationUnitId: WorkforceIdValue.restore("organization_unit", testLiteralId("root")),
    code: "ROOT",
    officialName: "Root",
    kind: "COMPANY",
    parentOrganizationUnitId: null,
  })
  const unit = new OrganizationUnitPeriodValue({
    ...period("department-period", scenario.startsToday ? AS_OF : "2024-04-01"),
    organizationUnitId: UNIT_ID,
    code: "DEPARTMENT",
    officialName: "Department",
    kind: "DEPARTMENT",
    parentOrganizationUnitId: root.organizationUnitId,
  })
  const child = new OrganizationUnitPeriodValue({
    ...period("child-period", "2024-04-01", scenario.isCurrent ? null : "2025-04-01"),
    organizationUnitId: WorkforceIdValue.restore("organization_unit", testLiteralId("child")),
    code: "CHILD",
    officialName: "Child",
    kind: "TEAM",
    parentOrganizationUnitId: UNIT_ID,
  })
  const snapshot = new OrganizationUnitSnapshotValue({
    revision: 1,
    asOf: AS_OF,
    units: [root, unit, ...(scenario.hasChild ? [child] : [])],
  })
  const member = new WorkforceMemberValue({
    employee: new EmployeeSnapshotValue({
      id: EMPLOYEE_ID,
      officialName: "Employee",
      employeeCode: null,
      email: null,
      phone: null,
    }),
    schedule: new WorkforceScheduleValue({
      employeeId: EMPLOYEE_ID,
      employments: [
        {
          ...period("employment", "2024-04-01"),
          employmentId: EMPLOYMENT_ID,
          employeeId: EMPLOYEE_ID,
        },
      ],
      statuses: [
        {
          ...period("status", "2024-04-01"),
          employmentId: EMPLOYMENT_ID,
          employeeId: EMPLOYEE_ID,
          status: "ACTIVE",
        },
      ],
      assignments: [
        {
          ...period("assignment", "2024-04-01", scenario.isCurrent ? null : "2025-04-01"),
          employmentId: EMPLOYMENT_ID,
          employeeId: EMPLOYEE_ID,
          organizationUnitId: UNIT_ID,
          assignmentType: "PRIMARY",
          positionTitle: null,
          managerEmployeeId: null,
        },
      ],
      responsibilities: [],
    }),
    accountLink: null,
  })
  const company: Context = {
    env: { DB: binding, COMPANY_TIME_ZONE: "Asia/Tokyo" },
    var: {
      ...createContext(binding).var,
      auditContext: {
        requestId: "request",
        clientName: "api",
        clientIp: null,
        externalRequestId: null,
      },
    },
  }
  const organizationWorkforceChangeRepository = new OrganizationWorkforceChangeRepository(company)
  const actor = CompanyActorValue.restore({
    accountId: testLiteralId("actor"),
    employeeId: null,
    organizationIds: [CompanyOrganizationIdValue.DEFAULT],
    capabilities: ["company:read", "company:write"],
    permissions: COMPANY_PERMISSION_KEYS,
  })
  const find = vi
    .spyOn(OrganizationWorkforceChangeRepository.prototype, "find")
    .mockResolvedValue(null)
  const read = vi
    .spyOn(OrganizationWorkforceChangeRepository.prototype, "readSnapshot")
    .mockResolvedValue({ ok: true, snapshot })
  const organization = vi
    .spyOn(ReadOrganizationUnits.prototype, "readSnapshot")
    .mockResolvedValue({ ok: true, snapshot })
  const workforce = vi
    .spyOn(ReadOrganizationWorkforceSnapshot.prototype, "readAllSnapshot")
    .mockResolvedValue({
      ok: true,
      members: scenario.hasAssignment ? [member] : [],
    })
  const append = vi
    .spyOn(OrganizationWorkforceChangeRepository.prototype, "append")
    .mockResolvedValue({
      resultingRevision: 2,
      organizationUnitId: UNIT_ID,
      replayed: false,
    })

  try {
    const deleted = await new DeleteOrganizationUnit(company, {
      validator: new ValidateOrganizationChangeAdapter(company),
      organizationWorkforceChangeRepository,
    }).execute({
      actor,
      operationId: testLiteralId("delete-action"),
      code: "DEPARTMENT",
      expectedOrganizationRevision: 1,
      expectedAsOf: AS_OF,
      now: new Date("2026-10-12T00:00:00Z"),
    })

    if (scenario.isCurrent) {
      expect(deleted).toBeInstanceOf(CompanyValidationError)
      expect(append).not.toHaveBeenCalled()
      return
    }

    expect(deleted).toEqual({ replayed: false })
    expect(append.mock.calls[0]?.[0].unitPeriods[0]).toMatchObject({
      revision: 2,
      startsOn: unit.startsOn,
      endsOn: scenario.startsToday ? null : AS_OF,
      isVoid: scenario.startsToday,
    })
    expect(snapshot.units[1]).toEqual(unit)
  } finally {
    find.mockRestore()
    read.mockRestore()
    organization.mockRestore()
    workforce.mockRestore()
    append.mockRestore()
  }
})
