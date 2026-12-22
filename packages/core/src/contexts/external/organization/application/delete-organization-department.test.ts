import { ConflictError, NotFoundError } from "@open-base/core/lib/errors"
import {
  fakeWriteEffect,
  repositoryFake,
  unitContext,
} from "@open-base/core/lib/database/context.test-support"
import { OrganizationDepartmentRepository } from "@open-base/core/external/organization/infrastructure/repositories/organization-department.repository"
import { expect, test } from "vitest"
import { DeleteOrganizationDepartment } from "@open-base/core/external/organization/application/delete-organization-department"

const id = crypto.randomUUID()
const organizationId = crypto.randomUUID()
const command = { id, expected_revision: 1 }
const unreferenced = fakeWriteEffect({ name: "unreferenced" })
const preparation = { unreferenced: () => [unreferenced] }

type Result = { id: string; deleted_revisions: number } | NotFoundError | ConflictError

function fake(result: Result = { id, deleted_revisions: 1 }) {
  const calls: unknown[] = []
  const departments = {
    delete: async (command: unknown, organization: string, references: readonly object[]) => {
      calls.push({ command, organization, references })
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
test("組織の部署だけを、所属と連絡先の参照の確かめと同じバッチで消す", async () => {
  const { context, calls } = fake()
  expect(
    await new DeleteOrganizationDepartment(unitContext, { ...context, ...preparation }).execute({
      ...command,
      organizationId,
    }),
  ).toEqual({ id, deleted_revisions: 1 })
  expect(calls).toEqual([{ command, organization: organizationId, references: [unreferenced] }])
})

test("別の組織の部署は無い部署、親や統合先や他の業務の参照が残る部署は参照として返す", async () => {
  const run = (result: Result) =>
    new DeleteOrganizationDepartment(unitContext, {
      ...fake(result).context,
      ...preparation,
    }).execute({
      ...command,
      organizationId,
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
  const departmentReferenced2 = await run(new ConflictError("reference_unavailable"))
  expect(departmentReferenced2).toBeInstanceOf(ConflictError)
  expect(departmentReferenced2).toMatchObject({ code: "department_referenced" })
})
