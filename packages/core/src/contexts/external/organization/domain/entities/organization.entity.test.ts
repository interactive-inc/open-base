import { OrganizationRegistrationValue } from "@open-base/core/external/organization/domain/values/organization-registration.value"
import { OrganizationChangeValue } from "@open-base/core/external/organization/domain/values/organization-change.value"
import { OrganizationNoteChangeValue } from "@open-base/core/external/organization/domain/values/organization-note-change.value"
import { DepartmentChangeValue } from "@open-base/core/external/organization/domain/values/department-change.value"
import { ApplicationError, ConflictError } from "@open-base/core/lib/errors"
import { expect, test } from "vitest"
import { OrganizationEntity } from "@open-base/core/external/organization/domain/entities/organization.entity"
import { DepartmentEntity } from "@open-base/core/external/organization/domain/entities/department.entity"
import { OrganizationNoteEntity } from "@open-base/core/external/organization/domain/entities/organization-note.entity"
import {
  departmentOf,
  organizationId,
  organizationOf,
  otherOrganizationId,
  periodOf,
} from "@open-base/core/external/organization/test/organization.test-support"

const departmentId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa"

const changeOrganization = (
  previous: ConstructorParameters<typeof OrganizationChangeValue>[0] | null,
  next: ConstructorParameters<typeof OrganizationChangeValue>[0],
) => {
  const command = new OrganizationChangeValue(next)

  return previous
    ? new OrganizationEntity({ version: new OrganizationChangeValue(previous) }).change(command)
    : OrganizationEntity.open(command)
}

const changeOrganizationNote = (
  previous: ConstructorParameters<typeof OrganizationNoteChangeValue>[0] | null,
  next: ConstructorParameters<typeof OrganizationNoteChangeValue>[0],
) => {
  const command = new OrganizationNoteChangeValue(next)

  return previous
    ? new OrganizationNoteEntity({ version: new OrganizationNoteChangeValue(previous) }).change(
        command,
      )
    : OrganizationNoteEntity.open(command)
}

const changeDepartment = (
  previous: ConstructorParameters<typeof DepartmentChangeValue>[0] | null,
  next: ConstructorParameters<typeof DepartmentChangeValue>[0],
) => {
  const command = new DepartmentChangeValue(next)

  return previous
    ? new DepartmentEntity({ version: new DepartmentChangeValue(previous) }).change(command)
    : DepartmentEntity.open(command)
}

test("組織の版は一つずつ足し、新しく持たせた法人番号だけを確かめ直す", () => {
  const first = changeOrganization(null, organizationOf())
  if (first instanceof ApplicationError) {
    throw new Error(first.code)
  }
  expect(first.claimedCorporateNumber(null)).toBe("9999999999990")
  const renamed = changeOrganization(
    first.version,
    organizationOf({ expected_revision: 1, name: "Renamed" }),
  )
  if (renamed instanceof ApplicationError) {
    throw new Error(renamed.code)
  }
  expect(renamed.claimedCorporateNumber(first)).toBeNull()
  const organizationRevisionConflict = changeOrganization(first.version, organizationOf())
  expect(organizationRevisionConflict).toBeInstanceOf(ConflictError)
  expect(organizationRevisionConflict).toMatchObject({ code: "organization_revision_conflict" })
  const organizationRevisionConflict2 = changeOrganization(
    null,
    organizationOf({ expected_revision: 1 }),
  )
  expect(organizationRevisionConflict2).toBeInstanceOf(ConflictError)
  expect(organizationRevisionConflict2).toMatchObject({ code: "organization_revision_conflict" })
})

test("部署の組織は最初の版から変えない", () => {
  const first = changeDepartment(null, departmentOf(departmentId, [periodOf("2027-04-01", null)]))
  if (first instanceof ApplicationError) {
    throw new Error(first.code)
  }
  const departmentOrganizationFixed = changeDepartment(
    first.version,
    departmentOf(departmentId, [periodOf("2027-04-01", null)], {
      expected_revision: 1,
      organization_id: otherOrganizationId,
    }),
  )
  expect(departmentOrganizationFixed).toBeInstanceOf(ConflictError)
  expect(departmentOrganizationFixed).toMatchObject({ code: "department_organization_fixed" })
  const departmentRevisionConflict = changeDepartment(
    first.version,
    departmentOf(departmentId, [periodOf("2027-04-01", null)]),
  )
  expect(departmentRevisionConflict).toBeInstanceOf(ConflictError)
  expect(departmentRevisionConflict).toMatchObject({ code: "department_revision_conflict" })
})

test("メモの対象は変えず、取り下げたメモには版を足さない", () => {
  const note = {
    id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
    expected_revision: 0,
    organization_id: organizationId,
    department_id: null,
    body: "Decisions go through the purchasing manager.",
    status: "active" as const,
    reason: "Meeting memo",
  }
  const first = changeOrganizationNote(null, note)
  if (first instanceof ApplicationError) {
    throw new Error(first.code)
  }
  const organizationNoteSubjectFixed = changeOrganizationNote(first.version, {
    ...note,
    expected_revision: 1,
    department_id: departmentId,
  })
  expect(organizationNoteSubjectFixed).toBeInstanceOf(ConflictError)
  expect(organizationNoteSubjectFixed).toMatchObject({ code: "organization_note_subject_fixed" })
  const retracted = changeOrganizationNote(first.version, {
    ...note,
    expected_revision: 1,
    status: "retracted",
  })
  if (retracted instanceof ApplicationError) {
    throw new Error(retracted.code)
  }
  const organizationNoteRetracted = changeOrganizationNote(retracted.version, {
    ...note,
    expected_revision: 2,
  })
  expect(organizationNoteRetracted).toBeInstanceOf(ConflictError)
  expect(organizationNoteRetracted).toMatchObject({ code: "organization_note_retracted" })
})

test("外部リンクを省いた版は前の版の外部リンクを引き継ぎ、空の並びで外し、新しい外部リンクだけを確かめ直す", () => {
  const crm = { kind: "crm-account", id: "A-1" }
  const page = { kind: "doc-page", id: "p-1" }
  const first = changeOrganization(null, organizationOf({ links: [crm] }))
  if (first instanceof ApplicationError) {
    throw new Error(first.code)
  }
  expect(first.claimedLinks(null)).toEqual([crm])
  const renamed = changeOrganization(
    first.version,
    organizationOf({ expected_revision: 1, name: "Renamed" }),
  )
  if (renamed instanceof ApplicationError) {
    throw new Error(renamed.code)
  }
  expect(renamed.version.links).toEqual([crm])
  const linked = changeOrganization(
    renamed.version,
    organizationOf({ expected_revision: 2, links: [crm, page] }),
  )
  if (linked instanceof ApplicationError) {
    throw new Error(linked.code)
  }
  expect(linked.claimedLinks(renamed)).toEqual([page])
  const cleared = changeOrganization(
    linked.version,
    organizationOf({ expected_revision: 3, links: [] }),
  )
  if (cleared instanceof ApplicationError) {
    throw new Error(cleared.code)
  }
  expect(cleared.version.links).toEqual([])
  expect(first.isRecordOf(new OrganizationChangeValue(organizationOf()))).toBe(true)
  expect(first.isRecordOf(new OrganizationChangeValue(organizationOf({ links: [] })))).toBe(false)
})

test("登録は名称を別名から除いて作り、名称の一致では足さず、足すものが無ければ版を足さない", () => {
  const crm = { kind: "crm-account", id: "A-1" }
  const registration = new OrganizationRegistrationValue({
    name: "Example",
    aliases: ["Example", "Ex"],
    links: [crm],
    reason: "Import",
  })
  expect(OrganizationEntity.register(organizationId, registration).version).toMatchObject({
    name: "Example",
    aliases: ["Ex"],
    links: [crm],
  })
  const current = new OrganizationEntity({
    version: new OrganizationChangeValue(
      organizationOf({ name: "Example", aliases: ["Ex"], links: [crm] }),
    ),
  })
  expect(current.absorb(registration)).toBeNull()
  const absorbed = new OrganizationEntity({
    version: new OrganizationChangeValue(organizationOf()),
  }).absorb(registration)
  if (absorbed === null || absorbed instanceof ApplicationError) {
    throw new Error("not absorbed")
  }
  expect(absorbed.version).toMatchObject({
    name: "Example Holdings",
    aliases: ["Example", "Ex"],
    links: [crm],
    expected_revision: 1,
  })
})

test("相手の仕事と規模を省いた版と登録の版は前の版の値を引き継ぎ、null で一つずつ外す", () => {
  const known = {
    website: "https://example.com",
    region: "Tokyo",
    industry: "Printing",
    employee_count: 30,
    capital_yen: 10_000_000,
    established_year: 1998,
    representative_name: "Example Taro",
    annual_revenue_yen: 500_000_000,
    fiscal_year_end_month: 3,
  }
  const plain = changeOrganization(null, organizationOf())
  const first = changeOrganization(null, organizationOf(known))
  if (plain instanceof ApplicationError || first instanceof ApplicationError) {
    throw new Error("not opened")
  }
  // 誰も入れていない項目は、版に現れない。
  expect(JSON.parse(JSON.stringify(plain.version))).not.toHaveProperty("website")
  const renamed = changeOrganization(
    first.version,
    organizationOf({ expected_revision: 1, name: "Renamed" }),
  )
  if (renamed instanceof ApplicationError) {
    throw new Error(renamed.code)
  }
  expect(renamed.version).toMatchObject(known)
  const absorbed = renamed.absorb(
    new OrganizationRegistrationValue({
      name: "Renamed",
      aliases: [],
      links: [{ kind: "crm-account", id: "A-1" }],
      reason: "Import",
    }),
  )
  if (absorbed === null || absorbed instanceof ApplicationError) {
    throw new Error("not absorbed")
  }
  expect(absorbed.version).toMatchObject({ ...known, expected_revision: 2 })
  const cleared = changeOrganization(
    absorbed.version,
    organizationOf({ expected_revision: 3, region: null, employee_count: 31 }),
  )
  if (cleared instanceof ApplicationError) {
    throw new Error(cleared.code)
  }
  expect(cleared.version).toMatchObject({ ...known, region: null, employee_count: 31 })
  // 省いた依頼の再送は、保存した版が引き継いだ値と比べる。
  const repeated = organizationOf({ expected_revision: 1, name: "Renamed" })
  expect(renamed.isRecordOf(new OrganizationChangeValue(repeated))).toBe(true)
  expect(
    renamed.isRecordOf(new OrganizationChangeValue({ ...repeated, industry: "Publishing" })),
  ).toBe(false)
})

test("名称の読みは省くと引き継ぎ、名称を変えた版で省くと、前の名称の読みを引き継がない", () => {
  const first = changeOrganization(null, organizationOf({ name_kana: "エグザンプル" }))
  if (first instanceof ApplicationError) {
    throw new Error(first.code)
  }
  const next = (extra: Parameters<typeof organizationOf>[0]) => {
    const command = organizationOf({ expected_revision: 1, ...extra })
    const organization = changeOrganization(first.version, command)
    if (organization instanceof ApplicationError) {
      throw new Error(organization.code)
    }
    expect(organization.isRecordOf(new OrganizationChangeValue(command))).toBe(true)
    return organization.version.name_kana ?? null
  }
  expect(next({ region: "Tokyo" })).toBe("エグザンプル")
  expect(next({ name_kana: null })).toBeNull()
  expect(next({ name: "Renamed" })).toBeNull()
  expect(next({ name: "Renamed", name_kana: "リネームド" })).toBe("リネームド")
})
