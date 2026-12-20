import { expect, test } from "vitest"
import { saveOrganizationDepartment } from "@open-base/core/external/organization/application/save-organization-department"
import type { DepartmentEntity } from "@open-base/core/external/organization/domain/entities/department.entity"
import type { DepartmentCommand } from "@open-base/core/external/organization/domain/organization-command"
import {
  departmentOf,
  organizationId,
  periodOf,
} from "@open-base/core/external/organization/domain/organization.test-support"

const parent = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa"
const child = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb"
const guard = { name: "tree" } as unknown as D1PreparedStatement

function fake(
  state: {
    latest?: DepartmentCommand
    tree?: DepartmentCommand[] | "overflow"
    revisions?: number
    organization?: boolean
  } = {},
) {
  const saved: Array<{ department: DepartmentEntity; references: readonly D1PreparedStatement[] }> =
    []
  const checked: Array<[string, number]> = []
  const context = {
    organizations: { exists: async () => state.organization ?? true },
    departments: {
      load: async () => ({ replay: null, latest: state.latest ?? null }),
      readTree: async () =>
        state.tree === "overflow"
          ? ("overflow" as const)
          : { departments: state.tree ?? [], revisions: state.revisions ?? 0 },
      requireTreeUnchanged: (id: string, revisions: number) => {
        checked.push([id, revisions])
        return guard
      },
      save: async (
        department: DepartmentEntity,
        _key: string,
        references: readonly D1PreparedStatement[],
      ) => {
        saved.push({ department, references })
        return { id: department.snapshot.id, revision: department.snapshot.expected_revision + 1 }
      },
    },
  }
  return { context, saved, checked }
}

const root = departmentOf(parent, [periodOf("2027-04-01", null)])

test("組織の木に差し替えて確かめ、読んだ木が変わっていないことを同じバッチで確かめる", async () => {
  const { context, saved, checked } = fake({ tree: [root], revisions: 3 })
  const department = departmentOf(child, [periodOf("2027-04-01", null, { parent_id: parent })])
  expect(await saveOrganizationDepartment(context, department, "key")).toEqual({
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
  expect(await saveOrganizationDepartment(context, moved, "key")).toBe("department_cycle")
  expect(saved).toEqual([])
})

test("親の期間に覆われない子と知らない親を拒否する", async () => {
  const closed = departmentOf(parent, [periodOf("2027-04-01", "2028-04-01")], {
    ending: { type: "closed" },
  })
  const { context } = fake({ tree: [closed] })
  expect(
    await saveOrganizationDepartment(
      context,
      departmentOf(child, [periodOf("2027-04-01", null, { parent_id: parent })]),
      "key",
    ),
  ).toBe("department_parent_period_uncovered")
  const empty = fake()
  expect(
    await saveOrganizationDepartment(
      empty.context,
      departmentOf(child, [periodOf("2027-04-01", null, { parent_id: parent })]),
      "key",
    ),
  ).toBe("department_parent_outside_organization")
})

test("記録の無い組織と上限を超える組織には部署を足さない", async () => {
  expect(await saveOrganizationDepartment(fake({ organization: false }).context, root, "key")).toBe(
    "organization_not_found",
  )
  expect(await saveOrganizationDepartment(fake({ tree: "overflow" }).context, root, "key")).toBe(
    "organization_department_limit",
  )
})
