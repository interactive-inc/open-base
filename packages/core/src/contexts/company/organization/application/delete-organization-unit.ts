import {
  CompanyConflictError,
  CompanyForbiddenError,
  CompanyNotFoundError,
  CompanyOperationError,
  CompanyUnavailableError,
  CompanyValidationError,
} from "@open-base/core/company/kernel/domain/errors"
import { ResolveCompanyBusinessDateService } from "@open-base/core/company/kernel/domain/services/resolve-company-business-date.service"
import { CalendarDateValue } from "@open-base/core/company/kernel/domain/values/calendar-date.value"
import { CompanyOrganizationIdValue } from "@open-base/core/company/kernel/domain/values/company-organization-id.value"
import { OrganizationUnitChangeEntity } from "@open-base/core/company/organization/domain/entities/organization-unit-change.entity"
import { FingerprintOrganizationUnitCommandService } from "@open-base/core/company/organization/domain/services/fingerprint-organization-unit-command.service"
import type { OrganizationUnitChangeRepository } from "@open-base/core/company/organization/infrastructure/repositories/organization-unit-change.repository"
import type { CompanyActorValue } from "@open-base/core/company/workforce/domain/values/company-actor.value"
import type { Context } from "@open-base/core/lib/database/execution-context"

type Deps = Readonly<{
  unitChanges: OrganizationUnitChangeRepository
}>

type Props = Readonly<{
  operationId: string
  code: string
  expectedOrganizationRevision: number
  expectedAsOf: string
  now: Date
  actor: CompanyActorValue
}>

/** 組織単位を会社営業日から廃止し、過去の組織・所属期間を残す。子組織か所属者が残っていれば断る。 */
export class DeleteOrganizationUnit {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }

  async execute(props: Props): Promise<Readonly<{ replayed: boolean }> | CompanyOperationError> {
    if (
      !props.actor.canAccessOrganization(CompanyOrganizationIdValue.DEFAULT) ||
      !props.actor.hasPermission("org:write")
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

    if (!OrganizationUnitChangeEntity.hasValidOperationId(props.operationId)) {
      return new CompanyValidationError("組織変更IDが不正です", "invalid_change")
    }

    const requestFingerprint = await new FingerprintOrganizationUnitCommandService().fingerprint({
      kind: "delete",
      expectedOrganizationRevision: props.expectedOrganizationRevision,
      expectedAsOf: props.expectedAsOf,
      actorAccountId: props.actor.accountId,
      code: props.code,
    })

    const completed = await this.deps.unitChanges.find({
      operationId: props.operationId,
      requestFingerprint,
    })

    if (completed !== null) {
      return completed instanceof CompanyOperationError ? completed : { replayed: true }
    }

    const today = new ResolveCompanyBusinessDateService().resolve({
      now: props.now.toISOString(),
      timeZone: this.c.env.COMPANY_TIME_ZONE,
    })

    if (typeof today !== "string") {
      return new CompanyUnavailableError(
        "会社営業日を解決できません",
        "company_timezone_unavailable",
        { cause: today },
      )
    }

    const snapshot = await this.deps.unitChanges.readSnapshot()

    if (snapshot instanceof CompanyOperationError) {
      return snapshot
    }

    if (snapshot.revision !== props.expectedOrganizationRevision || today !== props.expectedAsOf) {
      return new CompanyConflictError(
        "組織情報または基準日が変わっています。一覧を再読み込みして内容を確認してください",
        "personnel_action_stale",
      )
    }

    const unit = snapshot.findDepartmentOn(props.code, today)

    if (unit === undefined) {
      return new CompanyNotFoundError("組織単位が見つかりません", "organization_unit_not_found")
    }

    const entity = OrganizationUnitChangeEntity.create({
      operationId: props.operationId,
      requestFingerprint,
      organizationUnitId: unit.organizationUnitId,
      organizationRevision: snapshot.revision,
      companyRevision: snapshot.companyRevision,
      unit: unit.toClosedDraft(today),
      actorAccountId: props.actor.accountId,
      reason: "organization_unit_deleted",
      recordedAt: props.now.getTime(),
    })

    if (entity instanceof CompanyOperationError) {
      return entity
    }

    return (await this.deps.unitChanges.save(entity)) ?? { replayed: false }
  }
}
