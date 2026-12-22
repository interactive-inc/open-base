import type { OrganizationWorkforceChangeRepository } from "@open-base/core/company/organization/infrastructure/repositories/organization/organization-workforce-change.repository"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { HalfOpenPeriod } from "@open-base/core/lib/half-open-period"
import { CalendarDateValue } from "@open-base/core/company/kernel/domain/values/calendar-date.value"
import { restoreOrganizationChangeOperationId } from "@open-base/core/company/kernel/lib/workforce-id-validation"
import { FingerprintOrganizationUnitCommandService } from "@open-base/core/company/organization/domain/services/fingerprint-organization-unit-command.service"
import { ResolveCompanyBusinessDateService } from "@open-base/core/company/workforce/domain/services/resolve-company-business-date.service"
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
import type { ValidateOrganizationChange } from "@open-base/core/company/organization/interface/operations/validate-organization-change"
import { COMPANY_DEFAULT_ORGANIZATION_ID } from "@open-base/core/company/kernel/lib/company-organization-identity"

type Deps = Readonly<{
  actor: CompanyActorValue
  organizationWorkforceChangeRepository: OrganizationWorkforceChangeRepository
  validator: ValidateOrganizationChange
}>

type Props = Readonly<{
  operationId: string
  code: string
  officialName: string
  parentCode: string | null
  expectedOrganizationRevision: number
  expectedAsOf: string
  now: Date
}>

/** Companyのappend-only組織台帳へ組織単位の訂正版を追記する。 */
export class UpdateOrganizationUnit {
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
      !this.deps.actor.canAccessOrganization(COMPANY_DEFAULT_ORGANIZATION_ID) ||
      !this.deps.actor.hasPermission("org:write")
    ) {
      return new CompanyForbiddenError()
    }

    if (
      !Number.isSafeInteger(props.expectedOrganizationRevision) ||
      props.expectedOrganizationRevision < 0 ||
      !CalendarDateValue.isValid(props.expectedAsOf)
    ) {
      return new CompanyValidationError("確認した組織版と日付が必要です", "invalid_change")
    }

    const operationId = restoreOrganizationChangeOperationId(props.operationId)

    if (operationId instanceof Error) {
      return operationId
    }

    const requestFingerprint = await new FingerprintOrganizationUnitCommandService().fingerprint({
      kind: "update",
      expectedOrganizationRevision: props.expectedOrganizationRevision,
      expectedAsOf: props.expectedAsOf,
      actorAccountId: this.deps.actor.accountId,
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
      now: Number.isFinite(props.now.getTime()) ? props.now.toISOString() : "",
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

    if (
      snapshot.snapshot.revision !== props.expectedOrganizationRevision ||
      asOf !== props.expectedAsOf
    ) {
      const replay = await this.deps.organizationWorkforceChangeRepository.find({
        operationId,
        requestFingerprint,
      })

      if (replay instanceof CompanyOperationError) {
        return replay
      }

      if (replay !== null) {
        return {
          id: replay.organizationUnitId,
          code: props.code,
          name: props.officialName,
          parentCode: props.parentCode,
          replayed: true,
        }
      }

      return new CompanyConflictError(
        "組織情報または基準日が変わっています。一覧を再読み込みして内容を確認してください",
        "personnel_action_stale",
      )
    }

    const currentUnits = snapshot.snapshot.units.filter(
      (unit) => !unit.isVoid && new HalfOpenPeriod(unit).containsDate(asOf),
    )

    const current = currentUnits.find(
      (unit) => !unit.isVoid && unit.kind !== "COMPANY" && unit.code === props.code,
    )

    if (current === undefined) {
      return new CompanyNotFoundError("組織単位が見つかりません", "organization_unit_not_found")
    }

    const root = currentUnits.find((unit) => !unit.isVoid && unit.kind === "COMPANY")

    const parent =
      props.parentCode === null
        ? root
        : currentUnits.find((unit) => !unit.isVoid && unit.code === props.parentCode)

    if (parent === undefined) {
      return new CompanyNotFoundError("親組織が見つかりません", "organization_unit_not_found")
    }

    const recordedAt = props.now.getTime()

    const change = OrganizationWorkforceChangeEntity.restore({
      operationId,
      expectedRevision: props.expectedOrganizationRevision,
      asOf,
      recordedAt,
      actorAccountId: this.deps.actor.accountId,
      reason: "organization_unit_updated",
      evidenceReferences: [
        {
          context: "company",
          kind: "organization-unit",
          id: props.code,
          version: String(current.revision + 1),
        },
      ],
      organizationUnits: [],
      unitPeriods: [
        {
          ...current,
          revision: current.revision + 1,
          officialName: props.officialName,
          parentOrganizationUnitId: parent.organizationUnitId,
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
      const replay = await this.deps.organizationWorkforceChangeRepository.find({
        operationId,
        requestFingerprint,
      })

      if (replay instanceof CompanyOperationError) {
        return replay
      }

      if (replay !== null) {
        return {
          id: replay.organizationUnitId,
          code: props.code,
          name: props.officialName,
          parentCode: props.parentCode,
          replayed: true,
        }
      }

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
      code: current.code,
      name: props.officialName,
      parentCode: parent.kind === "COMPANY" ? null : parent.code,
      replayed: appended.replayed,
    }
  }
}
