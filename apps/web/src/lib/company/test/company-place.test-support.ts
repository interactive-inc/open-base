import { readSchemaSql } from "@open-base/core/lib/database/schema.test-support"
import { CompanyChangeValue } from "@open-base/core/company/revision/domain/values/company-change.value"
import type { ResourceRevisionInput } from "@open-base/core/company/revision/domain/values/resource-revision.value"
import { restoreCalendarDate } from "@open-base/core/company/kernel/domain/definitions/restore-calendar-date.definition"
import { RevisionFixture } from "@open-base/core/company/revision/test/revision-fixture.test-support"
import { createLocalD1Database } from "@system/test/local-d1/create-local-d1-database.test-support"
import { COMPANY_DEFAULT_ORGANIZATION_ID } from "@open-base/core/company/kernel/domain/definitions/company-organization-identity.definition"

/** 法人・拠点・勤務場所と安定した組織IDを持つ、独立した会社台帳を作る。 */
export async function createCompanyPlaceTestContext(schemaSql?: string) {
  const schema = schemaSql ?? readSchemaSql("system-core.sql") + "\n" + readSchemaSql("company.sql")
  const database = await createLocalD1Database({ schema })
  const repository = new RevisionFixture({ database })
  const common: Omit<ResourceRevisionInput, "type" | "id" | "attributes"> = {
    organizationId: COMPANY_DEFAULT_ORGANIZATION_ID,
    revision: 1,
    state: "active",
    effectiveFrom: restoreCalendarDate("2030-01-01"),
    effectiveTo: null,
  }
  const legalEntity: ResourceRevisionInput = {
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
  const site: ResourceRevisionInput = {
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
  const unit: ResourceRevisionInput = {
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
  const workplace: ResourceRevisionInput = {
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
    resources: ReadonlyArray<ResourceRevisionInput>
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
    if (command instanceof Error) throw command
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
    schema,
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
