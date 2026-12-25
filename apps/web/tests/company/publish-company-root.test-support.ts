import { CalendarDateValue } from "@open-base/core/company/kernel/domain/values/calendar-date.value"
import { CompanyIdValue } from "@open-base/core/company/kernel/domain/values/company-id.value"
import { CompanyOrganizationIdValue } from "@open-base/core/company/kernel/domain/values/company-organization-id.value"
import { CompanyChangeValue } from "@open-base/core/company/revision/domain/values/company-change.value"
import { CompanyResourceJournal } from "@open-base/core/company/revision/interface/operations/company-resource-journal"
import { createContext } from "@open-base/core/lib/database/create-context"

type Props = Readonly<{
  actorAccountId: string
  recordedAt: number
}>

/** 会社の初期化を通さずに従業員を用意する試験のために、2020-01-01 からある最上位の組織を台帳へ書く。 */
export async function publishCompanyRoot(database: D1Database, props: Props) {
  const companyRevision = await database
    .prepare("SELECT revision FROM company_organizations WHERE id = ?1")
    .bind(CompanyOrganizationIdValue.DEFAULT)
    .first<number>("revision")
  if (companyRevision === null) {
    throw new Error("company missing")
  }

  const organizationUnitId = CompanyIdValue.derive("organization-unit", "test-company-root")
  const change = CompanyChangeValue.create({
    commandId: "test-publish-company-root",
    expectedRevision: companyRevision,
    actorAccountId: props.actorAccountId,
    recordedAt: props.recordedAt,
    reason: "Confirmed organization history",
    resources: [
      {
        organizationId: CompanyOrganizationIdValue.DEFAULT,
        type: "organization-unit",
        id: CompanyIdValue.derive("organization-unit-period", "test-company-root"),
        revision: 1,
        state: "active",
        effectiveFrom: CalendarDateValue.restore("2020-01-01"),
        effectiveTo: null,
        attributes: {
          organizationUnitId,
          code: "COMPANY",
          officialName: "Company",
          kind: "COMPANY",
          parentOrganizationUnitId: null,
        },
      },
    ],
  })
  if (change instanceof Error) {
    throw change
  }
  const journal = await new CompanyResourceJournal(
    createContext({ env: { DB: database, COMPANY_TIME_ZONE: "Asia/Tokyo" } }),
  ).prepare(change)
  if (journal instanceof Error) {
    throw journal
  }
  await database.batch([...journal.statements, journal.commit])

  return { organizationUnitId }
}
