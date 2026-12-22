import type { Context } from "@open-base/core/lib/database/execution-context"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import { sql } from "drizzle-orm"
import type { EmployeeProfileChangeEntity } from "@open-base/core/company/workforce/domain/entities/employee-profile-change.entity"
import type { EmployeeProfileVersion } from "@open-base/core/company/workforce/lib/employee-profile-version"
import {
  CompanyConflictError,
  CompanyOperationError,
  CompanyUnexpectedError,
  CompanyValidationError,
} from "@open-base/core/company/kernel/domain/errors"
import { ResolveCompanyBusinessDateService } from "@open-base/core/company/workforce/domain/services/resolve-company-business-date.service"
import { EmployeeProfileSnapshotAdapter } from "@open-base/core/company/workforce/infrastructure/adapters/employee/employee-profile-snapshot.adapter"
import type { CompanyChangeValue } from "@open-base/core/company/revision/domain/values/company-change.value"
import type { CompanyResourceWriteResult } from "@open-base/core/company/revision/domain/values/company-resource-write-result.value"
import { COMPANY_DEFAULT_ORGANIZATION_ID } from "@open-base/core/company/kernel/lib/company-organization-identity"

type AppendChange = (change: CompanyChangeValue) => Promise<CompanyResourceWriteResult>
type EmployeeProfileUpdateResult = Readonly<{
  employeeId: string
  employeeCode: string | null
  officialName: string
  phone: string | null
  profile: EmployeeProfileVersion
  replayed: boolean
}>

/** 人物履歴、従業員表示、Account表示名を同じCompany commandで保存する。 */
export class EmployeeProfileRepository {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async update(
    append: AppendChange,
    command: EmployeeProfileChangeEntity,
  ): Promise<EmployeeProfileUpdateResult | CompanyOperationError> {
    try {
      const snapshot = await new EmployeeProfileSnapshotAdapter(this.c).find({
        employeeId: command.profile.employeeId,
        effectiveOn: command.profile.effectiveOn,
        organizationRevision: command.profile.organizationRevision,
      })

      if (snapshot instanceof Error) {
        return new CompanyUnexpectedError("人物情報を読み込めません", { cause: snapshot })
      }

      if (snapshot === null) {
        return new CompanyConflictError(
          "公開人物情報との対応を確認できません",
          "employee_profile_unlinked",
        )
      }

      const change = command.toResourceChange(snapshot)

      if (change instanceof CompanyOperationError) {
        return change
      }

      if (change instanceof Error) {
        return new CompanyValidationError(
          "人物情報の変更内容が不正です",
          "invalid_employee_profile",
          { cause: change },
        )
      }

      const today = new ResolveCompanyBusinessDateService().resolve({
        now: new Date(command.recordedAt).toISOString(),
        timeZone: this.c.env.COMPANY_TIME_ZONE,
      })

      if (today instanceof Error) {
        return new CompanyUnexpectedError("会社の日付を確認できません", { cause: today })
      }

      if (today !== command.profile.effectiveOn) {
        const receipt = await toD1Statement(
          this.c.env.DB,
          sql`SELECT 1 AS present FROM company_command_receipts WHERE organization_id = ${COMPANY_DEFAULT_ORGANIZATION_ID} AND command_id = ${change.commandId}`,
        ).first<unknown>()

        if (receipt === null) {
          return new CompanyConflictError(
            "日付が変わりました。再読み込みしてください",
            "employee_profile_date_changed",
          )
        }
      }

      const saved = await append(change)

      if (saved.kind === "unavailable") {
        return new CompanyUnexpectedError("人物情報を保存できません", { cause: saved.cause })
      }

      if (saved.kind === "invalid") {
        return new CompanyValidationError(
          "人物情報の変更内容が不正です",
          "invalid_employee_profile",
          { cause: saved.error },
        )
      }

      if (saved.kind !== "applied") {
        return new CompanyConflictError(
          "人物情報が変更されています。再読み込みしてください",
          "employee_profile_conflict",
        )
      }

      const person = change.resources[0]
      const officialName = person?.readText("officialName")

      if (person === undefined || officialName === null || officialName === undefined) {
        return new CompanyUnexpectedError("人物情報の保存結果が不正です")
      }

      return {
        employeeId: command.profile.employeeId,
        employeeCode: snapshot.employeeCode,
        officialName,
        phone: person.readNullableText("phone") ?? null,
        replayed: saved.replayed,
        profile: {
          ...command.profile,
          organizationRevision: saved.organizationRevision,
          personRevision: person.revision,
        },
      }
    } catch (cause) {
      return new CompanyUnexpectedError("人物情報を保存できません", { cause })
    }
  }
}
