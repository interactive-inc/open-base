import type { Context } from "@open-base/core/lib/database/execution-context"
import { ReadCompanyResources } from "@open-base/core/company/revision/interface/queries/read-company-resources"
import { CompanyWorkforceResourceProjection } from "@open-base/core/company/workforce/interface/operations/company-workforce-resource-projection"
import { CompanyAccountResourceProjection } from "@open-base/core/company/profile/interface/operations/company-account-resource-projection"
import { CompanyOrganizationResourceProjectionAdapter } from "@open-base/core/company/organization/infrastructure/adapters/company-organization-resource-projection.adapter"
import { CompanyOrganizationService } from "@open-base/core/company/organization/domain/services/company-organization.service"
import type { CompanyChangeValue } from "@open-base/core/company/revision/domain/values/company-change.value"
import type { CompanyResourceWriteResult } from "@open-base/core/company/revision/domain/values/company-resource-write-result.value"
import type { ResourceRevisionValue } from "@open-base/core/company/revision/domain/values/resource-revision.value"

export class OrganizationRevisionProjectionAdapter {
  constructor(private readonly c: Context) {}
  async prepare(change: CompanyChangeValue, fingerprint: string) {
    const invalid = await this.validateOrganization(change)

    if (invalid !== null) {
      return invalid
    }

    const workforce = await new CompanyWorkforceResourceProjection(this.c).prepare(
      change,
      fingerprint,
    )

    if (workforce instanceof Error) {
      return workforce
    }

    const accounts = new CompanyAccountResourceProjection(this.c).prepare(change)

    if (accounts instanceof Error) {
      return accounts
    }

    const organization = await new CompanyOrganizationResourceProjectionAdapter(this.c).prepare(
      change,
      fingerprint,
    )

    if (organization instanceof Error) {
      return organization
    }

    return [...organization.beforeWorkforce, ...workforce, ...accounts, ...organization.statements]
  }
  private async validateOrganization(
    change: CompanyChangeValue,
  ): Promise<Extract<
    CompanyResourceWriteResult,
    { kind: "conflict" | "invalid" | "unavailable" }
  > | null> {
    const organizationId = change.resources[0]?.organizationId

    if (organizationId === undefined) {
      return { kind: "unavailable", cause: new Error("empty organization change") }
    }

    const types: ReadonlyArray<ResourceRevisionValue["type"]> = [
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

    const snapshot = await new ReadCompanyResources(this.c).findMany({ organizationId, types })

    if (!snapshot.ok) {
      return { kind: "unavailable", cause: snapshot.cause }
    }

    if (snapshot.organizationRevision !== change.expectedRevision) {
      return { kind: "conflict", actualRevision: snapshot.organizationRevision }
    }

    const reportingHistory = await new ReadCompanyResources(this.c).findReportingRelationHistory(
      organizationId,
      snapshot.organizationRevision,
    )

    if (reportingHistory instanceof Error) {
      return { kind: "unavailable", cause: reportingHistory }
    }

    const tenureHistory = await new ReadCompanyResources(this.c).findTenureHistory(
      organizationId,
      snapshot.organizationRevision,
    )

    if (tenureHistory instanceof Error) {
      return { kind: "unavailable", cause: tenureHistory }
    }

    const corrections = await new ReadCompanyResources(this.c).findCorrections(
      organizationId,
      snapshot.organizationRevision,
    )

    if (corrections instanceof Error) {
      return { kind: "unavailable", cause: corrections }
    }

    // 取消済みの参照先は現在の一覧に現れない。任用側が指す識別子から過去の版をまとめて取得する。
    const ids = new Set<string>()

    for (const resource of [...snapshot.resources, ...change.resources]) {
      if (resource.state !== "active") {
        continue
      }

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

        if (id !== null) {
          ids.add(id)
        }
      }
    }

    const references = await new ReadCompanyResources(this.c).findReferencePeriods(
      organizationId,
      snapshot.organizationRevision,
      [...ids],
    )

    const error = new CompanyOrganizationService().validate({
      currentResources: snapshot.resources,
      change,
      reportingHistory,
      tenureHistory,
      references,
      corrections,
    })

    if (error !== null) {
      return { kind: "invalid", error }
    }

    return null
  }
}
