import { ConflictError, NotFoundError } from "@open-base/core/lib/errors"
import { repositoryFake, unitContext } from "@open-base/core/lib/database/context.test-support"
import { LicenseAssignmentRepository } from "@open-base/core/asset/license/infrastructure/repositories/license-assignment.repository"
import { LicenseRepository } from "@open-base/core/asset/license/infrastructure/repositories/license.repository"
import { expect, test } from "vitest"
import { DeleteLicense } from "@open-base/core/asset/license/application/delete-license"
import { DeleteLicenseAssignment } from "@open-base/core/asset/license/application/delete-license-assignment"

type Result = Awaited<ReturnType<LicenseRepository["delete"]>>

const fake = (result: Result) => ({ delete: async () => result })
const command = { id: crypto.randomUUID(), expected_revision: 2 }

test("契約を読んだ版で消し、割当が残る契約は参照として断る", async () => {
  expect(
    await new DeleteLicense(unitContext, {
      licenseRepository: repositoryFake(
        LicenseRepository,
        fake({ id: command.id, deleted_revisions: 2 }),
      ),
    }).execute(command),
  ).toEqual({
    id: command.id,
    deleted_revisions: 2,
  })
  for (const [result, constructor, code] of [
    [new NotFoundError("catalog_record_unavailable"), NotFoundError, "license_unavailable"],
    [new ConflictError("catalog_revision_conflict"), ConflictError, "license_revision_conflict"],
    [new ConflictError("catalog_record_referenced"), ConflictError, "license_referenced"],
  ] as const) {
    expect(
      await new DeleteLicense(unitContext, {
        licenseRepository: repositoryFake(LicenseRepository, fake(result)),
      }).execute(command),
    ).toMatchObject({ constructor, code })
  }
})

test("割当を回収の版も含めて読んだ版で消す", async () => {
  expect(
    await new DeleteLicenseAssignment(unitContext, {
      licenseAssignmentRepository: repositoryFake(
        LicenseAssignmentRepository,
        fake({ id: command.id, deleted_revisions: 2 }),
      ),
    }).execute(command),
  ).toEqual({ id: command.id, deleted_revisions: 2 })
  expect(
    await new DeleteLicenseAssignment(unitContext, {
      licenseAssignmentRepository: repositoryFake(
        LicenseAssignmentRepository,
        fake(new NotFoundError("catalog_record_unavailable")),
      ),
    }).execute(command),
  ).toMatchObject({ constructor: NotFoundError, code: "license_assignment_unavailable" })
  expect(
    await new DeleteLicenseAssignment(unitContext, {
      licenseAssignmentRepository: repositoryFake(
        LicenseAssignmentRepository,
        fake(new ConflictError("catalog_revision_conflict")),
      ),
    }).execute(command),
  ).toMatchObject({ constructor: ConflictError, code: "license_assignment_revision_conflict" })
})
