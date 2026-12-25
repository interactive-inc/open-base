import { expect, test } from "vitest"
import { z } from "zod"
import { createContext } from "@open-base/core/lib/database/create-context"
import { CalendarDateValue } from "@open-base/core/company/kernel/domain/values/calendar-date.value"
import { CompanyOrganizationIdValue } from "@open-base/core/company/kernel/domain/values/company-organization-id.value"
import { ReadEmploymentMovements } from "@open-base/core/company/personnel/interface/queries/read-employment-movements"
import { CompanyChangeValue } from "@open-base/core/company/revision/domain/values/company-change.value"
import type { ResourceRevisionValue } from "@open-base/core/company/revision/domain/values/resource-revision.value"
import type { PersonnelActionInputValue } from "@open-base/core/company/personnel/domain/values/personnel-action-input.value"
import { RevisionFixture } from "@open-base/core/company/revision/test/revision-fixture.test-support"
import type { createDirectPersonnelAction } from "@tests/company/create-direct-personnel-action.test-support"
import { createCompanyAppointmentTestContext } from "@tests/company/company-appointment.test-support"
import { createCompanyAssignmentResourceTestContext } from "@tests/company/company-assignment-resource.test-support"
import { createCompanyAuthorityEmploymentTestContext } from "@tests/company/company-authority-employment.test-support"
import { testDerivedId } from "@tests/system/system-test-id.test-support"

const applied = { status: 201, code: null }
const team = "0190005f-0000-7000-8000-3e026079e0b5"

const correcting = (
  type: ResourceRevisionValue["type"],
  id: string,
  revision: number,
  correctsRevision: number,
) => ({ type, id, revision, correctsRevision })

/** 4月1日からの雇用の開始日を、5月1日、3月1日の順に二回直した従業員を足す。 */
async function createTwiceCorrectedMember() {
  const f = await createCompanyAppointmentTestContext()
  const member = f.member("third", "2025-04-01")

  await f.applied(f.write(member.resources))
  await f.applied(f.correctStart(member.employmentId, 1, "2025-05-01"))
  await f.applied(f.correctStart(member.employmentId, 3, "2025-03-01"))

  return { ...f, member }
}

test("雇用の開始日を後ろへ、次に元の日より前へ直した後も、開始日からの就任と等級の割当を登録できる", async () => {
  const f = await createTwiceCorrectedMember()
  const grade = f.record("grade", "grade:first", { code: "G1", officialName: "Grade 1" })
  const assigned = (startsOn: string) =>
    f.record(
      "grade-assignment",
      "grade-assignment:third",
      {
        employeeId: f.member.employeeId,
        employmentId: f.member.employmentId,
        gradeId: "grade:first",
      },
      { effectiveFrom: startsOn },
    )

  expect(
    await f.write([f.office("office:third", f.member, { effectiveFrom: "2025-02-28" })]),
  ).toEqual({ status: 422, code: "reference_not_covered" })
  expect(
    await f.write([f.office("office:third", f.member, { effectiveFrom: "2025-03-15" })]),
  ).toEqual(applied)
  expect(await f.write([f.seat("seat:third", f.member, { effectiveFrom: "2025-03-15" })])).toEqual(
    applied,
  )

  await f.applied(f.write([grade]))
  expect(await f.write([assigned("2025-02-28")])).toEqual({
    status: 422,
    code: "reference_not_covered",
  })
  expect(await f.write([assigned("2025-03-15")])).toEqual(applied)
  expect(await f.read("office-assignment", "2025-04-15")).toEqual(["office:third"])
})

test("雇用の開始日を二回直した後も、入社の人数を一人と数える", async () => {
  const f = await createTwiceCorrectedMember()

  const movements = await new ReadEmploymentMovements(createContext(f.database)).execute({
    organizationId: f.organizationId,
    organizationRevision: await f.companyRevision(),
    from: "2025-02-01",
    through: "2025-12-31",
  })

  expect(movements).toEqual({ joinCount: 1, retireCount: 0 })
})

test("上長関係の開始日を後ろへ直すと、直す前の期間では循環を数えない", async () => {
  const f = await createCompanyAppointmentTestContext()
  const relation =
    (id: string, employeeId: string, managerEmployeeId: string) =>
    (overrides = {}) =>
      f.record(
        "reporting-relation",
        id,
        { employeeId, managerEmployeeId, organizationUnitId: f.organizationUnitId },
        overrides,
      )
  const first = relation("reporting:first", f.first.employeeId, f.second.employeeId)
  const reverse = relation("reporting:reverse", f.second.employeeId, f.first.employeeId)

  await f.applied(f.write([first()]))
  await f.applied(
    f.write(
      [first({ revision: 2, effectiveFrom: "2025-05-01" })],
      [correcting("reporting-relation", "reporting:first", 2, 1)],
    ),
  )

  expect(await f.read("reporting-relation", "2025-04-30")).toEqual([])
  expect(await f.write([reverse({ effectiveTo: "2025-05-02" })])).toEqual({
    status: 422,
    code: "hierarchy_cycle",
  })
  expect(await f.write([reverse({ effectiveTo: "2025-05-01" })])).toEqual(applied)
})

test("雇用に付く記録の開始日を後ろへ直した後、雇用の開始日も同じ日へ直せる", async () => {
  const f = await createCompanyAppointmentTestContext()
  const member = f.member("third", "2025-04-01")
  const started = { effectiveFrom: "2025-04-01" }
  const dependents = [
    f.office("office:third", member, started),
    f.seat("seat:third", member, started),
    f.record(
      "grade-assignment",
      "grade-assignment:third",
      {
        employeeId: member.employeeId,
        employmentId: member.employmentId,
        gradeId: "grade:first",
      },
      started,
    ),
    f.record(
      "reporting-relation",
      "reporting:third",
      {
        employeeId: member.employeeId,
        managerEmployeeId: f.first.employeeId,
        organizationUnitId: f.organizationUnitId,
      },
      started,
    ),
  ]

  await f.applied(
    f.write([
      ...member.resources,
      f.record("grade", "grade:first", { code: "G1", officialName: "Grade 1" }),
    ]),
  )
  await f.applied(f.write(dependents))

  expect(await f.correctStart(member.employmentId, 1, "2025-05-01")).toEqual({
    status: 422,
    code: "reference_not_covered",
  })

  for (const dependent of dependents) {
    expect(
      await f.write(
        [{ ...dependent, revision: 2, effectiveFrom: "2025-05-01" }],
        [correcting(dependent.type, dependent.id, 2, 1)],
      ),
    ).toEqual(applied)
  }

  expect(await f.correctStart(member.employmentId, 1, "2025-05-01")).toEqual(applied)
})

test("配属と就任が後の日から始まる雇用は、その日まで開始日を後ろへ直せる", async () => {
  const f = await createCompanyAppointmentTestContext()
  const member = f.member("third", "2025-04-01")
  const started = { effectiveFrom: "2025-06-01" }

  await f.applied(f.write(member.resources))
  await f.applied(
    f.write([
      f.record(
        "assignment",
        testDerivedId("assignment", "third"),
        {
          employeeId: member.employeeId,
          employmentId: member.employmentId,
          organizationUnitId: f.organizationUnitId,
          assignmentType: "PRIMARY",
          positionTitle: null,
        },
        started,
      ),
      f.office("office:third", member, started),
    ]),
  )

  expect(await f.correctStart(member.employmentId, 1, "2025-06-02")).toEqual({
    status: 422,
    code: "reference_not_covered",
  })
  expect(await f.correctStart(member.employmentId, 1, "2025-06-01")).toEqual(applied)
})

test.each([
  ["元の日へ戻す", "2025-04-01", "2025-03-31"],
  ["元の日より後ろへ直す", "2025-05-01", "2025-04-30"],
])(
  "雇用の開始日を前へ直した後、就任があっても、%s訂正ができる",
  async (_name, startsOn, dayBefore) => {
    const f = await createCompanyAppointmentTestContext()
    const member = f.member("third", "2025-04-01")
    const seated = (effectiveFrom: string) => f.seat("seat:third", member, { effectiveFrom })

    await f.applied(f.write(member.resources))
    await f.applied(f.write([f.office("office:third", member, { effectiveFrom: "2025-06-01" })]))
    await f.applied(f.correctStart(member.employmentId, 1, "2025-03-01"))

    expect(await f.correctStart(member.employmentId, 2, startsOn)).toEqual(applied)
    expect(await f.write([seated(dayBefore)])).toEqual({
      status: 422,
      code: "reference_not_covered",
    })
    expect(await f.write([seated(startsOn)])).toEqual(applied)
    expect(await f.read("office-assignment", "2025-06-01")).toEqual(["office:third"])
  },
)

test.each([
  ["人", "person"],
  ["従業員", "employee"],
  ["雇用", "employment"],
] as const)("使用中の%sは、訂正として送っても取り消せない", async (_name, type) => {
  const f = await createCompanyAppointmentTestContext()
  const member = f.member("third")
  const target = member.resources.find((resource) => resource.type === type)

  if (target === undefined) {
    throw new Error("member fixture is missing")
  }

  await f.applied(f.write(member.resources))
  await f.applied(
    f.write([
      f.record("assignment", testDerivedId("assignment", "third"), {
        employeeId: member.employeeId,
        employmentId: member.employmentId,
        organizationUnitId: f.organizationUnitId,
        assignmentType: "PRIMARY",
        positionTitle: null,
      }),
    ]),
  )

  const revision = await f.companyRevision()

  expect(
    await f.write([{ ...target, revision: 2, state: "void" }], [correcting(type, target.id, 2, 1)]),
  ).toEqual({ status: 422, code: "reference_not_covered" })
  expect(await f.companyRevision()).toBe(revision)
})

test("責任の割当の開始日を後ろへ直すと、直す前の期間に別の割当を置ける", async () => {
  const f = await createCompanyAppointmentTestContext()
  const assigned = (id: string, overrides = {}) =>
    f.record(
      "responsibility-assignment",
      id,
      {
        responsibilityId: "responsibility:approve",
        holderType: "employee",
        holderId: f.first.employeeId,
        authorityScopeId: null,
        delegationAllowed: false,
      },
      overrides,
    )

  await f.applied(
    f.define([
      f.record("responsibility", "responsibility:approve", {
        code: "APPROVE",
        officialName: "Approve",
      }),
    ]),
  )
  await f.applied(f.write([assigned("responsibility:first")]))
  await f.applied(
    f.write(
      [assigned("responsibility:first", { revision: 2, effectiveFrom: "2025-05-01" })],
      [correcting("responsibility-assignment", "responsibility:first", 2, 1)],
    ),
  )

  expect(await f.write([assigned("responsibility:second", { effectiveTo: "2025-05-02" })])).toEqual(
    { status: 422, code: "period_overlap" },
  )
  expect(await f.write([assigned("responsibility:second", { effectiveTo: "2025-05-01" })])).toEqual(
    applied,
  )
})

test("法人の開始日を二回直した後も拠点を置け、拠点が指す期間を無くす訂正は断る", async () => {
  const f = await createCompanyAppointmentTestContext()
  const entity = (overrides = {}) =>
    f.record(
      "legal-entity",
      "legal-entity:first",
      {
        officialName: "Example Company",
        jurisdictionCountryCode: "JP",
        registrationNumber: null,
        defaultCurrencyCode: "JPY",
      },
      { effectiveFrom: "2025-04-01", ...overrides },
    )
  const correct = (revision: number, correctsRevision: number) =>
    correcting("legal-entity", "legal-entity:first", revision, correctsRevision)

  await f.applied(f.write([entity()]))
  await f.applied(
    f.write(
      [
        entity({ revision: 2, state: "void" }),
        entity({ revision: 3, effectiveFrom: "2025-05-01" }),
      ],
      [correct(2, 1), correct(3, 1)],
    ),
  )
  await f.applied(
    f.write(
      [
        entity({ revision: 4, effectiveFrom: "2025-03-01" }),
        entity({ revision: 5, effectiveFrom: "2025-05-01" }),
      ],
      [correct(4, 3), correct(5, 3)],
    ),
  )

  expect(
    await f.define([
      f.record(
        "site",
        "site:first",
        {
          code: "SITE",
          officialName: "First site",
          legalEntityId: "legal-entity:first",
          kind: "physical",
          timeZone: "Asia/Tokyo",
          countryCode: "JP",
        },
        { effectiveFrom: "2025-03-15" },
      ),
    ]),
  ).toEqual(applied)
  expect(
    await f.write([entity({ revision: 6, effectiveFrom: "2025-04-01" })], [correct(6, 4)]),
  ).toEqual({ status: 422, code: "reference_not_covered" })
})

test("従業員の開始日を二回直した後も、開始日からの雇用とアカウントの対応を登録できる", async () => {
  const f = await createCompanyAppointmentTestContext()
  const accountId = testDerivedId("account", "third")
  const linkId = testDerivedId("account-employee-link", "third")
  const member = f.member("third")
  const person = member.resources[0]
  const employee = member.resources[1]
  const employment = member.resources[2]

  if (person === undefined || employee === undefined || employment === undefined) {
    throw new Error("member fixture is missing")
  }

  const version = (
    revision: number,
    effectiveFrom: string,
    state: "active" | "void" = "active",
  ) => ({
    ...employee,
    revision,
    effectiveFrom,
    state,
  })
  const correct = (revision: number, correctsRevision: number) =>
    correcting("employee", employee.id, revision, correctsRevision)

  await f.applied(f.write([person, version(1, "2025-04-01")]))
  await f.applied(
    f.write(
      [version(2, "2025-04-01", "void"), version(3, "2025-05-01")],
      [correct(2, 1), correct(3, 1)],
    ),
  )
  await f.applied(
    f.write([version(4, "2025-03-01"), version(5, "2025-05-01")], [correct(4, 3), correct(5, 3)]),
  )

  expect(await f.write([{ ...employment, effectiveFrom: "2025-02-28" }])).toEqual({
    status: 422,
    code: "reference_not_covered",
  })
  expect(await f.write([{ ...employment, effectiveFrom: "2025-03-15" }])).toEqual(applied)

  await f.database
    .prepare(
      `INSERT INTO system_accounts (id, status, token_version, created_at, updated_at)
       VALUES (?, 'active', 0, 0, 0)`,
    )
    .bind(accountId)
    .run()

  const change = CompanyChangeValue.create({
    commandId: "link:third",
    expectedRevision: await f.companyRevision(),
    actorAccountId: accountId,
    reason: "Connect account",
    recordedAt: Date.parse("2026-09-07T03:00:00.000Z"),
    resources: [
      {
        organizationId: f.organizationId,
        type: "account-employee-link",
        id: linkId,
        revision: 1,
        state: "active",
        effectiveFrom: CalendarDateValue.restore("2025-03-15"),
        effectiveTo: null,
        attributes: { accountId, employeeId: member.employeeId },
      },
    ],
  })

  if (change instanceof Error) {
    throw change
  }

  expect(await new RevisionFixture({ database: f.database }).write(change)).toMatchObject({
    kind: "applied",
  })
})

const evidenceReferences = [{ context: "system", kind: "document", id: "original", version: "1" }]

type Personnel = (
  input: PersonnelActionInputValue["action"],
  key: string,
) => ReturnType<ReturnType<typeof createDirectPersonnelAction>["execute"]>

/** 退職を記録し、後の日へ訂正する。 */
async function retireAndCorrect(personnel: Personnel, retirementOn: string, correctedOn: string) {
  const retired = await personnel(
    {
      kind: "retired",
      employeeCode: "EMPLOYEE-001",
      retirementOn: CalendarDateValue.restore(retirementOn),
    },
    "correction:retire",
  )

  if (retired instanceof Error) {
    throw retired
  }

  return personnel(
    {
      kind: "corrected",
      correctsActionId: retired.action.id,
      eventOn: CalendarDateValue.restore("2030-06-01"),
      reason: "Confirm corrected retirement date",
      replacementAction: {
        kind: "retired",
        employeeCode: "EMPLOYEE-001",
        retirementOn: CalendarDateValue.restore(correctedOn),
      },
    },
    "correction:retirement",
  )
}

test("退職日の訂正は、開始日を後ろへ直した就任の、直す前の期間を復活させない", async () => {
  const f = await createCompanyAuthorityEmploymentTestContext("office-assignment")
  const id = f.appointment.id
  const attributes = z
    .object({
      employeeId: z.string(),
      employmentId: z.string(),
      organizationalOfficeId: z.string(),
    })
    .parse(f.appointment.attributes)

  const corrected = await f.write(
    [
      {
        organizationId: CompanyOrganizationIdValue.DEFAULT,
        type: "office-assignment",
        id,
        revision: 2,
        state: "active",
        effectiveFrom: "2030-05-01",
        effectiveTo: null,
        attributes,
      },
    ],
    await f.companyRevision(),
    "correction:office",
    { corrections: [correcting("office-assignment", id, 2, 1)], evidenceReferences },
  )

  expect(Number(corrected.status)).toBe(201)
  expect(await retireAndCorrect(f.personnel, "2030-04-15", "2030-07-31")).toMatchObject({
    replayed: false,
  })

  const read = async (date: string) => {
    const snapshot = await new RevisionFixture({ database: f.database }).findMany({
      organizationId: CompanyOrganizationIdValue.DEFAULT,
      types: ["office-assignment"],
      effectiveOn: CalendarDateValue.restore(date),
    })

    if (!snapshot.ok) {
      throw snapshot.cause
    }

    return snapshot.resources.map((resource) => resource.id)
  }

  expect(await read("2030-04-20")).toEqual([])
  expect(await read("2030-05-01")).toEqual([id])
  expect(await read("2030-07-31")).toEqual([id])
  expect(await read("2030-08-01")).toEqual([])
})

test("退職日の訂正は、開始日を後ろへ直した上長関係の、直す前の期間を復活させない", async () => {
  const f = await createCompanyAssignmentResourceTestContext()
  await f.initializeAssignment()
  const manager = f.people[1]

  if (manager === undefined) {
    throw new Error("manager fixture is missing")
  }

  const relation = (revision: number, effectiveFrom: string) => ({
    organizationId: CompanyOrganizationIdValue.DEFAULT,
    type: "reporting-relation" as const,
    id: "reporting:independent",
    revision,
    state: "active" as const,
    effectiveFrom,
    effectiveTo: null,
    attributes: {
      employeeId: f.assignment.attributes.employeeId,
      managerEmployeeId: manager.employeeId,
      organizationUnitId: team,
    },
  })

  const started = await f.write([relation(1, "2030-03-01")], await f.companyRevision(), "relation")
  const corrected = await f.write(
    [relation(2, "2030-05-01")],
    await f.companyRevision(),
    "relation:corrected",
    {
      corrections: [correcting("reporting-relation", "reporting:independent", 2, 1)],
      evidenceReferences,
    },
  )

  expect([Number(started.status), Number(corrected.status)]).toEqual([201, 201])
  expect(await retireAndCorrect(f.personnel, "2030-04-15", "2030-07-31")).toMatchObject({
    replayed: false,
  })
  expect(await f.publicReporting("2030-04-20")).toEqual([])
  expect(await f.publicReporting("2030-05-01")).toHaveLength(1)
  expect(await f.publicReporting("2030-08-01")).toEqual([])
})

test("上長の交代は、開始日を後ろへ直した上長関係の、直す前の期間と前の上長を使わない", async () => {
  const f = await createCompanyAssignmentResourceTestContext()
  await f.initializeAssignment()
  const first = f.people[1]
  const second = f.people[2]

  if (first === undefined || second === undefined) {
    throw new Error("manager fixtures are missing")
  }

  await f.assignEmployeeCode(first.employeeId, "MANAGER-001")
  await f.assignEmployeeCode(second.employeeId, "MANAGER-002")

  const change = (eventOn: string, managerEmployeeCode: string) =>
    f.personnel(
      {
        kind: "manager_changed",
        employeeCode: "EMPLOYEE-001",
        eventOn: CalendarDateValue.restore(eventOn),
        departmentCode: "TEAM",
        assignmentType: "primary",
        managerEmployeeCode,
      },
      `manager:${managerEmployeeCode}`,
    )

  expect(await change("2030-03-01", "MANAGER-001")).toMatchObject({ replayed: false })
  const relation = (await f.publicReporting("2030-03-01"))[0]

  if (relation === undefined) {
    throw new Error("reporting relation is missing")
  }

  const corrected = await f.write(
    [
      {
        organizationId: CompanyOrganizationIdValue.DEFAULT,
        type: "reporting-relation",
        id: relation.id,
        revision: 2,
        state: "active",
        effectiveFrom: "2030-05-01",
        effectiveTo: null,
        attributes: {
          employeeId: f.assignment.attributes.employeeId,
          managerEmployeeId: first.employeeId,
          organizationUnitId: team,
        },
      },
    ],
    await f.companyRevision(),
    "relation:corrected",
    {
      corrections: [correcting("reporting-relation", relation.id, 2, 1)],
      evidenceReferences,
    },
  )

  expect(Number(corrected.status)).toBe(201)
  expect(await change("2030-04-01", "MANAGER-002")).toMatchObject({
    action: { summary: { previousManagerEmployeeCode: null } },
  })
  expect(await f.publicReporting("2030-03-15")).toEqual([])
  expect(
    (await f.publicReporting("2030-04-15")).map((resource) =>
      resource.readText("managerEmployeeId"),
    ),
  ).toEqual([second.employeeId])
})

test("訂正をもう一度訂正すると、誤っていた最初の発令を戻さずに、直した内容だけを当てる", async () => {
  const f = await createCompanyAssignmentResourceTestContext()
  await f.initializeAssignment()
  const manager = f.people[1]

  if (manager === undefined) {
    throw new Error("manager fixture is missing")
  }

  await f.assignEmployeeCode(manager.employeeId, "MANAGER-001")

  type Correction = Extract<PersonnelActionInputValue["action"], { kind: "corrected" }>

  /** 最初の内容を発令し、残りの内容で一つ前の発令を順に訂正する。 */
  const correctInTurn = async (contents: ReadonlyArray<Correction["replacementAction"]>) => {
    let correctsActionId: string | null = null

    for (const content of contents) {
      const applied = await f.personnel(
        correctsActionId === null
          ? content
          : {
              kind: "corrected",
              correctsActionId,
              eventOn: CalendarDateValue.restore("2030-06-01"),
              reason: "Confirm the original document",
              replacementAction: content,
            },
        crypto.randomUUID(),
      )

      if (applied instanceof Error) {
        throw applied
      }

      correctsActionId = applied.action.id
    }
  }

  const changed = (eventOn: string) => ({
    kind: "manager_changed" as const,
    employeeCode: "EMPLOYEE-001",
    eventOn: CalendarDateValue.restore(eventOn),
    departmentCode: "TEAM",
    assignmentType: "primary" as const,
    managerEmployeeCode: "MANAGER-001",
  })

  const retired = (retirementOn: string) => ({
    kind: "retired" as const,
    employeeCode: "EMPLOYEE-001",
    retirementOn: CalendarDateValue.restore(retirementOn),
  })

  await correctInTurn([changed("2030-03-01"), changed("2030-05-01"), changed("2030-04-01")])

  expect(await f.publicReporting("2030-03-15")).toEqual([])
  expect(await f.publicReporting("2030-04-01")).toHaveLength(1)

  // 同じ内容の訂正は台帳に版を残さない。その訂正も、退職日を後ろへ直す訂正もできる。
  await correctInTurn([retired("2030-06-30"), retired("2030-06-30"), retired("2030-08-31")])

  expect(await f.publicReporting("2030-08-31")).toHaveLength(1)
  expect(await f.publicReporting("2030-09-01")).toEqual([])
})

test("人事発令の責務の開始日を後ろへ直すと、直す前の期間を外す", async () => {
  const f = await createCompanyAssignmentResourceTestContext()
  await f.initializeAssignment()

  expect(
    await f.personnel(
      {
        kind: "department_responsibility_started",
        employeeCode: "EMPLOYEE-001",
        eventOn: CalendarDateValue.restore("2030-03-01"),
        departmentCode: "TEAM",
      },
      "responsibility:start",
    ),
  ).toMatchObject({ replayed: false })

  const started = await f.database
    .prepare(
      "SELECT resource_id AS id, attributes_json AS attributes FROM company_resource_revisions WHERE resource_type = 'responsibility-assignment' AND command_id LIKE 'lifecycle:%'",
    )
    .first<{ id: string; attributes: string }>()

  if (started === null) {
    throw new Error("responsibility assignment is missing")
  }

  const corrected = await f.write(
    [
      {
        organizationId: CompanyOrganizationIdValue.DEFAULT,
        type: "responsibility-assignment",
        id: started.id,
        revision: 2,
        state: "active",
        effectiveFrom: "2030-05-01",
        effectiveTo: null,
        attributes: JSON.parse(started.attributes),
      },
    ],
    await f.companyRevision(),
    "responsibility:corrected",
    {
      corrections: [correcting("responsibility-assignment", started.id, 2, 1)],
      evidenceReferences,
    },
  )

  expect(Number(corrected.status)).toBe(201)

  const periods = await f.database
    .prepare(
      "SELECT starts_on, ends_on FROM company_resource_effective_periods WHERE resource_type = 'responsibility-assignment' AND resource_id = ?1",
    )
    .bind(started.id)
    .all()

  expect(periods.results).toEqual([{ starts_on: "2030-05-01", ends_on: null }])
})
