import { CompanyChangeRepository } from "@open-base/core/company/change/infrastructure/repositories/company-change.repository"
import { unitContext } from "@open-base/core/lib/database/context.test-support"
import { expect, test } from "vitest"
import { ApplyOrganizationChange } from "@open-base/core/company/change/application/apply-organization-change"
import { CalendarDateValue } from "@open-base/core/company/kernel/domain/values/calendar-date.value"
import { CompanyActorValue } from "@open-base/core/company/workforce/domain/values/company-actor.value"
import { CompanyOrganizationIdValue } from "@open-base/core/company/kernel/domain/values/company-organization-id.value"
import type { CompanyResourceDraft } from "@open-base/core/company/revision/domain/values/company-resource-draft.value"

const actor = CompanyActorValue.restore({
  accountId: "c0975461-26d2-43a1-86d2-124bd000d9c9",
  employeeId: "b4b9edaa-1e08-46d5-b0bc-1798cc369fd1",
  organizationIds: [CompanyOrganizationIdValue.DEFAULT],
  capabilities: ["company:write"],
  permissions: ["org:write"],
})

/** 保存と、取り消した記録に触れるかの照会を差し替えた保存先。 */
function createRepository(save: CompanyChangeRepository["save"], restoresVoided = false) {
  const repository = new CompanyChangeRepository(unitContext)
  repository.save = save
  repository.restoresVoided = async () => restoresVoided
  return repository
}

test("ApplyOrganizationChangeは永続化経路の例外をunavailableへ閉じる", async () => {
  let writeAttempts = 0
  const applyOrganizationChange = new ApplyOrganizationChange(unitContext, {
    companyChangeRepository: createRepository(async () => {
      writeAttempts += 1
      throw new Error("write unavailable")
    }),
  })
  const result = await applyOrganizationChange.execute({
    actor,
    commandId: "command:1",
    expectedRevision: 0,
    reason: "create root organization",
    recordedAt: 1,
    resources: [
      {
        organizationId: CompanyOrganizationIdValue.DEFAULT,
        type: "organization-unit",
        id: "organization-unit-period:root",
        revision: 1,
        state: "active",
        effectiveFrom: CalendarDateValue.restore("2026-01-01"),
        effectiveTo: null,
        attributes: {
          organizationUnitId: "organization-unit:root",
          code: "ROOT",
          officialName: "Company",
          kind: "COMPANY",
          parentOrganizationUnitId: null,
        },
      },
    ],
  })

  expect(result).toMatchObject({ kind: "unavailable", cause: { message: "write unavailable" } })
  expect(writeAttempts).toBe(1)
})

test("限定資格は人物を変更できるが法人資源との混在は再送でも拒否する", async () => {
  const workforceActor = CompanyActorValue.restore({
    accountId: "76e2eea1-f607-4020-90cf-7433ebf4d242",
    employeeId: null,
    organizationIds: [CompanyOrganizationIdValue.DEFAULT],
    capabilities: ["company:workforce:update"],
  })
  let writeAttempts = 0
  const command = new ApplyOrganizationChange(unitContext, {
    companyChangeRepository: createRepository(async () => {
      writeAttempts += 1
      return { kind: "applied", organizationRevision: 1, replayed: false }
    }),
  })
  const person = {
    organizationId: CompanyOrganizationIdValue.DEFAULT,
    type: "person" as const,
    id: "person:one",
    revision: 2,
    state: "active" as const,
    effectiveFrom: CalendarDateValue.restore("2026-01-01"),
    effectiveTo: null,
    attributes: { officialName: "職員" },
  }
  const change = {
    actor: workforceActor,
    commandId: "command:workforce",
    expectedRevision: 0,
    reason: "氏名を確認した",
    recordedAt: 1,
    resources: [person],
  }

  expect(await command.execute(change)).toMatchObject({ kind: "applied" })
  expect(writeAttempts).toBe(1)

  expect(
    await command.execute({ ...change, resources: [{ ...person, revision: 1 }] }),
  ).toMatchObject({ kind: "forbidden" })
  expect(
    await command.execute({ ...change, resources: [{ ...person, revision: 3, state: "void" }] }),
  ).toMatchObject({ kind: "forbidden" })
  expect(
    await command.execute({
      ...change,
      resources: [
        {
          ...person,
          type: "account-employee-link",
          id: "account-link:one",
          attributes: {
            accountId: "f3b9abc8-e975-4769-98eb-ffca70786ee5",
            employeeId: "9e174baf-3240-4253-9cba-16bc3e431cca",
          },
        },
      ],
    }),
  ).toMatchObject({ kind: "forbidden" })

  const mixed = {
    ...change,
    resources: [
      person,
      {
        organizationId: CompanyOrganizationIdValue.DEFAULT,
        type: "legal-entity" as const,
        id: "legal-entity:one",
        revision: 1,
        state: "active" as const,
        effectiveFrom: CalendarDateValue.restore("2026-01-01"),
        effectiveTo: null,
        attributes: {
          officialName: "会社",
          jurisdictionCountryCode: "JP",
          registrationNumber: null,
          defaultCurrencyCode: "JPY",
        },
      },
    ],
  }
  expect(await command.execute(mixed)).toMatchObject({ kind: "forbidden" })
  expect(writeAttempts).toBe(1)
})

test("限定人事資格は根拠と訂正元を持つ雇用期間の取消・代替だけを確定できる", async () => {
  const workforceActor = CompanyActorValue.restore({
    accountId: "76e2eea1-f607-4020-90cf-7433ebf4d242",
    employeeId: null,
    organizationIds: [CompanyOrganizationIdValue.DEFAULT],
    capabilities: ["company:workforce:update"],
  })
  let writeAttempts = 0
  const command = new ApplyOrganizationChange(unitContext, {
    companyChangeRepository: createRepository(async () => {
      writeAttempts += 1
      return { kind: "applied", organizationRevision: 2, replayed: false }
    }),
  })
  const employment = {
    organizationId: CompanyOrganizationIdValue.DEFAULT,
    type: "employment" as const,
    id: "employment:one",
    state: "active" as const,
    effectiveFrom: CalendarDateValue.restore("2026-02-01"),
    effectiveTo: null,
    attributes: {
      employeeId: "9e174baf-3240-4253-9cba-16bc3e431cca",
      status: "ACTIVE",
      employmentType: "FULL_TIME",
    },
  }
  const change = {
    actor: workforceActor,
    commandId: "command:correct-start",
    expectedRevision: 1,
    reason: "入社原資料による開始日訂正",
    recordedAt: 2,
    evidenceReferences: [
      { context: "system", kind: "document", id: "hire:original", version: "1" },
    ],
    corrections: [2, 3].map((revision) => ({
      type: "employment" as const,
      id: employment.id,
      revision,
      correctsRevision: 1,
    })),
    resources: [
      { ...employment, revision: 2, state: "void" as const },
      { ...employment, revision: 3 },
    ],
  }

  expect(await command.execute(change)).toMatchObject({ kind: "applied" })
  expect(writeAttempts).toBe(1)
  expect(await command.execute({ ...change, evidenceReferences: [] })).toMatchObject({
    kind: "invalid",
  })
  expect(
    await command.execute({ ...change, corrections: change.corrections.slice(0, 1) }),
  ).toMatchObject({ kind: "forbidden" })
  expect(writeAttempts).toBe(1)
})

test("取り消した記録を有効に戻す変更は、登録もできる主体だけが確定できる", async () => {
  let writeAttempts = 0
  const command = new ApplyOrganizationChange(unitContext, {
    companyChangeRepository: createRepository(async () => {
      writeAttempts += 1
      return { kind: "applied", organizationRevision: 1, replayed: false }
    }, true),
  })
  const restoreAs = (
    capabilities: CompanyActorValue["capabilities"],
    permissions: CompanyActorValue["permissions"],
  ) =>
    command.execute({
      actor: CompanyActorValue.restore({
        accountId: "76e2eea1-f607-4020-90cf-7433ebf4d242",
        employeeId: null,
        organizationIds: [CompanyOrganizationIdValue.DEFAULT],
        capabilities,
        permissions,
      }),
      commandId: "command:restore",
      expectedRevision: 2,
      reason: "取り消しを戻す",
      recordedAt: 1,
      resources: [
        {
          organizationId: CompanyOrganizationIdValue.DEFAULT,
          type: "person",
          id: "person:one",
          revision: 3,
          state: "active",
          effectiveFrom: CalendarDateValue.restore("2026-01-01"),
          effectiveTo: null,
          attributes: { officialName: "職員" },
        },
      ],
    })

  expect(await restoreAs(["company:workforce:update"], [])).toEqual({ kind: "forbidden" })
  expect(writeAttempts).toBe(0)
  expect(await restoreAs(["company:write"], ["employee:write"])).toMatchObject({ kind: "applied" })
  expect(writeAttempts).toBe(1)
})

test("company:writeだけでは組織・報告関係・等級割当を変更できず、資源種別の個別権限を要求する", async () => {
  const resource = {
    organizationId: CompanyOrganizationIdValue.DEFAULT,
    revision: 1,
    state: "active" as const,
    effectiveFrom: CalendarDateValue.restore("2026-01-01"),
    effectiveTo: null,
  }
  const cases: ReadonlyArray<{
    resource: CompanyResourceDraft
    permission: "org:write" | "employee:write:attributes"
  }> = [
    {
      resource: {
        ...resource,
        type: "organization-unit" as const,
        id: "organization-unit-period:root",
        attributes: {
          organizationUnitId: "organization-unit:root",
          code: "ROOT",
          officialName: "Company",
          kind: "COMPANY",
          parentOrganizationUnitId: null,
        },
      },
      permission: "org:write" as const,
    },
    {
      resource: {
        ...resource,
        type: "reporting-relation" as const,
        id: "reporting-relation:one",
        attributes: {
          employeeId: "employee:one",
          managerEmployeeId: "employee:two",
          organizationUnitId: "organization-unit:root",
        },
      },
      permission: "org:write" as const,
    },
    {
      resource: {
        ...resource,
        type: "grade-assignment" as const,
        id: "grade-assignment:one",
        attributes: {
          employeeId: "employee:one",
          employmentId: "employment:one",
          gradeId: "grade:one",
        },
      },
      permission: "employee:write:attributes" as const,
    },
  ]

  for (const { resource: target, permission } of cases) {
    let writeAttempts = 0
    const repository = createRepository(async () => {
      writeAttempts += 1
      return { kind: "applied" as const, organizationRevision: 1, replayed: false }
    })
    const change = {
      commandId: `command:${target.type}`,
      expectedRevision: 0,
      reason: "権限を確認する",
      recordedAt: 1,
      resources: [target],
    }
    const applyOrganizationChange = new ApplyOrganizationChange(unitContext, {
      companyChangeRepository: repository,
    })
    const applyWith = (permissions: ReadonlyArray<"org:write" | "employee:write:attributes">) =>
      applyOrganizationChange.execute({
        ...change,
        actor: CompanyActorValue.restore({
          accountId: "c0975461-26d2-43a1-86d2-124bd000d9c9",
          employeeId: null,
          organizationIds: [CompanyOrganizationIdValue.DEFAULT],
          capabilities: ["company:write"],
          permissions,
        }),
      })
    const otherPermission = permission === "org:write" ? "employee:write:attributes" : "org:write"

    expect(await applyWith([])).toEqual({ kind: "forbidden" })
    expect(await applyWith([otherPermission])).toEqual({
      kind: "forbidden",
    })
    expect(writeAttempts).toBe(0)
    expect(await applyWith([permission])).toMatchObject({
      kind: "applied",
    })
    expect(writeAttempts).toBe(1)
  }
})
