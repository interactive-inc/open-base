import {
  CompanyConflictError,
  CompanyForbiddenError,
  CompanyNotFoundError,
  CompanyOperationError,
  CompanyUnavailableError,
  CompanyValidationError,
} from "@open-base/core/company/kernel/domain/errors"
import { ResolveCompanyBusinessDateService } from "@open-base/core/company/kernel/domain/services/resolve-company-business-date.service"
import { CompanyOrganizationIdValue } from "@open-base/core/company/kernel/domain/values/company-organization-id.value"
import { WorkforceIdValue } from "@open-base/core/company/kernel/domain/values/workforce-id.value"
import { OrganizationUnitChangeEntity } from "@open-base/core/company/organization/domain/entities/organization-unit-change.entity"
import { FingerprintOrganizationUnitCommandService } from "@open-base/core/company/organization/domain/services/fingerprint-organization-unit-command.service"
import { OrganizationUnitPeriodValue } from "@open-base/core/company/organization/domain/values/organization-unit-period.value"
import type { OrganizationUnitChangeRepository } from "@open-base/core/company/organization/infrastructure/repositories/organization-unit-change.repository"
import type { CompanyActorValue } from "@open-base/core/company/workforce/domain/values/company-actor.value"
import type { Context } from "@open-base/core/lib/database/execution-context"

type Deps = Readonly<{
  unitChanges: OrganizationUnitChangeRepository
}>

type Props = Readonly<{
  operationId: string
  code: string
  officialName: string
  parentCode: string | null
  now: Date
  actor: CompanyActorValue
}>

type Created = Readonly<{
  id: string
  code: string
  name: string
  parentCode: string | null
  replayed: boolean
}>

/** 会社の営業日から始まる組織単位を新設する。 */
export class CreateOrganizationUnit {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }

  async execute(props: Props): Promise<Created | CompanyOperationError> {
    if (
      !props.actor.canAccessOrganization(CompanyOrganizationIdValue.DEFAULT) ||
      !props.actor.hasPermission("org:write")
    ) {
      return new CompanyForbiddenError()
    }

    if (!OrganizationUnitChangeEntity.hasValidOperationId(props.operationId)) {
      return new CompanyValidationError("組織変更IDが不正です", "invalid_change")
    }

    const requestFingerprint = await new FingerprintOrganizationUnitCommandService().fingerprint({
      kind: "create",
      actorAccountId: props.actor.accountId,
      code: props.code,
      officialName: props.officialName,
      parentCode: props.parentCode,
    })

    const completed = await this.deps.unitChanges.find({
      operationId: props.operationId,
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

    if (snapshot.activeOn(today).some((unit) => unit.code === props.code)) {
      return new CompanyConflictError(
        "組織コードはすでに使用されています",
        "organization_code_in_use",
      )
    }

    const parent = snapshot.findParentOn(props.parentCode, today)

    if (parent === undefined) {
      return new CompanyNotFoundError("親組織が見つかりません", "organization_unit_not_found")
    }

    const unit = new OrganizationUnitPeriodValue({
      periodId: WorkforceIdValue.restore("period", this.c.var.uuid()),
      revision: 1,
      startsOn: today,
      endsOn: null,
      organizationUnitId: WorkforceIdValue.restore("organization_unit", this.c.var.uuid()),
      code: props.code,
      officialName: props.officialName,
      kind: "DEPARTMENT",
      parentOrganizationUnitId: parent.organizationUnitId,
    })

    const entity = OrganizationUnitChangeEntity.create({
      operationId: props.operationId,
      requestFingerprint,
      organizationUnitId: unit.organizationUnitId,
      organizationRevision: snapshot.revision,
      companyRevision: snapshot.companyRevision,
      unit: unit.toDraft(),
      actorAccountId: props.actor.accountId,
      reason: "organization_unit_created",
      recordedAt: props.now.getTime(),
    })

    if (entity instanceof CompanyOperationError) {
      return entity
    }

    return (
      (await this.deps.unitChanges.save(entity)) ?? {
        id: unit.organizationUnitId,
        code: props.code,
        name: props.officialName,
        parentCode: parent.kind === "COMPANY" ? null : parent.code,
        replayed: false,
      }
    )
  }
}
