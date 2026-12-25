import type { Context } from "@open-base/core/lib/database/execution-context"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import { sql } from "drizzle-orm"
import { profileChanges } from "@open-base/core/database/statements/company/profile"
import type { CompanyChangeValue } from "@open-base/core/company/revision/domain/values/company-change.value"
import type { ResourceRevisionValue } from "@open-base/core/company/revision/domain/values/resource-revision.value"
import { CompanyResourceValidationError } from "@open-base/core/company/kernel/domain/errors"
import { CompanyOrganizationIdValue } from "@open-base/core/company/kernel/domain/values/company-organization-id.value"

/** 公開した人の氏名とAccountとの対応を、Accountの表示名と対応表へ投影する。 */
export class CompanyAccountResourceProjection {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  /** 対応は従業員と公開した記録を参照するため、台帳の文と、人と従業員の投影の後に置く。 */
  prepare(change: CompanyChangeValue): ReadonlyArray<D1PreparedStatement> | Error {
    const links = this.linkStatements(change)

    if (links instanceof Error) {
      return links
    }

    return [...this.displayNameStatements(change), ...links]
  }

  private displayNameStatements(change: CompanyChangeValue): ReadonlyArray<D1PreparedStatement> {
    return change.resources
      .filter((resource) => resource.type === "person" && resource.state !== "void")
      .map((resource) =>
        toD1Statement(
          this.c.env.DB,
          profileChanges.renameAccountProfile({
            displayName: resource.readText("officialName"),
            updatedAt: change.recordedAt,
            organizationId: resource.organizationId,
            personId: resource.id,
          }),
        ),
      )
  }

  /**
   * 公開したAccountと従業員の対応を、既存業務が読む対応表へ投影する。
   *
   * 対応表は更新と削除を拒否するので挿入だけを行う。同じ対が既にあれば何もせず、Accountか従業員が
   * 別の相手と対応済みなら、推測で上書きせずbatch全体を中断する。終了と取消は対応表へ反映しない。
   */
  private linkStatements(change: CompanyChangeValue): ReadonlyArray<D1PreparedStatement> | Error {
    const statements: D1PreparedStatement[] = []
    const finalLinks = new Map<string, ResourceRevisionValue>()

    for (const resource of change.resources) {
      if (resource.type === "account-employee-link") {
        finalLinks.set(resource.id, resource)
      }
    }

    for (const resource of finalLinks.values()) {
      if (resource.organizationId !== CompanyOrganizationIdValue.DEFAULT) {
        return new CompanyResourceValidationError("invalid_resource")
      }

      const accountId = resource.readText("accountId")
      const employeeId = resource.readText("employeeId")

      if (accountId === null || employeeId === null) {
        return new CompanyResourceValidationError("invalid_resource")
      }

      // 終了・取消済みの既存の対応は保全し、新しい対応は保存時点でも未削除のAccountだけに作る。
      const historical = resource.state === "void" || resource.effectiveTo !== null

      statements.push(
        toD1Statement(
          this.c.env.DB,
          sql`SELECT CASE WHEN EXISTS (
          SELECT 1 FROM system_accounts WHERE id = ${accountId} AND closed_at IS NULL
        ) OR (${Number(historical)} = 1 AND EXISTS (
          SELECT 1 FROM company_account_employee_links WHERE account_id = ${accountId} AND employee_id = ${employeeId}
        )) THEN 1 ELSE json_extract('{}', 'company account link account is closed') END AS ok`,
        ),
      )

      statements.push(
        toD1Statement(this.c.env.DB, profileChanges.linkEmployee({ accountId, employeeId })),
      )

      if (!historical) {
        statements.push(
          toD1Statement(
            this.c.env.DB,
            sql`SELECT CASE WHEN EXISTS (
          SELECT 1 FROM company_account_employee_links WHERE account_id = ${accountId} AND employee_id = ${employeeId})
          THEN 1 ELSE json_extract('{}', 'company account link is taken') END AS ok`,
          ),
        )
      }

      statements.push(
        toD1Statement(
          this.c.env.DB,
          profileChanges.bindEmployeeLink({
            resourceId: resource.id,
            accountId,
            employeeId,
            recordedAt: change.recordedAt,
          }),
        ),
      )
    }

    return statements
  }
}
