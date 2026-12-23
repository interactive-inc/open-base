import type { OrganizationWorkforceChangeRepository } from "@open-base/core/company/organization/infrastructure/repositories/organization-workforce-change.repository"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { HalfOpenPeriod } from "@open-base/core/lib/half-open-period"
import { restoreOrganizationChangeOperationId } from "@open-base/core/company/kernel/lib/workforce-id-validation"
import { FingerprintOrganizationUnitCommandService } from "@open-base/core/company/organization/domain/services/fingerprint-organization-unit-command.service"
import { ResolveCompanyBusinessDateService } from "@open-base/core/company/workforce/domain/services/resolve-company-business-date.service"
import { CalendarDateValue } from "@open-base/core/company/kernel/domain/values/calendar-date.value"
import { restoreOpaqueWorkforceId } from "@open-base/core/company/kernel/lib/opaque-workforce-id"
import { OrganizationWorkforceChangeEntity } from "@open-base/core/company/organization/domain/entities/organization-workforce-change.entity"
import {
  CompanyConflictError,
  CompanyForbiddenError,
  CompanyNotFoundError,
  CompanyOperationError,
  CompanyUnavailableError,
  CompanyValidationError,
} from "@open-base/core/company/kernel/domain/errors"
import type { CompanyActorValue } from "@open-base/core/company/workforce/domain/values/company-actor.value"
import type { ValidateOrganizationChangeAdapter } from "@open-base/core/company/organization/infrastructure/adapters/validate-organization-change.adapter"
import { COMPANY_DEFAULT_ORGANIZATION_ID } from "@open-base/core/company/kernel/lib/company-organization-identity"

type Deps = Readonly<{
  organizationWorkforceChangeRepository: OrganizationWorkforceChangeRepository
  validator: ValidateOrganizationChangeAdapter
}>

type Props = Readonly<{
  operationId: string
  code: string
  officialName: string
  parentCode: string | null
  now: Date
  actor: CompanyActorValue
}>

/** Companyのappend-only組織台帳へ組織単位を新設する。 */
export class CreateOrganizationUnit {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }

  async execute(
    props: Props,
  ): Promise<
    | { id: string; code: string; name: string; parentCode: string | null; replayed: boolean }
    | CompanyOperationError
  > {
    if (
      !props.actor.canAccessOrganization(COMPANY_DEFAULT_ORGANIZATION_ID) ||
      !props.actor.hasPermission("org:write")
    ) {
      return new CompanyForbiddenError()
    }

    const operationId = restoreOrganizationChangeOperationId(props.operationId)

    if (operationId instanceof Error) {
      return operationId
    }

    const requestFingerprint = await new FingerprintOrganizationUnitCommandService().fingerprint({
      kind: "create",
      actorAccountId: props.actor.accountId,
      code: props.code,
      officialName: props.officialName,
      parentCode: props.parentCode,
    })

    const completed = await this.deps.organizationWorkforceChangeRepository.find({
      operationId,
      requestFingerprint,
    })

    if (completed instanceof CompanyOperationError) {
      return completed
    }

    if (completed !== null) {
      return {
        id: completed.organizationUnitId,
        code: props.code,
        name: props.officialName,
        parentCode: props.parentCode,
        replayed: true,
      }
    }

    const resolvedDate = new ResolveCompanyBusinessDateService().resolve({
      now: props.now.toISOString(),
      timeZone: this.c.env.COMPANY_TIME_ZONE,
    })

    if (typeof resolvedDate !== "string") {
      return new CompanyUnavailableError(
        "会社営業日を解決できません",
        "company_timezone_unavailable",
        { cause: resolvedDate },
      )
    }

    const asOf = CalendarDateValue.restore(resolvedDate)
    const snapshot = await this.deps.organizationWorkforceChangeRepository.readSnapshot(asOf)

    if (!snapshot.ok) {
      return new CompanyUnavailableError(
        "組織情報を取得できません",
        "organization_change_unavailable",
        { cause: snapshot.cause },
      )
    }

    const currentUnits = snapshot.snapshot.units.filter(
      (unit) => !unit.isVoid && new HalfOpenPeriod(unit).containsDate(asOf),
    )

    if (currentUnits.some((unit) => !unit.isVoid && unit.code === props.code)) {
      return new CompanyConflictError(
        "組織コードはすでに使用されています",
        "organization_code_in_use",
      )
    }

    const root = currentUnits.find((unit) => !unit.isVoid && unit.kind === "COMPANY")

    const parent =
      props.parentCode === null
        ? root
        : currentUnits.find((unit) => !unit.isVoid && unit.code === props.parentCode)

    if (parent === undefined) {
      return new CompanyNotFoundError("親組織が見つかりません", "organization_unit_not_found")
    }

    const organizationUnitId = restoreOpaqueWorkforceId("organization_unit", this.c.var.uuid())
    const periodId = restoreOpaqueWorkforceId("period", this.c.var.uuid())
    const recordedAt = props.now.getTime()

    const change = OrganizationWorkforceChangeEntity.restore({
      operationId,
      expectedRevision: snapshot.snapshot.revision,
      asOf,
      recordedAt,
      actorAccountId: props.actor.accountId,
      reason: "organization_unit_created",
      evidenceReferences: [
        { context: "company", kind: "organization-unit", id: props.code, version: resolvedDate },
      ],
      organizationUnits: [{ id: organizationUnitId, createdAt: recordedAt }],
      unitPeriods: [
        {
          periodId,
          revision: 1,
          organizationUnitId,
          code: props.code,
          officialName: props.officialName,
          kind: "DEPARTMENT",
          parentOrganizationUnitId: parent.organizationUnitId,
          startsOn: asOf,
          endsOn: null,
          isVoid: false,
          recordedByActionId: operationId,
          recordedAt,
        },
      ],
      assignments: [],
      responsibilities: [],
    })

    if (change instanceof Error) {
      return new CompanyValidationError("組織単位が不正です", "invalid_change", {
        cause: change,
      })
    }

    const validation = await this.deps.validator.execute({ change })

    if (validation.kind === "conflict" || validation.kind === "operation_conflict") {
      return new CompanyConflictError("組織情報が更新されています", "personnel_action_stale")
    }

    if (validation.kind === "invalid") {
      return new CompanyValidationError("組織変更後の状態が不正です", "invalid_change", {
        cause: validation.error,
      })
    }

    if (validation.kind === "unavailable") {
      return new CompanyUnavailableError(
        "組織変更を検証できません",
        "organization_change_unavailable",
        { cause: validation.cause },
      )
    }

    const appended = await this.deps.organizationWorkforceChangeRepository.append(
      change,
      requestFingerprint,
    )

    if (appended instanceof CompanyOperationError) {
      return appended
    }

    return {
      id: appended.organizationUnitId,
      code: props.code,
      name: props.officialName,
      parentCode: parent.kind === "COMPANY" ? null : parent.code,
      replayed: appended.replayed,
    }
  }
}
