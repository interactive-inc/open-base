import type { Context } from "@open-base/core/lib/database/execution-context"
import { ReadOrganizationUnits } from "@open-base/core/company/organization/interface/queries/read-organization-units"
import { ReadOrganizationWorkforceSnapshot } from "@open-base/core/company/organization/interface/queries/read-organization-workforce-snapshot"
import { applyOrganizationWorkforceChanges } from "@open-base/core/company/organization/lib/workforce/apply-organization-workforce-changes"
import { OrganizationChangeValidationError } from "@open-base/core/company/organization/domain/errors"
import type {
  OrganizationChangeReadPorts,
  OrganizationChangeSet,
  ValidateOrganizationChangeResult,
} from "@open-base/core/company/organization/domain/values/organization-change.value"
import { ReplaceOrganizationChangePeriodsService } from "@open-base/core/company/organization/domain/services/replace-organization-change-periods.service"
import { ValidateOrganizationChangeService } from "@open-base/core/company/organization/domain/services/validate-organization-change.service"
import { ValidateOrganizationUnitSnapshotService } from "@open-base/core/company/organization/domain/services/validate-organization-unit-snapshot.service"
import { ValidateWorkforceSchedulesService } from "@open-base/core/company/organization/domain/services/validate-workforce-schedules.service"

export class ValidateOrganizationChange {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async execute(
    change: OrganizationChangeSet,
    sources?: OrganizationChangeReadPorts,
  ): Promise<ValidateOrganizationChangeResult> {
    const validation = new ValidateOrganizationChangeService()
    const changes = validation.validateRequest(change)
    if (changes instanceof OrganizationChangeValidationError)
      return { kind: "invalid", error: changes }

    let organization
    let workforce
    try {
      const unitsReader = sources?.organization ?? new ReadOrganizationUnits(this.c)
      const workforceReader = sources?.workforce ?? new ReadOrganizationWorkforceSnapshot(this.c)
      organization = await unitsReader.readSnapshot(change.asOf)
      workforce = await workforceReader.readAllSnapshot(change.asOf)
    } catch (cause) {
      return { kind: "unavailable", cause }
    }
    if (!organization.ok) return { kind: "unavailable", cause: organization.cause }
    if (!workforce.ok) return { kind: "unavailable", cause: workforce.cause }
    if (organization.snapshot.revision !== change.expectedRevision) {
      return { kind: "conflict", actualRevision: organization.snapshot.revision }
    }

    const identityError = validation.validateIdentities(organization.snapshot.units, change)
    if (identityError !== null) return { kind: "invalid", error: identityError }

    const units = new ReplaceOrganizationChangePeriodsService().replace(
      organization.snapshot.units,
      change.unitPeriods,
    )
    if (units instanceof OrganizationChangeValidationError) {
      return { kind: "invalid", error: units }
    }
    const organizationError = new ValidateOrganizationUnitSnapshotService().validate({
      revision: change.expectedRevision + changes,
      asOf: change.asOf,
      units,
    })
    if (organizationError !== null) {
      return {
        kind: "invalid",
        error: new OrganizationChangeValidationError("invalid_organization"),
      }
    }

    const schedules = applyOrganizationWorkforceChanges(workforce.schedules, change)
    if (schedules instanceof OrganizationChangeValidationError) {
      return { kind: "invalid", error: schedules }
    }
    if (
      new ValidateWorkforceSchedulesService().validate({
        schedules,
        organizationUnitPeriods: units,
      }) !== null
    ) {
      return {
        kind: "invalid",
        error: new OrganizationChangeValidationError("invalid_workforce"),
      }
    }

    return { kind: "valid", resultingRevision: change.expectedRevision + changes }
  }
}
