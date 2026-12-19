import { openCompanyResources } from "@open-base/core/company/revision/interface/operations/open-company-resources"
import { openCompanyWorkforceResourceProjection } from "@open-base/core/company/workforce/interface/operations/open-company-workforce-resource-projection"
import { CompanyOrganizationResourceProjectionAdapter } from "@open-base/core/company/organization/infrastructure/adapters/organization/company-organization-resource-projection.adapter"
import { validateCompanyOrganizationChange } from "@open-base/core/company/organization/domain/policies/company-organization.policy"
import type { CompanyResourceType } from "@open-base/core/company/revision/domain/catalogs/company-resource-type.catalog"
import type { CompanyChangeValue } from "@open-base/core/company/revision/domain/values/company-change.value"
import type { CompanyResourceWriteResult } from "@open-base/core/company/revision/interface/ports/company-resources"

export class OrganizationRevisionProjectionAdapter {
  constructor(private readonly c: Readonly<{ database: D1Database }>) {}
  async prepare(change: CompanyChangeValue, fingerprint: string) {
    const invalid = await this.validateOrganization(change)
    if (invalid !== null) return invalid
    const workforce = await openCompanyWorkforceResourceProjection(this.c.database).prepare(
      change,
      fingerprint,
    )
    if (workforce instanceof Error) return workforce
    const organization = await new CompanyOrganizationResourceProjectionAdapter(
      this.c.database,
    ).prepare(change, fingerprint)
    if (organization instanceof Error) return organization
    return [...organization.beforeWorkforce, ...workforce, ...organization.statements]
  }
  private async validateOrganization(
    change: CompanyChangeValue,
  ): Promise<Extract<
    CompanyResourceWriteResult,
    { kind: "conflict" | "invalid" | "unavailable" }
  > | null> {
    const organizationId = change.resources[0]?.organizationId
    if (organizationId === undefined)
      return { kind: "unavailable", cause: new Error("empty organization change") }
    const types: ReadonlyArray<CompanyResourceType> = [
      "legal-entity",
      "site",
      "workplace",
      "employee",
      "employment",
      "organization-unit",
      "assignment",
      "reporting-relation",
      "position",
      "grade",
      "grade-assignment",
      "organizational-office",
      "office-assignment",
      "responsibility",
      "authority-scope",
      "responsibility-assignment",
      "collective-body",
      "collective-body-membership",
      "organizational-authority",
    ]
    const snapshot = await openCompanyResources(this.c).findMany({ organizationId, types })
    if (!snapshot.ok) return { kind: "unavailable", cause: snapshot.cause }
    if (snapshot.organizationRevision !== change.expectedRevision)
      return { kind: "conflict", actualRevision: snapshot.organizationRevision }
    const reportingHistory = await openCompanyResources(this.c).findReportingRelationHistory(
      organizationId,
      snapshot.organizationRevision,
    )
    if (reportingHistory instanceof Error) return { kind: "unavailable", cause: reportingHistory }
    // 取消済みの参照先は現在の一覧に現れない。任用側が指す識別子から過去の版をまとめて取得する。
    const ids = new Set<string>()
    for (const resource of [...snapshot.resources, ...change.resources]) {
      if (resource.state !== "active") continue
      for (const key of [
        "employeeId",
        "employmentId",
        "responsibilityId",
        "holderId",
        "collectiveBodyId",
        "authorityScopeId",
        "organizationalOfficeId",
        "positionId",
        "scopeId",
      ]) {
        const id = resource.readText(key)
        if (id !== null) ids.add(id)
      }
    }
    const periods = await openCompanyResources(this.c).findReferencePeriods(
      organizationId,
      snapshot.organizationRevision,
      [...ids],
    )
    const error = validateCompanyOrganizationChange(
      snapshot.resources,
      change,
      reportingHistory,
      periods,
    )
    if (error !== null) return { kind: "invalid", error }
    return null
  }
}
