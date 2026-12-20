import { expect, test } from "vitest"
import { deleteOrganizationDepartment } from "@open-base/core/external/organization/application/delete-organization-department"

const id = crypto.randomUUID()
const organizationId = crypto.randomUUID()
const command = { id, expected_revision: 1 }
const unreferenced = {} as D1PreparedStatement
const preparation = { unreferenced: () => [unreferenced] }

type Result =
  | { id: string; deleted_revisions: number }
  | "catalog_record_unavailable"
  | "catalog_revision_conflict"
  | "catalog_record_referenced"
  | "reference_unavailable"

function fake(result: Result = { id, deleted_revisions: 1 }) {
  const calls: unknown[] = []
  const departments = {
    delete: async (
      command: unknown,
      organization: string,
      references: readonly D1PreparedStatement[],
    ) => {
      calls.push({ command, organization, references })
      return result
    },
  }
  return { context: { departments }, calls }
}
test("組織の部署だけを、所属と連絡先の参照の確かめと同じバッチで消す", async () => {
  const { context, calls } = fake()
  expect(await deleteOrganizationDepartment(context, command, organizationId, preparation)).toEqual(
    { id, deleted_revisions: 1 },
  )
  expect(calls).toEqual([{ command, organization: organizationId, references: [unreferenced] }])
})

test("別の組織の部署は無い部署、親や統合先や他の業務の参照が残る部署は参照として返す", async () => {
  const run = (result: Result) =>
    deleteOrganizationDepartment(fake(result).context, command, organizationId, preparation)
  expect(await run("catalog_record_unavailable")).toBe("department_not_found")
  expect(await run("catalog_revision_conflict")).toBe("department_revision_conflict")
  expect(await run("catalog_record_referenced")).toBe("department_referenced")
  expect(await run("reference_unavailable")).toBe("department_referenced")
})
