import { COMPANY_PERMISSION_KEYS } from "@open-base/core/company/workforce/permissions"
import { createContext } from "@open-base/core/lib/database/create-context"
import { unitContext } from "@open-base/core/lib/database/context.test-support"
import { expect, vi, test } from "vitest"
import { UpdateOrganizationProfile } from "@open-base/core/company/organization/application/update-organization-profile"
import { CompanyForbiddenError } from "@open-base/core/company/kernel/domain/errors"
import { CompanyActorValue } from "@open-base/core/company/workforce/domain/values/company-actor.value"
import { OrganizationProfileChangeRepository } from "@open-base/core/company/organization/infrastructure/repositories/organization-profile-change.repository"
import { createLocalD1Database } from "@tests/system/create-local-d1-database.test-support"
import { CompanyOrganizationIdValue } from "@open-base/core/company/kernel/domain/values/company-organization-id.value"

test("別organizationへのプロフィール変更を保存前に拒否する", async () => {
  const organizationProfileChangeRepository = new OrganizationProfileChangeRepository(
    createContext(await createLocalD1Database({ schema: "SELECT 1;" })),
  )
  const write = vi.spyOn(OrganizationProfileChangeRepository.prototype, "change")
  const update = new UpdateOrganizationProfile(unitContext, {
    organizationProfileChangeRepository,
  })
  try {
    expect(
      await update.execute({
        actor: CompanyActorValue.restore({
          accountId: "5b3d7ccc-33e7-4afb-935e-d89535c31674",
          employeeId: null,
          organizationIds: ["01900060-0000-7000-8000-12268fccf2cc"],
          capabilities: ["company:read", "company:write"],
          permissions: COMPANY_PERMISSION_KEYS,
        }),
        now: new Date("2026-09-07T03:00:00.000Z"),
        businessTimeZone: "Asia/Tokyo",
        commandId: "profile:scope",
        name: "Company",
        representativeName: "Representative",
        locale: "ja-JP",
        timeZone: "Asia/Tokyo",
        fiscalYearStartMonth: 4,
        version: {
          organizationId: CompanyOrganizationIdValue.DEFAULT,
          organizationRevision: 0,
          resourceId: null,
          resourceRevision: 0,
          effectiveOn: "2026-09-07",
          effectiveTo: null,
          sourceFingerprint: "0".repeat(64),
        },
        reason: "Confirmed profile",
      }),
    ).toBeInstanceOf(CompanyForbiddenError)
    expect(write).not.toHaveBeenCalled()
  } finally {
    write.mockRestore()
  }
})
