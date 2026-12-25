import { CalendarDateValue } from "@open-base/core/company/kernel/domain/values/calendar-date.value"
import { CompanyIdValue } from "@open-base/core/company/kernel/domain/values/company-id.value"
import { CompanyOrganizationIdValue } from "@open-base/core/company/kernel/domain/values/company-organization-id.value"
import { CompanyChangeValue } from "@open-base/core/company/revision/domain/values/company-change.value"
import { CompanyResourceJournal } from "@open-base/core/company/revision/interface/operations/company-resource-journal"
import { createContext } from "@open-base/core/lib/database/create-context"
import type { CompanyResourceDraft } from "@open-base/core/company/revision/domain/values/company-resource-draft.value"

type Props = Readonly<{
  actorAccountId: string
  recordedAt: number
}>

type RootPeriod = Readonly<{
  period_id: string
  organization_unit_id: string
  code: string
  official_name: string
  starts_on: string
}>

/**
 * migrationが作る最上位の組織を、2020-01-01から存在した組織として公開履歴へ結び付ける。
 *
 * 会社の初期化を通さずに従業員を用意するテスト専用の入口である。製品では会社の初期化が結び付ける。
 */
export async function publishCompanyRoot(database: D1Database, props: Props) {
  const root = await database
    .prepare(
      `SELECT period_id, organization_unit_id, code, official_name, starts_on
       FROM company_organization_unit_period_versions WHERE kind = 'COMPANY' AND revision = 1`,
    )
    .first<RootPeriod>()
  const companyRevision = await database
    .prepare("SELECT revision FROM company_organizations WHERE id = ?1")
    .bind(CompanyOrganizationIdValue.DEFAULT)
    .first<number>("revision")
  if (root === null || companyRevision === null) {
    throw new Error("company root missing")
  }

  const original: CompanyResourceDraft = {
    organizationId: CompanyOrganizationIdValue.DEFAULT,
    type: "organization-unit",
    id: root.period_id,
    revision: 1,
    state: "void",
    effectiveFrom: CalendarDateValue.restore(root.starts_on),
    effectiveTo: null,
    attributes: {
      organizationUnitId: root.organization_unit_id,
      code: root.code,
      officialName: root.official_name,
      kind: "COMPANY",
      parentOrganizationUnitId: null,
    },
  }
  const change = CompanyChangeValue.createHistoryBatch({
    commandId: "test-publish-company-root",
    expectedRevision: companyRevision,
    actorAccountId: props.actorAccountId,
    recordedAt: props.recordedAt,
    reason: "Confirmed organization history",
    resources: [
      original,
      {
        ...original,
        revision: 2,
        state: "active",
        effectiveFrom: CalendarDateValue.restore("2020-01-01"),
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

  const operationId = CompanyIdValue.derive("test-publish-company-root", root.period_id)
  await database.batch([
    database
      .prepare(`INSERT INTO company_organization_change_operations
        (id, expected_revision, change_count, applied_count, resulting_revision, status, recorded_at, actor_account_id, reason)
        SELECT ?1, revision, 1, 0, revision + 1, 'PENDING', ?2, ?3, 'Confirmed organization history'
        FROM company_organization_lifecycle_states WHERE id = 1`)
      .bind(operationId, props.recordedAt, props.actorAccountId),
    database
      .prepare(`INSERT INTO company_organization_unit_period_versions
        (period_id, revision, organization_unit_id, code, official_name, kind, parent_organization_unit_id,
         starts_on, ends_on, is_void, recorded_by_action_id, recorded_at)
        VALUES (?1, 2, ?2, ?3, ?4, 'COMPANY', NULL, '2020-01-01', NULL, 0, ?5, ?6)`)
      .bind(
        root.period_id,
        root.organization_unit_id,
        root.code,
        root.official_name,
        operationId,
        props.recordedAt,
      ),
    database
      .prepare(
        "UPDATE company_organization_change_operations SET status = 'COMPLETED' WHERE id = ?1",
      )
      .bind(operationId),
    ...journal.statements,
    journal.commit,
    database
      .prepare(`INSERT INTO company_organization_resource_bindings
        (organization_unit_id, organization_id, recorded_at) VALUES (?1, ?2, ?3)`)
      .bind(root.organization_unit_id, CompanyOrganizationIdValue.DEFAULT, props.recordedAt),
  ])

  return { organizationUnitId: root.organization_unit_id }
}
