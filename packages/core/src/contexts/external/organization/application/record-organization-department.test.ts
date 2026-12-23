import { ConflictError, NotFoundError } from "@open-base/core/lib/errors"
import { repositoryFake, unitContext } from "@open-base/core/lib/database/context.test-support"
import { OrganizationRepository } from "@open-base/core/external/organization/infrastructure/repositories/organization.repository"
import { OrganizationDepartmentRepository } from "@open-base/core/external/organization/infrastructure/repositories/organization-department.repository"
import { expect, test } from "vitest"
import { RecordOrganizationDepartment } from "@open-base/core/external/organization/application/record-organization-department"
import { DepartmentEntity } from "@open-base/core/external/organization/domain/entities/department.entity"
import { DepartmentChangeValue } from "@open-base/core/external/organization/domain/values/department-change.value"
import {
  departmentOf,
  organizationId,
  periodOf,
} from "@open-base/core/external/organization/test/organization.test-support"

const parent = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa"
const child = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb"

type Fields = ReturnType<typeof departmentOf>

const entityOf = (fields: Fields) =>
  new DepartmentEntity({ version: new DepartmentChangeValue(fields) })

function fake(
  state: {
    latest?: Fields
    tree?: Fields[] | ConflictError
    revisions?: number
    organization?: boolean
  } = {},
) {
  const saved: Array<{ department: DepartmentEntity; treeRevisions: number }> = []
  const context = {
    organizationsRepository: repositoryFake(OrganizationRepository, {
      exists: async () => state.organization ?? true,
    }),
    departmentsRepository: repositoryFake(OrganizationDepartmentRepository, {
      load: async () => ({ replay: null, latest: state.latest ? entityOf(state.latest) : null }),
      readTree: async () =>
        state.tree instanceof ConflictError
          ? state.tree
          : { departments: (state.tree ?? []).map(entityOf), revisions: state.revisions ?? 0 },
      save: async (department: DepartmentEntity, _key: string, treeRevisions: number) => {
        saved.push({ department, treeRevisions })
        return { id: department.id, revision: department.revision }
      },
    }),
  }
  return { context, saved }
}

const root = departmentOf(parent, [periodOf("2027-04-01", null)])

test("組織の木に差し替えて確かめ、読んだ木の版の数を保存に渡す", async () => {
  const { context, saved } = fake({ tree: [root], revisions: 3 })
  const department = departmentOf(child, [periodOf("2027-04-01", null, { parent_id: parent })])
  expect(
    await new RecordOrganizationDepartment(unitContext, context).execute({
      ...department,
      key: "key",
    }),
  ).toEqual({
    id: child,
    revision: 1,
  })
  expect(saved[0]?.department.version.organization_id).toBe(organizationId)
  expect(saved[0]?.treeRevisions).toBe(3)
})

test("保存する版で前の版を置き換えてから循環を確かめる", async () => {
  const below = departmentOf(child, [periodOf("2027-04-01", null, { parent_id: parent })])
  const { context, saved } = fake({ latest: root, tree: [root, below] })
  const moved = departmentOf(
    parent,
    [periodOf("2027-04-01", "2028-04-01"), periodOf("2028-04-01", null, { parent_id: child })],
    { expected_revision: 1 },
  )
  const departmentCycle = await new RecordOrganizationDepartment(unitContext, context).execute({
    ...moved,
    key: "key",
  })
  expect(departmentCycle).toBeInstanceOf(ConflictError)
  expect(departmentCycle).toMatchObject({ code: "department_cycle" })
  expect(saved).toEqual([])
})

test("親の期間に覆われない子と知らない親を拒否する", async () => {
  const closed = departmentOf(parent, [periodOf("2027-04-01", "2028-04-01")], {
    ending: { type: "closed" },
  })
  const { context } = fake({ tree: [closed] })
  const departmentParentPeriodUncovered = await new RecordOrganizationDepartment(
    unitContext,
    context,
  ).execute({
    ...departmentOf(child, [periodOf("2027-04-01", null, { parent_id: parent })]),
    key: "key",
  })
  expect(departmentParentPeriodUncovered).toBeInstanceOf(ConflictError)
  expect(departmentParentPeriodUncovered).toMatchObject({
    code: "department_parent_period_uncovered",
  })
  const empty = fake()
  const departmentParentOutsideOrganization = await new RecordOrganizationDepartment(
    unitContext,
    empty.context,
  ).execute({
    ...departmentOf(child, [periodOf("2027-04-01", null, { parent_id: parent })]),
    key: "key",
  })
  expect(departmentParentOutsideOrganization).toBeInstanceOf(ConflictError)
  expect(departmentParentOutsideOrganization).toMatchObject({
    code: "department_parent_outside_organization",
  })
})

test("記録の無い組織と上限を超える組織には部署を足さない", async () => {
  const organizationNotFound = await new RecordOrganizationDepartment(
    unitContext,
    fake({ organization: false }).context,
  ).execute({
    ...root,
    key: "key",
  })
  expect(organizationNotFound).toBeInstanceOf(NotFoundError)
  expect(organizationNotFound).toMatchObject({ code: "organization_not_found" })
  const organizationDepartmentLimit = await new RecordOrganizationDepartment(
    unitContext,
    fake({ tree: new ConflictError("organization_department_limit") }).context,
  ).execute({
    ...root,
    key: "key",
  })
  expect(organizationDepartmentLimit).toBeInstanceOf(ConflictError)
  expect(organizationDepartmentLimit).toMatchObject({ code: "organization_department_limit" })
})
