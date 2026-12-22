import { ConflictError, NotFoundError } from "@open-base/core/lib/errors"
import { repositoryFake, unitContext } from "@open-base/core/lib/database/context.test-support"
import { OrganizationDepartmentRepository } from "@open-base/core/external/organization/infrastructure/repositories/organization-department.repository"
import { expect, test } from "vitest"
import { DeleteOrganizationDepartment } from "@open-base/core/external/organization/application/delete-organization-department"

const id = crypto.randomUUID()
const organizationId = crypto.randomUUID()
const command = { id, expected_revision: 1 }

type Result = { id: string; deleted_revisions: number } | NotFoundError | ConflictError

function fake(result: Result = { id, deleted_revisions: 1 }, known = true) {
  const calls: unknown[] = []
  const departments = {
    exists: async () => known,
    delete: async (command: unknown, organization: string) => {
      calls.push({ command, organization })
      return result
    },
  }
  return {
    context: {
      departmentsRepository: repositoryFake(OrganizationDepartmentRepository, departments),
    },
    calls,
  }
}
test("参照が無い組織の部署だけを消す", async () => {
  const { context, calls } = fake()
  expect(
    await new DeleteOrganizationDepartment(unitContext, context).execute({
      ...command,
      organizationId,
      isReferenced: false,
    }),
  ).toEqual({ id, deleted_revisions: 1 })
  expect(calls).toEqual([{ command, organization: organizationId }])
})

test("別の組織の部署は無い部署、親や統合先や他の業務の参照が残る部署は参照として返す", async () => {
  const run = (result: Result) =>
    new DeleteOrganizationDepartment(unitContext, fake(result).context).execute({
      ...command,
      organizationId,
      isReferenced: false,
    })
  const departmentNotFound = await run(new NotFoundError("catalog_record_unavailable"))
  expect(departmentNotFound).toBeInstanceOf(NotFoundError)
  expect(departmentNotFound).toMatchObject({ code: "department_not_found" })
  const departmentRevisionConflict = await run(new ConflictError("catalog_revision_conflict"))
  expect(departmentRevisionConflict).toBeInstanceOf(ConflictError)
  expect(departmentRevisionConflict).toMatchObject({ code: "department_revision_conflict" })
  const departmentReferenced = await run(new ConflictError("catalog_record_referenced"))
  expect(departmentReferenced).toBeInstanceOf(ConflictError)
  expect(departmentReferenced).toMatchObject({ code: "department_referenced" })
  const used = fake()
  const departmentReferenced2 = await new DeleteOrganizationDepartment(
    unitContext,
    used.context,
  ).execute({ ...command, organizationId, isReferenced: true })
  expect(used.calls).toEqual([])
  expect(departmentReferenced2).toBeInstanceOf(ConflictError)
  expect(departmentReferenced2).toMatchObject({ code: "department_referenced" })
  // 別の組織の部署は、参照が残っていても無い部署として返す。
  const elsewhere = await new DeleteOrganizationDepartment(
    unitContext,
    fake(undefined, false).context,
  ).execute({ ...command, organizationId, isReferenced: true })
  expect(elsewhere).toBeInstanceOf(NotFoundError)
  expect(elsewhere).toMatchObject({ code: "department_not_found" })
})
