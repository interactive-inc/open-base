import { ConflictError, NotFoundError } from "@open-base/core/lib/errors"
import {
  fakeWriteEffect,
  repositoryFake,
  unitContext,
} from "@open-base/core/lib/database/context.test-support"
import { OrganizationRepository } from "@open-base/core/external/organization/infrastructure/repositories/organization.repository"
import { OrganizationDepartmentRepository } from "@open-base/core/external/organization/infrastructure/repositories/organization-department.repository"
import { expect, test } from "vitest"
import { RecordOrganizationDepartment } from "@open-base/core/external/organization/application/record-organization-department"
import type { DepartmentEntity } from "@open-base/core/external/organization/domain/entities/department.entity"
import type { DepartmentCommand } from "@open-base/core/external/organization/domain/values/organization-change.value"
import {
  departmentOf,
  organizationId,
  periodOf,
} from "@open-base/core/external/organization/test/organization.test-support"

const parent = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa"
const child = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb"
const guard = fakeWriteEffect({ name: "tree" })

function fake(
  state: {
    latest?: DepartmentCommand
    tree?: DepartmentCommand[] | ConflictError
    revisions?: number
    organization?: boolean
  } = {},
) {
  const saved: Array<{ department: DepartmentEntity; references: readonly object[] }> = []
  const checked: Array<[string, number]> = []
  const context = {
    organizationsRepository: repositoryFake(OrganizationRepository, {
      exists: async () => state.organization ?? true,
    }),
    departmentsRepository: repositoryFake(OrganizationDepartmentRepository, {
      load: async () => ({ replay: null, latest: state.latest ?? null }),
      readTree: async () =>
        state.tree instanceof ConflictError
          ? state.tree
          : { departments: state.tree ?? [], revisions: state.revisions ?? 0 },
      requireTreeUnchanged: (id: string, revisions: number) => {
        checked.push([id, revisions])
        return guard
      },
      save: async (department: DepartmentEntity, _key: string, references: readonly object[]) => {
        saved.push({ department, references })
        return { id: department.id, revision: department.baseRevision + 1 }
      },
    }),
  }
  return { context, saved, checked }
}

const root = departmentOf(parent, [periodOf("2027-04-01", null)])

test("組織の木に差し替えて確かめ、読んだ木が変わっていないことを同じバッチで確かめる", async () => {
  const { context, saved, checked } = fake({ tree: [root], revisions: 3 })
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
  expect(checked).toEqual([[organizationId, 3]])
  expect(saved[0]?.references).toEqual([guard])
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
