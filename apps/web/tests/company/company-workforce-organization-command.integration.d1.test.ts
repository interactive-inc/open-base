import { EmploymentTypeValue } from "@open-base/core/company/kernel/domain/values/employment-type.value"
import { execSql } from "@tests/system/exec-sql.test-support"
import { expect, test } from "vitest"
import { CompanyOrganizationIdValue } from "@open-base/core/company/kernel/domain/values/company-organization-id.value"
import type { CompanyResourceDraft } from "@open-base/core/company/revision/domain/values/company-resource-draft.value"
import { z } from "zod"
import { createCompanyAuthorityEmploymentTestContext } from "@tests/company/company-authority-employment.test-support"
import { RevisionFixture } from "@open-base/core/company/revision/test/revision-fixture.test-support"
import { CalendarDateValue } from "@open-base/core/company/kernel/domain/values/calendar-date.value"

async function fixture(type: "office-assignment" | "organizational-authority") {
  const f = await createCompanyAuthorityEmploymentTestContext(type)
  const snapshot = await new RevisionFixture({ database: f.database }).findMany({
    organizationId: CompanyOrganizationIdValue.DEFAULT,
    types: ["employment"],
  })
  if (!snapshot.ok) {
    throw snapshot.cause
  }
  const source = snapshot.resources.find(
    (resource) => resource.id === f.assignment.attributes.employmentId,
  )
  if (source === undefined) {
    throw new Error("employment missing")
  }
  const employment = {
    organizationId: source.organizationId,
    type: "employment" as const,
    id: source.id,
    state: source.state,
    revision: source.revision + 1,
    effectiveFrom: source.effectiveFrom,
    effectiveTo: "2030-07-01",
    attributes: z
      .object({
        employeeId: z.string(),
        status: z.enum(["ACTIVE", "ON_LEAVE", "TERMINATED"]),
        employmentType: z.enum(EmploymentTypeValue.types),
      })
      .parse(source.attributes),
  }
  const common = {
    organizationId: f.appointment.organizationId,
    id: f.appointment.id,
    revision: 2,
    state: "active" as const,
    effectiveFrom: f.appointment.effectiveFrom,
    effectiveTo: "2030-07-01",
  }
  const appointment =
    type === "office-assignment"
      ? {
          ...common,
          type,
          attributes: z
            .object({
              employeeId: z.string(),
              employmentId: z.string(),
              organizationalOfficeId: z.string(),
            })
            .parse(f.appointment.attributes),
        }
      : {
          ...common,
          type,
          attributes: z
            .object({
              employeeId: z.string(),
              employmentId: z.string(),
              scopeType: z.enum(["organization-unit", "authority-scope"]),
              scopeId: z.string(),
              authority: z.string(),
            })
            .parse(f.appointment.attributes),
        }
  return {
    ...f,
    employment,
    appointment,
    assignment: { ...f.assignment, revision: 2, effectiveTo: "2030-07-01" },
  }
}

test.each(["office-assignment", "organizational-authority"] as const)(
  "公開APIは雇用・所属・%sの終了と延長を一つのcommandで確定し、再送で増やさない",
  async (type) => {
    const f = await fixture(type)
    const resources = [f.appointment, f.assignment, f.employment]
    const revision = await f.companyRevision()
    expect(Number((await f.write(resources, revision, "workforce:close-together")).status)).toBe(
      201,
    )
    const saved = await f.persisted()
    expect(Number((await f.write(resources, revision, "workforce:close-together")).status)).toBe(
      200,
    )
    expect(await f.persisted()).toEqual(saved)
    expect(await f.publicAssignments("2030-06-30")).toHaveLength(1)
    expect(await f.publicAssignments("2030-07-01")).toEqual([])
    const extended = resources.toReversed().map((resource) => ({
      ...resource,
      revision: resource.revision + 1,
      effectiveTo: "2030-08-01",
    }))
    expect(
      Number(
        (await f.write(extended, await f.companyRevision(), "workforce:extend-together")).status,
      ),
    ).toBe(201)
    expect(await f.publicAssignments("2030-07-31")).toHaveLength(1)
    expect(await f.publicAssignments("2030-08-01")).toEqual([])
    const repository = new RevisionFixture({ database: f.database })
    for (const [date, count] of [
      ["2030-07-31", 3],
      ["2030-08-01", 0],
    ] as const) {
      const snapshot = await repository.findMany({
        organizationId: CompanyOrganizationIdValue.DEFAULT,
        types: ["employment", "assignment", type],
        ids: resources.map((resource) => resource.id),
        effectiveOn: CalendarDateValue.restore(date),
      })
      if (!snapshot.ok) {
        throw snapshot.cause
      }
      expect(snapshot.resources).toHaveLength(count)
    }
  },
)

test.each(["office-assignment", "organizational-authority"] as const)(
  "一括変更に所属・%sの終了が欠けていれば全体を拒否する",
  async (type) => {
    const f = await fixture(type)
    const before = await f.persisted()
    for (const [key, resources] of [
      ["missing-assignment", [f.employment, f.appointment]],
      ["missing-authority", [f.employment, f.assignment]],
    ] as const) {
      expect(Number((await f.write([...resources], await f.companyRevision(), key)).status)).toBe(
        422,
      )
      expect(await f.persisted()).toEqual(before)
    }
  },
)

test("組織の版の保存に失敗すれば、会社の版も従業員の版も残さない", async () => {
  const f = await fixture("office-assignment")
  const before = await f.persisted()
  const resources = [f.employment, f.appointment, f.assignment]
  const revision = await f.companyRevision()
  await execSql(
    f.database,
    "CREATE TRIGGER reject_organization_revision BEFORE UPDATE ON company_organization_lifecycle_states BEGIN SELECT RAISE(ABORT, 'injected persistence failure'); END;",
  )
  expect(Number((await f.write(resources, revision, "workforce:retry")).status)).toBe(503)
  expect(await f.persisted()).toEqual(before)
  await execSql(f.database, "DROP TRIGGER reject_organization_revision")
  expect(Number((await f.write(resources, revision, "workforce:retry")).status)).toBe(201)
})

test("同じ版からの同時変更は一方だけ確定し、勝者の再送で履歴を増やさない", async () => {
  const f = await fixture("organizational-authority")
  const revision = await f.companyRevision()
  const resources = [f.employment, f.assignment, f.appointment]
  const responses = await Promise.all([
    f.write(resources, revision, "workforce:first"),
    f.write(resources, revision, "workforce:second"),
  ])
  expect(
    responses.map((response) => Number(response.status)).toSorted((left, right) => left - right),
  ).toEqual([201, 409])
  const saved = await f.persisted()
  const winningKey = responses[0]?.status === 201 ? "workforce:first" : "workforce:second"
  expect(Number((await f.write(resources, revision, winningKey)).status)).toBe(200)
  expect(await f.persisted()).toEqual(saved)
})

test("人物・従業員・雇用を一つの会社版で確定し、後段の失敗では全体を取り消す", async () => {
  const f = await fixture("office-assignment")
  const repository = new RevisionFixture({ database: f.database })
  const snapshot = await repository.findMany({
    organizationId: CompanyOrganizationIdValue.DEFAULT,
    types: ["person", "employee", "employment"],
  })
  if (!snapshot.ok) {
    throw snapshot.cause
  }
  const employee = snapshot.resources.find(
    (resource) =>
      resource.type === "employee" && resource.id === f.assignment.attributes.employeeId,
  )
  const person = snapshot.resources.find(
    (resource) => resource.type === "person" && resource.id === employee?.readText("personId"),
  )
  const employment = snapshot.resources.find(
    (resource) => resource.type === "employment" && resource.id === f.employment.id,
  )
  if (employee === undefined || person === undefined || employment === undefined) {
    throw new Error("workforce resource missing")
  }
  const personAttributes = z
    .object({
      officialName: z.string(),
      email: z.string().nullable().optional(),
      phone: z.string().nullable().optional(),
    })
    .parse(person.attributes)
  const employeeAttributes = z
    .object({ personId: z.string(), employeeCode: z.string().nullable().optional() })
    .parse(employee.attributes)
  const employmentAttributes = z
    .object({
      employeeId: z.string(),
      status: z.enum(["ACTIVE", "ON_LEAVE", "TERMINATED"]),
      employmentType: z.enum(EmploymentTypeValue.types),
      contractTerm: z
        .discriminatedUnion("kind", [
          z.object({ kind: z.literal("INDEFINITE"), startsOn: z.string() }),
          z.object({ kind: z.literal("FIXED_TERM"), startsOn: z.string(), endsBefore: z.string() }),
        ])
        .nullable()
        .optional(),
      employerLegalEntityId: z.string().nullable().optional(),
      officialName: z.string().optional(),
    })
    .parse(employment.attributes)
  const changedPerson = {
    organizationId: person.organizationId,
    type: "person" as const,
    id: person.id,
    revision: person.revision + 1,
    state: "active" as const,
    effectiveFrom: person.effectiveFrom,
    effectiveTo: person.effectiveTo,
    attributes: { ...personAttributes, officialName: "Updated Worker" },
  }
  const changedEmployee = {
    organizationId: employee.organizationId,
    type: "employee" as const,
    id: employee.id,
    revision: employee.revision + 1,
    state: "active" as const,
    effectiveFrom: employee.effectiveFrom,
    effectiveTo: employee.effectiveTo,
    attributes: { ...employeeAttributes, employeeCode: "EMP-ATOMIC" },
  }
  const changedEmployment = {
    organizationId: employment.organizationId,
    type: "employment" as const,
    id: employment.id,
    revision: employment.revision + 1,
    state: "active" as const,
    effectiveFrom: employment.effectiveFrom,
    effectiveTo: employment.effectiveTo,
    attributes: { ...employmentAttributes, employmentType: "PART_TIME" as const },
  }
  const revision = await f.companyRevision()
  const resources = [changedPerson, changedEmployee, changedEmployment]
  expect(Number((await f.write(resources, revision, "workforce:all")).status)).toBe(201)
  expect(Number((await f.write(resources, revision, "workforce:all")).status)).toBe(200)
  const saved = await repository.findMany({
    organizationId: CompanyOrganizationIdValue.DEFAULT,
    organizationRevision: revision + 1,
    types: ["person", "employee", "employment"],
    ids: [person.id, employee.id, employment.id],
  })
  if (!saved.ok) {
    throw saved.cause
  }
  expect(
    saved.resources.find((resource) => resource.type === "person")?.readText("officialName"),
  ).toBe("Updated Worker")
  expect(
    saved.resources.find((resource) => resource.type === "employment")?.readText("employmentType"),
  ).toBe("PART_TIME")
  expect(
    saved.resources.find((resource) => resource.type === "employee")?.readText("employeeCode"),
  ).toBe("EMP-ATOMIC")
  expect(
    await f.database
      .prepare("SELECT name FROM company_employees WHERE id = ?")
      .bind(employee.id)
      .first<string>("name"),
  ).toBe("Updated Worker")
  expect(
    await f.database
      .prepare("SELECT code FROM company_employees WHERE id = ?")
      .bind(employee.id)
      .first<string>("code"),
  ).toBe("EMP-ATOMIC")

  const nextPerson = {
    ...changedPerson,
    revision: changedPerson.revision + 1,
    attributes: { ...changedPerson.attributes, officialName: "Should Roll Back" },
  }
  const nextEmployee = {
    ...changedEmployee,
    revision: changedEmployee.revision + 1,
    attributes: { ...changedEmployee.attributes, employeeCode: "EMP-ROLLBACK" },
  }
  const nextEmployment = {
    ...changedEmployment,
    revision: changedEmployment.revision + 1,
    attributes: { ...changedEmployment.attributes, employmentType: "FULL_TIME" as const },
  }
  await execSql(
    f.database,
    "CREATE TRIGGER reject_employment_update BEFORE UPDATE ON company_employee_lifecycle_revisions BEGIN SELECT RAISE(ABORT, 'injected employment failure'); END;",
  )
  expect(
    Number(
      (
        await f.write(
          [nextPerson, nextEmployee, nextEmployment],
          revision + 1,
          "workforce:rollback",
        )
      ).status,
    ),
  ).toBe(503)
  expect(await f.companyRevision()).toBe(revision + 1)
  expect(
    await f.database
      .prepare("SELECT name FROM company_employees WHERE id = ?")
      .bind(employee.id)
      .first<string>("name"),
  ).toBe("Updated Worker")
  expect(
    await f.database
      .prepare("SELECT code FROM company_employees WHERE id = ?")
      .bind(employee.id)
      .first<string>("code"),
  ).toBe("EMP-ATOMIC")
  await execSql(f.database, "DROP TRIGGER reject_employment_update")
  expect(
    Number(
      (
        await f.write(
          [nextPerson, nextEmployee, nextEmployment],
          revision + 1,
          "workforce:rollback",
        )
      ).status,
    ),
  ).toBe(201)
})

test.each(["responsibility", "manager"] as const)(
  "雇用と所属を短くする一括変更で、%sを期間外へ取り残さない",
  async (kind) => {
    const f = await fixture("office-assignment")
    const other = f.people[1]
    if (other === undefined) {
      throw new Error("other employee missing")
    }
    const otherEmploymentId = await f.database
      .prepare("SELECT employment_id FROM company_employees WHERE id = ?")
      .bind(other.employeeId)
      .first<string>("employment_id")
    if (otherEmploymentId === null) {
      throw new Error("other employment missing")
    }
    const base = {
      organizationId: CompanyOrganizationIdValue.DEFAULT,
      revision: 1,
      state: "active" as const,
      effectiveFrom: CalendarDateValue.restore("2030-03-01"),
      effectiveTo: null,
    }
    const { employeeId, organizationUnitId } = f.assignment.attributes
    const holding: CompanyResourceDraft[] =
      kind === "responsibility"
        ? [
            {
              ...base,
              type: "responsibility",
              id: "responsibility:people",
              attributes: { code: "PEOPLE_OPERATIONS", officialName: "People" },
            },
            {
              ...base,
              type: "authority-scope",
              id: "scope:people",
              attributes: { scopeType: "organization-unit", scopeId: organizationUnitId },
            },
            {
              ...base,
              type: "responsibility-assignment",
              id: "holding:people",
              attributes: {
                responsibilityId: "responsibility:people",
                holderType: "employee",
                holderId: employeeId,
                authorityScopeId: "scope:people",
                delegationAllowed: false,
              },
            },
          ]
        : [
            {
              ...base,
              type: "assignment",
              id: "assignment:other",
              attributes: {
                employeeId: other.employeeId,
                employmentId: otherEmploymentId,
                organizationUnitId,
                assignmentType: "PRIMARY",
                positionTitle: null,
              },
            },
            {
              ...base,
              type: "reporting-relation",
              id: "reporting:other",
              attributes: {
                employeeId: other.employeeId,
                managerEmployeeId: employeeId,
                organizationUnitId,
              },
            },
          ]
    await f.writeRevision(holding)
    const before = await f.persisted()
    expect(
      Number(
        (
          await f.write(
            [f.employment, f.assignment, f.appointment],
            await f.companyRevision(),
            `workforce:${kind}`,
          )
        ).status,
      ),
    ).toBe(422)
    expect(await f.persisted()).toEqual(before)
  },
)
