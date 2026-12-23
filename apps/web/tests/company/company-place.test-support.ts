import { CompanyChangeValue } from "@open-base/core/company/revision/domain/values/company-change.value"
import { CalendarDateValue } from "@open-base/core/company/kernel/domain/values/calendar-date.value"
import { RevisionFixture } from "@open-base/core/company/revision/test/revision-fixture.test-support"
import { createUnregisteredCompanyDatabase } from "@tests/company/create-unregistered-company-database.test-support"
import { CompanyOrganizationIdValue } from "@open-base/core/company/kernel/domain/values/company-organization-id.value"
import type { CompanyResourceDraft } from "@open-base/core/company/revision/domain/values/company-resource-draft.value"

/** 法人・拠点・勤務場所と安定した組織IDを持つ、独立した会社台帳を作る。 */
export async function createCompanyPlaceTestContext() {
  const database = await createUnregisteredCompanyDatabase()
  const repository = new RevisionFixture({ database })
  const common: Omit<CompanyResourceDraft, "type" | "id" | "attributes"> = {
    organizationId: CompanyOrganizationIdValue.DEFAULT,
    revision: 1,
    state: "active",
    effectiveFrom: CalendarDateValue.restore("2030-01-01"),
    effectiveTo: null,
  }
  const legalEntity: CompanyResourceDraft = {
    ...common,
    type: "legal-entity",
    id: "legal:primary",
    attributes: {
      officialName: "Example Company",
      jurisdictionCountryCode: "JP",
      registrationNumber: null,
      defaultCurrencyCode: "JPY",
    },
  }
  const site: CompanyResourceDraft = {
    ...common,
    type: "site",
    id: "site:office",
    attributes: {
      code: "OFFICE",
      officialName: "Office",
      legalEntityId: legalEntity.id,
      kind: "physical",
      timeZone: "UTC",
      countryCode: "JP",
    },
  }
  const unit: CompanyResourceDraft = {
    ...common,
    type: "organization-unit",
    id: "0190005f-0000-7000-8000-0e0100000001",
    attributes: {
      organizationUnitId: "0190005f-0000-7000-8000-3d39a82ae356",
      code: "ROOT",
      officialName: "Company",
      kind: "COMPANY",
      parentOrganizationUnitId: null,
    },
  }
  const workplace: CompanyResourceDraft = {
    ...common,
    type: "workplace",
    id: "workplace:office",
    attributes: {
      code: "OFFICE",
      officialName: "Office",
      siteId: site.id,
      kind: "office",
      organizationUnitId: "0190005f-0000-7000-8000-3d39a82ae356",
    },
  }
  const resources = [legalEntity, site, unit, workplace]
  const write = async (props: {
    resources: ReadonlyArray<CompanyResourceDraft>
    expectedRevision: number
    commandId?: string
  }) => {
    const command = CompanyChangeValue.create({
      ...props,
      commandId: props.commandId ?? `command:${props.expectedRevision}`,
      actorAccountId: "5b3d7ccc-33e7-4afb-935e-d89535c31674",
      reason: "Confirm place history",
      recordedAt: Date.parse("2030-06-01T00:00:00Z"),
    })
    if (command instanceof Error) {
      throw command
    }
    return repository.write(command)
  }
  const saved = async () => ({
    revisions: (
      await database
        .prepare(
          "SELECT * FROM company_resource_revisions ORDER BY organization_id, resource_type, resource_id, revision",
        )
        .all()
    ).results,
    heads: (
      await database
        .prepare(
          "SELECT * FROM company_resource_heads ORDER BY organization_id, resource_type, resource_id",
        )
        .all()
    ).results,
    organizations: (await database.prepare("SELECT * FROM company_organizations ORDER BY id").all())
      .results,
    receipts: (
      await database
        .prepare("SELECT * FROM company_command_receipts ORDER BY organization_id, command_id")
        .all()
    ).results,
  })
  return {
    database,
    repository,
    common,
    legalEntity,
    site,
    unit,
    workplace,
    resources,
    write,
    saved,
  }
}
