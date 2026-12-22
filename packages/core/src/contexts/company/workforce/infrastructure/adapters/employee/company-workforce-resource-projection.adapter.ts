import type { Context } from "@open-base/core/lib/database/execution-context"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import { employees } from "@open-base/core/database/schema/company/workforce/employee"
import { companyWorkforceResourceBindings } from "@open-base/core/database/schema/company/workforce/resource-bindings"
import { sql } from "drizzle-orm"
import { profileChanges } from "@open-base/core/database/statements/company/profile/profile-changes"
import { OpenCompanyEmploymentResourceProjection } from "@open-base/core/company/employment/interface/operations/open-company-employment-resource-projection"
import { isCanonicalEmployeeText } from "@open-base/core/company/kernel/lib/employee-text"
import type { CompanyChangeValue } from "@open-base/core/company/revision/domain/values/company-change.value"
import type { ResourceRevisionValue } from "@open-base/core/company/revision/domain/values/resource-revision.value"
import { CompanyResourceValidationError } from "@open-base/core/company/kernel/domain/errors"
import { abortWhenPreviousStatementChangedNoRows } from "@open-base/core/lib/database/abort-when-previous-statement-changed-no-rows"
import { COMPANY_DEFAULT_ORGANIZATION_ID } from "@open-base/core/company/kernel/lib/company-organization-identity"

/** 公開Company resourceと業務の人・雇用を、同じcommandのtransactionへ接続する。 */
export class CompanyWorkforceResourceProjectionAdapter {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async prepare(
    change: CompanyChangeValue,
    fingerprint: string,
    recordedBy?: Readonly<{
      actionId: string
      businessDate: string
      /**
       * 発令の行と改訂番号の文。発令は従業員を参照し、期間は発令を参照するので、
       * 従業員の投影の後、雇用の投影の前に置く。
       */
      afterEmployees?: ReadonlyArray<D1PreparedStatement>
    }>,
  ): Promise<ReadonlyArray<D1PreparedStatement> | Error> {
    const identity = await this.prepareIdentity(change)
    if (identity instanceof Error) return identity
    const statements: D1PreparedStatement[] = [...identity]
    const revisions = new Map<string, number>()
    statements.push(...(recordedBy?.afterEmployees ?? []))
    const employmentHistories = new Map<string, ResourceRevisionValue[]>()
    for (const resource of change.resources.filter((resource) => resource.type === "employment")) {
      const history = employmentHistories.get(resource.id) ?? []
      history.push(resource)
      employmentHistories.set(resource.id, history)
    }
    const employments = [...employmentHistories.values()].toSorted((left, right) => {
      const leftFinal = left.at(-1)
      const rightFinal = right.at(-1)
      return (
        Number(leftFinal?.effectiveTo === null && leftFinal.readText("status") !== "TERMINATED") -
        Number(rightFinal?.effectiveTo === null && rightFinal.readText("status") !== "TERMINATED")
      )
    })
    for (const history of employments) {
      const resource = history.at(-1)
      if (resource === undefined) return new CompanyResourceValidationError("invalid_resource")
      const employeeId = resource.readText("employeeId")
      if (employeeId === null) return new CompanyResourceValidationError("invalid_resource")
      const prepared = await new OpenCompanyEmploymentResourceProjection(this.c).prepare({
        resource,
        stagedHistory: history,
        change,
        fingerprint,
        revisionOffset: revisions.get(employeeId) ?? 0,
        recordedBy:
          recordedBy === undefined
            ? undefined
            : { actionId: recordedBy.actionId, businessDate: recordedBy.businessDate },
      })
      if (prepared instanceof Error) return prepared
      statements.push(...prepared)
      revisions.set(employeeId, (revisions.get(employeeId) ?? 0) + 1)
    }
    for (const employeeId of revisions.keys()) {
      statements.push(
        toD1Statement(
          this.c.env.DB,
          sql`UPDATE ${companyWorkforceResourceBindings}
        SET lifecycle_revision = (SELECT revision FROM company_employee_lifecycle_revisions WHERE employee_id = ${employeeId})
        WHERE employee_id = ${employeeId}`,
        ),
      )
    }
    return statements
  }

  /**
   * 人、従業員、Accountとの対応だけを投影する。雇用の投影の前に発令の行を挟む呼び出し側が使う。
   * 新しい従業員の binding は改訂番号 0 で作る。
   */
  async prepareIdentity(
    change: CompanyChangeValue,
  ): Promise<ReadonlyArray<D1PreparedStatement> | Error> {
    const statements: D1PreparedStatement[] = []

    // 既存業務台帳は単一Companyを所有し、organizationを分離する列を持たない。
    // 別organizationのresourceを同じ台帳へ混ぜると既存業務の参照範囲を広げてしまう。
    if (
      change.resources.some(
        (resource) =>
          (resource.type === "employee" || resource.type === "employment") &&
          resource.organizationId !== COMPANY_DEFAULT_ORGANIZATION_ID,
      )
    )
      return new CompanyResourceValidationError("invalid_resource")

    for (const resource of change.resources) {
      if (
        resource.type !== "person" &&
        resource.type !== "employee" &&
        resource.type !== "employment"
      )
        continue
      if (!this.hasWorkforceShape(resource))
        return new CompanyResourceValidationError("invalid_resource")
      if (resource.type === "person") {
        statements.push(...this.personStatements(resource, change.recordedAt))
      }
    }
    const employeeHistories = new Map<string, ResourceRevisionValue[]>()
    for (const resource of change.resources.filter((resource) => resource.type === "employee")) {
      const history = employeeHistories.get(resource.id) ?? []
      history.push(resource)
      employeeHistories.set(resource.id, history)
    }
    for (const history of employeeHistories.values()) {
      const resource = history.at(-1)
      const firstStaged = history[0]
      if (resource === undefined || firstStaged === undefined)
        return new CompanyResourceValidationError("invalid_resource")
      const prepared = await this.employeeStatements(
        resource,
        firstStaged.revision,
        change.recordedAt,
      )
      if (prepared instanceof Error) return prepared
      statements.push(...prepared)
    }
    // 対応は従業員を参照するため、従業員の投影の後に置く。
    const linkStatements = this.accountEmployeeLinkStatements(change)
    if (linkStatements instanceof Error) return linkStatements
    statements.push(...linkStatements)
    return statements
  }

  /**
   * 公開したAccountと従業員の対応を、既存業務が読む対応表へ投影する。
   *
   * 対応表は更新と削除を拒否するので挿入だけを行う。同じ対が既にあれば何もせず、Accountか従業員が
   * 別の相手と対応済みなら、推測で上書きせずbatch全体を中断する。終了と取消は対応表へ反映しない。
   */
  private accountEmployeeLinkStatements(
    change: CompanyChangeValue,
  ): ReadonlyArray<D1PreparedStatement> | Error {
    const statements: D1PreparedStatement[] = []
    const finalLinks = new Map<string, ResourceRevisionValue>()
    for (const resource of change.resources) {
      if (resource.type === "account-employee-link") finalLinks.set(resource.id, resource)
    }
    for (const resource of finalLinks.values()) {
      if (resource.organizationId !== COMPANY_DEFAULT_ORGANIZATION_ID)
        return new CompanyResourceValidationError("invalid_resource")
      const accountId = resource.readText("accountId")
      const employeeId = resource.readText("employeeId")
      if (accountId === null || employeeId === null)
        return new CompanyResourceValidationError("invalid_resource")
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
      if (historical) continue
      statements.push(
        toD1Statement(this.c.env.DB, profileChanges.linkEmployee({ accountId, employeeId })),
        toD1Statement(
          this.c.env.DB,
          sql`SELECT CASE WHEN EXISTS (
          SELECT 1 FROM company_account_employee_links WHERE account_id = ${accountId} AND employee_id = ${employeeId})
          THEN 1 ELSE json_extract('', '$') END AS ok`,
        ),
      )
    }
    return statements
  }

  private hasWorkforceShape(resource: ResourceRevisionValue): boolean {
    if (resource.type === "person") {
      const name = resource.readText("officialName")
      const phone = resource.readNullableText("phone")
      return (
        name !== null &&
        isCanonicalEmployeeText(name, 200) &&
        (phone === undefined || isCanonicalEmployeeText(phone, 64))
      )
    }
    if (!/^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/.test(resource.id)) return false
    if (resource.type === "employee") {
      const code = resource.readNullableText("employeeCode")
      return code === undefined || isCanonicalEmployeeText(code, 64)
    }
    const employmentType = resource.readText("employmentType")
    const name = resource.readNullableText("officialName")
    return (
      (employmentType === "FULL_TIME" || employmentType === "PART_TIME") &&
      (name === null || name === undefined || name.length <= 200)
    )
  }

  private personStatements(
    resource: ResourceRevisionValue,
    recordedAt: number,
  ): ReadonlyArray<D1PreparedStatement> {
    if (resource.state === "void") return []
    return [
      toD1Statement(
        this.c.env.DB,
        sql`UPDATE ${employees}
      SET official_name = ${resource.readText("officialName")}, email = ${resource.readNullableText("email") ?? null}, phone = ${resource.readNullableText("phone") ?? null}, updated_at = max(updated_at, ${recordedAt})
      WHERE id IN (
        SELECT binding.employee_id FROM ${companyWorkforceResourceBindings} AS binding
        JOIN company_resource_heads AS employee ON employee.organization_id = binding.organization_id
          AND employee.resource_type = 'employee' AND employee.resource_id = binding.resource_id
        WHERE binding.resource_type = 'employee' AND binding.organization_id = ${resource.organizationId}
          AND json_extract(employee.attributes_json, '$.personId') = ${resource.id}
      )`,
      ),
      toD1Statement(
        this.c.env.DB,
        profileChanges.renameAccountProfile({
          displayName: resource.readText("officialName"),
          updatedAt: recordedAt,
          organizationId: resource.organizationId,
          personId: resource.id,
        }),
      ),
    ]
  }

  private async employeeStatements(
    resource: ResourceRevisionValue,
    firstStagedRevision: number,
    recordedAt: number,
  ): Promise<ReadonlyArray<D1PreparedStatement> | Error> {
    const binding = await toD1Statement(
      this.c.env.DB,
      sql`SELECT organization_id, resource_revision FROM ${companyWorkforceResourceBindings}
      WHERE resource_type = 'employee' AND resource_id = ${resource.id}`,
    ).first<{ organization_id: string; resource_revision: number }>()
    if (
      (binding === null && firstStagedRevision !== 1) ||
      (binding !== null &&
        (binding.organization_id !== resource.organizationId ||
          binding.resource_revision !== firstStagedRevision - 1))
    ) {
      return new CompanyResourceValidationError("invalid_resource")
    }
    if (resource.state === "void") {
      return [
        toD1Statement(
          this.c.env.DB,
          sql`UPDATE ${companyWorkforceResourceBindings} SET resource_revision = ${resource.revision}
          WHERE resource_type = 'employee' AND resource_id = ${resource.id} AND organization_id = ${resource.organizationId}`,
        ),
      ]
    }
    const statements: D1PreparedStatement[] = []
    if (binding === null) {
      statements.push(
        toD1Statement(
          this.c.env.DB,
          sql`INSERT INTO ${employees}
        (id, official_name, employee_code, email, phone, created_at, updated_at)
        SELECT ${resource.id}, json_extract(person.attributes_json, '$.officialName'), ${resource.readNullableText("employeeCode") ?? null},
          json_extract(person.attributes_json, '$.email'), json_extract(person.attributes_json, '$.phone'), ${recordedAt}, ${recordedAt}
        FROM company_resource_heads AS person
        WHERE person.organization_id = ${resource.organizationId} AND person.resource_type = 'person'
          AND person.resource_id = ${resource.readText("personId")} AND person.state = 'active'`,
        ),
      )
      statements.push(abortWhenPreviousStatementChangedNoRows(this.c.env.DB))
      statements.push(
        toD1Statement(
          this.c.env.DB,
          sql`INSERT INTO ${companyWorkforceResourceBindings}
        (resource_type, resource_id, organization_id, employee_id, resource_revision, lifecycle_revision, last_action_id)
        VALUES ('employee', ${resource.id}, ${resource.organizationId}, ${resource.id}, ${resource.revision}, 0, NULL)`,
        ),
      )
      return statements
    }
    statements.push(
      toD1Statement(
        this.c.env.DB,
        sql`UPDATE ${employees} SET employee_code = ${resource.readNullableText("employeeCode") ?? null}, updated_at = max(updated_at, ${recordedAt})
      WHERE id = ${resource.id}`,
      ),
    )
    statements.push(abortWhenPreviousStatementChangedNoRows(this.c.env.DB))
    statements.push(
      toD1Statement(
        this.c.env.DB,
        sql`UPDATE ${companyWorkforceResourceBindings} SET resource_revision = ${resource.revision}
      WHERE resource_type = 'employee' AND resource_id = ${resource.id} AND organization_id = ${resource.organizationId}`,
      ),
    )
    return statements
  }
}
