import type { OrganizationChangeSet } from "@open-base/core/company/organization/domain/values/organization-change.value"
import { OrganizationChangeValidationError } from "@open-base/core/company/organization/domain/errors"
import type { OrganizationUnitPeriod } from "@open-base/core/company/organization/lib/organization-unit"
import type { OrganizationUnitId } from "@open-base/core/company/kernel/lib/workforce-id"

export class ValidateOrganizationChangeService {
  validateRequest(change: OrganizationChangeSet): number | OrganizationChangeValidationError {
    const count = this.count(change)

    if (count === 0) {
      return new OrganizationChangeValidationError("empty_change")
    }

    if (!this.hasCanonicalOperation(change)) {
      return new OrganizationChangeValidationError("invalid_operation")
    }

    if (!this.hasValidAuditMetadata(change)) {
      return new OrganizationChangeValidationError("invalid_audit")
    }

    return count
  }

  validateIdentities(
    currentPeriods: ReadonlyArray<OrganizationUnitPeriod>,
    change: OrganizationChangeSet,
  ): OrganizationChangeValidationError | null {
    const currentUnitIds = new Set(currentPeriods.map((period) => period.organizationUnitId))
    const newUnitIds = new Set<OrganizationUnitId>()

    for (const identity of change.organizationUnits) {
      if (
        currentUnitIds.has(identity.id) ||
        newUnitIds.has(identity.id) ||
        !Number.isSafeInteger(identity.createdAt) ||
        identity.createdAt < 0
      ) {
        return new OrganizationChangeValidationError("invalid_identity")
      }

      newUnitIds.add(identity.id)
    }

    if (
      change.unitPeriods.some(
        (period) =>
          !currentUnitIds.has(period.organizationUnitId) &&
          !newUnitIds.has(period.organizationUnitId),
      ) ||
      [...newUnitIds].some(
        (unitId) => !change.unitPeriods.some((period) => period.organizationUnitId === unitId),
      )
    ) {
      return new OrganizationChangeValidationError("invalid_identity")
    }

    return null
  }

  private count(change: OrganizationChangeSet): number {
    return change.unitPeriods.length + change.assignments.length + change.responsibilities.length
  }
  private hasCanonicalOperation(change: OrganizationChangeSet): boolean {
    return (
      Number.isSafeInteger(change.expectedRevision) &&
      change.expectedRevision >= 0 &&
      Number.isSafeInteger(change.recordedAt) &&
      change.recordedAt >= 0 &&
      [...change.unitPeriods, ...change.assignments, ...change.responsibilities].every(
        (period) =>
          period.recordedByActionId === change.operationId &&
          period.recordedAt === change.recordedAt,
      )
    )
  }
  private hasValidAuditMetadata(change: OrganizationChangeSet): boolean {
    const actorIsValid =
      change.actorAccountId.length >= 1 &&
      change.actorAccountId.length <= 255 &&
      change.actorAccountId.trim() === change.actorAccountId

    const reasonIsValid =
      change.reason.length >= 1 &&
      change.reason.length <= 1_000 &&
      change.reason.trim() === change.reason

    const evidenceIsValid = change.evidenceReferences.every(
      (reference) =>
        reference.context.length >= 1 &&
        reference.context.length <= 100 &&
        reference.context.trim() === reference.context &&
        reference.kind.length >= 1 &&
        reference.kind.length <= 100 &&
        reference.kind.trim() === reference.kind &&
        reference.id.length >= 1 &&
        reference.id.length <= 512 &&
        reference.id.trim() === reference.id &&
        reference.version.length >= 1 &&
        reference.version.length <= 255 &&
        reference.version.trim() === reference.version,
    )

    return (
      actorIsValid && reasonIsValid && change.evidenceReferences.length <= 100 && evidenceIsValid
    )
  }
}
