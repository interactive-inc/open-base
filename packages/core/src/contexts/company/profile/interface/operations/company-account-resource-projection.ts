import type { Context } from "@open-base/core/lib/database/execution-context"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import { sql } from "drizzle-orm"
import { profileChanges } from "@open-base/core/database/statements/company/profile"
import type { CompanyChangeValue } from "@open-base/core/company/revision/domain/values/company-change.value"
import { CompanyResourceValidationError } from "@open-base/core/company/kernel/domain/errors"
import { CompanyOrganizationIdValue } from "@open-base/core/company/kernel/domain/values/company-organization-id.value"

/** 公開した人の氏名をAccountの表示名へ写し、閉じたAccountに新しい対応を作る変更を断る。 */
export class CompanyAccountResourceProjection {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  /** 対応と従業員は台帳の最新の版から引くため、呼び出し側は台帳の文の後に置く。 */
  prepare(change: CompanyChangeValue): ReadonlyArray<D1PreparedStatement> | Error {
    const links = change.resources.filter((resource) => resource.type === "account-employee-link")

    if (links.some((resource) => resource.organizationId !== CompanyOrganizationIdValue.DEFAULT)) {
      return new CompanyResourceValidationError("invalid_resource")
    }

    return [
      ...links.map((resource) =>
        toD1Statement(
          this.c.env.DB,
          // 終わった対応と取り消した対応は、Accountを閉じた後も直せる。
          sql`SELECT CASE WHEN EXISTS (
            SELECT 1 FROM system_accounts WHERE id = ${resource.readText("accountId")}
              AND (closed_at IS NULL OR ${Number(resource.state === "void" || resource.effectiveTo !== null)} = 1)
          ) THEN 1 ELSE json_extract('{}', 'company account link account is closed') END AS ok`,
        ),
      ),
      ...change.resources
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
        ),
    ]
  }
}
