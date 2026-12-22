import { ConflictError, NotFoundError } from "@open-base/core/lib/errors"
import { repositoryFake, unitContext } from "@open-base/core/lib/database/context.test-support"
import { OrganizationRepository } from "@open-base/core/external/organization/infrastructure/repositories/organization.repository"
import { expect, test } from "vitest"
import { DeleteOrganization } from "@open-base/core/external/organization/application/delete-organization"

const id = crypto.randomUUID()
const command = { id, expected_revision: 2 }

function fake(
  result: { id: string; deleted_revisions: number } | NotFoundError | ConflictError = {
    id,
    deleted_revisions: 2,
  },
) {
  const deleted: unknown[] = []
  const context = {
    organizationsRepository: repositoryFake(OrganizationRepository, {
      delete: async (command: unknown) => {
        deleted.push(command)
        return result
      },
    }),
  }
  return { context, deleted }
}

test("参照が無い記録を、理由を求めずに全ての版ごと消す", async () => {
  const { context, deleted } = fake()
  expect(
    await new DeleteOrganization(unitContext, {
      ...context,
    }).execute({ ...command, isReferenced: false }),
  ).toEqual({
    id,
    deleted_revisions: 2,
  })
  expect(deleted).toEqual([command])
})

test("無い記録、古い版、参照が残る記録を符号で分ける", async () => {
  const organizationNotFound = await new DeleteOrganization(unitContext, {
    ...fake(new NotFoundError("catalog_record_unavailable")).context,
  }).execute({ ...command, isReferenced: false })
  expect(organizationNotFound).toBeInstanceOf(NotFoundError)
  expect(organizationNotFound).toMatchObject({ code: "organization_not_found" })
  const organizationRevisionConflict = await new DeleteOrganization(unitContext, {
    ...fake(new ConflictError("catalog_revision_conflict")).context,
  }).execute({ ...command, isReferenced: false })
  expect(organizationRevisionConflict).toBeInstanceOf(ConflictError)
  expect(organizationRevisionConflict).toMatchObject({ code: "organization_revision_conflict" })
  const organizationReferenced = await new DeleteOrganization(unitContext, {
    ...fake(new ConflictError("catalog_record_referenced")).context,
  }).execute({ ...command, isReferenced: false })
  expect(organizationReferenced).toBeInstanceOf(ConflictError)
  expect(organizationReferenced).toMatchObject({ code: "organization_referenced" })
  const used = fake()
  const organizationReferenced2 = await new DeleteOrganization(unitContext, used.context).execute({
    ...command,
    isReferenced: true,
  })
  expect(used.deleted).toEqual([])
  expect(organizationReferenced2).toBeInstanceOf(ConflictError)
  expect(organizationReferenced2).toMatchObject({ code: "organization_referenced" })
  await expect(
    new DeleteOrganization(unitContext, {
      ...fake().context,
    }).execute({ id: "not-a-uuid", expected_revision: 1, isReferenced: false }),
  ).rejects.toThrow()
})
