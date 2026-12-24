import { AccountIdValue } from "@open-base/core/system/identity/domain/values/account-id.value"
import { createDirectPersonnelAction } from "@/api/http/company/create-direct-personnel-action"
import { ReadEmployeeLifecycle } from "@open-base/core/company/organization/interface/queries/read-employee-lifecycle"
import { FingerprintPersonnelActionService } from "@open-base/core/company/personnel/domain/services/fingerprint-personnel-action.service"
import { expect, test } from "vitest"
import { createCompanyGradeAssignmentTestContext } from "@tests/company/company-grade-assignment.test-support"
import { CompanyChangeValue } from "@open-base/core/company/revision/domain/values/company-change.value"
import { RevisionFixture } from "@open-base/core/company/revision/test/revision-fixture.test-support"
import { CalendarDateValue } from "@open-base/core/company/kernel/domain/values/calendar-date.value"
import { resolvePersonnelActionInput } from "@/api/http/company/resolve-personnel-action-input"
import { CompanyOrganizationIdValue } from "@open-base/core/company/kernel/domain/values/company-organization-id.value"

test("旧役職台帳の撤去後も確認した会社版と発効日の役職を解決し、改名後の再送で変えない", async () => {
  const f = await createCompanyGradeAssignmentTestContext()
  const repository = new RevisionFixture({ database: f.database })
  for (const [index, name, effectiveFrom] of [
    [0, "Coordinator", "2030-01-01"],
    [1, "Lead Coordinator", "2030-07-01"],
  ] as const) {
    const change = CompanyChangeValue.create({
      commandId: `position:revision:${index}`,
      expectedRevision: await f.companyRevision(),
      actorAccountId: f.creator.accountId,
      reason: "Confirmed position",
      recordedAt: index + 1,
      resources: [
        {
          organizationId: CompanyOrganizationIdValue.DEFAULT,
          type: "position",
          id: "position:coordinator",
          revision: index + 1,
          state: "active",
          effectiveFrom: CalendarDateValue.restore(effectiveFrom),
          effectiveTo: null,
          attributes: { code: "COORDINATOR", officialName: name, jobId: null },
        },
      ],
    })
    if (change instanceof Error) {
      throw change
    }
    expect(await repository.write(change)).toMatchObject({ kind: "applied" })
  }
  const latest = await f.companyRevision()
  expect(
    await f.database
      .prepare(
        "SELECT count(*) AS count FROM sqlite_master WHERE type = 'table' AND name = 'company_position_definitions'",
      )
      .first<number>("count"),
  ).toBe(0)
  const action = {
    kind: "position_changed" as const,
    employeeCode: "EMPLOYEE-001",
    eventOn: "2030-08-01",
    departmentCode: "TEAM",
    assignmentType: "primary" as const,
    positionCode: "COORDINATOR",
    changeType: "promotion" as const,
  }
  expect(await resolvePersonnelActionInput(f.context, action, latest - 1)).toMatchObject({
    positionTitle: "Coordinator",
    positionReference: {
      resourceId: "position:coordinator",
      resourceRevision: 1,
      organizationRevision: latest - 1,
      effectiveOn: "2030-08-01",
      code: "COORDINATOR",
    },
  })
  expect(await resolvePersonnelActionInput(f.context, action, latest)).toMatchObject({
    positionTitle: "Lead Coordinator",
  })
  expect(
    await resolvePersonnelActionInput(f.context, { ...action, eventOn: "2030-06-01" }, latest),
  ).toMatchObject({ positionTitle: "Coordinator" })
  expect(await resolvePersonnelActionInput(f.context, action, latest - 1)).toMatchObject({
    positionTitle: "Coordinator",
  })
  expect(
    await resolvePersonnelActionInput(f.context, { ...action, positionCode: "MISSING" }, latest),
  ).toBeInstanceOf(Error)
  expect(await resolvePersonnelActionInput(f.context, action, latest + 1)).toBeInstanceOf(Error)
  const sameName = CompanyChangeValue.create({
    commandId: "position:same-name",
    expectedRevision: latest,
    actorAccountId: f.creator.accountId,
    reason: "Confirm a distinct position with the same display name",
    recordedAt: 3,
    resources: [
      {
        organizationId: CompanyOrganizationIdValue.DEFAULT,
        type: "position",
        id: "position:distinct",
        revision: 1,
        state: "active",
        effectiveFrom: CalendarDateValue.restore("2030-01-01"),
        effectiveTo: null,
        attributes: { code: "DISTINCT", officialName: "Lead Coordinator", jobId: null },
      },
    ],
  })
  if (sameName instanceof Error) {
    throw sameName
  }
  expect(await repository.write(sameName)).toMatchObject({ kind: "applied" })
  const first = await resolvePersonnelActionInput(f.context, action, latest + 1)
  const second = await resolvePersonnelActionInput(
    f.context,
    { ...action, positionCode: "DISTINCT" },
    latest + 1,
  )
  if (first instanceof Error) {
    throw first
  }
  if (second instanceof Error) {
    throw second
  }
  expect(first).toMatchObject({ positionTitle: "Lead Coordinator" })
  expect(second).toMatchObject({ positionTitle: "Lead Coordinator" })
  const fingerprint = (action: typeof first) =>
    new FingerprintPersonnelActionService().fingerprint({
      employee: f.people[0]!.employeeId,
      action,
      expected: { company: latest + 1, employee: 0, organization: null },
    })
  expect(await fingerprint(first)).not.toBe(await fingerprint(second))
  if (first.kind !== "position_changed" || first.positionReference === undefined) {
    throw new Error("Position reference missing")
  }
  const employeeId = f.people[0]!.employeeId
  const revisions = await new ReadEmployeeLifecycle(f.context).loadRevisions(employeeId)
  if (revisions instanceof Error) {
    throw revisions
  }
  const command = {
    session: {
      accountId: new AccountIdValue({ value: f.creator.accountId }).value,
      employeeId,
      hasPermission: () => true,
    },
    employeeId,
    ...first,
    idempotencyKey: "position:confirmed-execution",
    expectedCompanyRevision: latest + 1,
    expectedEmployeeRevision: revisions.employeeRevision,
    expectedOrganizationRevision: revisions.organizationRevision,
    authorizationAssertions: [],
  }
  const applyAction = createDirectPersonnelAction(f.context)
  const before = await f.persisted()
  for (const changed of [
    { ...first, positionTitle: "Forged name" },
    { ...first, positionReference: { ...first.positionReference, resourceId: "position:missing" } },
    { ...first, positionReference: { ...first.positionReference, resourceRevision: 1 } },
    { ...first, positionReference: { ...first.positionReference, code: "DISTINCT" } },
    { ...first, positionReference: { ...first.positionReference, organizationRevision: latest } },
    { ...first, positionReference: { ...first.positionReference, effectiveOn: "2030-06-01" } },
  ]) {
    expect(await applyAction.execute({ ...command, ...changed })).toMatchObject({
      code: "invalid_change",
    })
    expect(await f.persisted()).toEqual(before)
  }
  const applied = await applyAction.execute(command)
  if (applied instanceof Error) {
    throw applied
  }
  expect(applied.replayed).toBe(false)
  expect(await applyAction.execute(command)).toMatchObject({ replayed: true })
  const audit = await f.database
    .prepare(
      "SELECT metadata_json FROM system_audit_events WHERE json_extract(metadata_json, '$.positionReference.resourceId') = ? AND action = 'employee.lifecycle.applied'",
    )
    .bind(first.positionReference.resourceId)
    .first<{ metadata_json: string }>()
  expect(JSON.parse(audit?.metadata_json ?? "null")).toMatchObject({
    positionReference: first.positionReference,
  })
})
