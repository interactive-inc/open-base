import {
  ResourceRevisionValue,
  type ResourceRevisionInput,
} from "@open-base/core/company/revision/domain/values/resource-revision.value"
import {
  EmployeeResourceAdoptionEntity,
  type EmployeeResourceAdoptionInput,
} from "@open-base/core/company/workforce/domain/entities/employee-resource-adoption.entity"
import {
  EmployeeResourceAdoptionTerminationValue,
  type EmployeeResourceAdoptionTerminationInput,
} from "@open-base/core/company/workforce/domain/values/employee-resource-adoption-termination.value"
import { CompanyValidationError } from "@open-base/core/company/kernel/domain/errors"
import { CalendarDateValue } from "@open-base/core/company/kernel/domain/values/calendar-date.value"
import { CompanyResourceEffectiveHistoryValue } from "@open-base/core/company/revision/domain/values/company-resource-effective-history.value"
import { CompanyEmploymentResourceTimelineValue } from "@open-base/core/company/employment/domain/values/company-employment-resource-timeline.value"
import type { EmployeeResourceAdoptionSnapshotValue } from "@open-base/core/company/workforce/domain/values/employee-resource-adoption-snapshot.value"
import { CanonicalSystemJsonValue } from "@open-base/core/system/workflow/domain/values/audit/canonical-system-json.value"

type CorrectionDetails = Omit<EmployeeResourceAdoptionInput, "resources" | "reuseExistingHistory"> &
  Readonly<{ actorAccountId: string; recordedAt: number }>
export type EmployeeResourceAdoptionConfirmation = Readonly<{
  command: EmployeeResourceAdoptionEntity
  corrections: ReadonlyArray<ResourceRevisionValue>
  heads: ReadonlyArray<ResourceRevisionInput>
  termination: EmployeeResourceAdoptionTerminationValue | null
}>
type Props = EmployeeResourceAdoptionConfirmation

/** 確認済みの訂正を原履歴へ追記し、訂正後の全期間と台帳の一致を検査する。 */
export class EmployeeResourceAdoptionCorrectionValue {
  readonly command
  readonly corrections
  readonly heads
  readonly termination
  private constructor(props: Props) {
    this.command = props.command
    this.corrections = props.corrections
    this.heads = props.heads
    this.termination = props.termination
    Object.freeze(this)
  }

  static create(
    snapshot: EmployeeResourceAdoptionSnapshotValue,
    input: Readonly<{
      context: CorrectionDetails
      corrections: ReadonlyArray<ResourceRevisionInput>
      terminationBoundaryCorrection?: EmployeeResourceAdoptionTerminationInput
    }>,
  ): EmployeeResourceAdoptionCorrectionValue | Error {
    if (input.corrections.length < 1 || input.corrections.length > 20) {
      return this.invalid()
    }

    const source = snapshot.value.publicResources.map((resource) => ({
      organizationId: resource.organizationId,
      type: resource.type,
      id: resource.id,
      revision: resource.revision,
      state: resource.state,
      effectiveFrom: CalendarDateValue.restore(resource.effectiveFrom),
      effectiveTo:
        resource.effectiveTo === null ? null : CalendarDateValue.restore(resource.effectiveTo),
      attributes: resource.attributes,
    }))

    const heads = new Map<string, ResourceRevisionInput>()

    for (const resource of source.toSorted((a, b) => a.revision - b.revision)) {
      heads.set(JSON.stringify([resource.type, resource.id]), resource)
    }

    const canonical = (resources: ReadonlyArray<ResourceRevisionInput>) =>
      CanonicalSystemJsonValue.create(
        resources.toSorted((a, b) => a.type.localeCompare(b.type) || a.id.localeCompare(b.id)),
      )

    const expectedHeads = canonical([...heads.values()])

    const actualHeads = canonical(
      snapshot.value.publicHeads.map((resource) => ({
        ...resource,
        effectiveFrom: CalendarDateValue.restore(resource.effectiveFrom),
        effectiveTo:
          resource.effectiveTo === null ? null : CalendarDateValue.restore(resource.effectiveTo),
      })),
    )

    if (
      expectedHeads instanceof Error ||
      actualHeads instanceof Error ||
      expectedHeads.toString() !== actualHeads.toString()
    ) {
      return this.invalid()
    }

    const corrections: ResourceRevisionValue[] = []

    for (const resource of input.corrections.toSorted((a, b) => a.revision - b.revision)) {
      const entity = ResourceRevisionValue.create(resource)
      const key = JSON.stringify([resource.type, resource.id])
      const previous = heads.get(key)

      if (
        entity instanceof Error ||
        previous === undefined ||
        entity.organizationId !== previous.organizationId ||
        entity.revision !== previous.revision + 1
      ) {
        return this.invalid()
      }

      corrections.push(entity)
      heads.set(key, entity)
    }

    const history = [...source, ...corrections]

    if (history.length > 100) {
      return this.invalid()
    }

    const effective = CompanyResourceEffectiveHistoryValue.create(history)

    if (effective instanceof Error) {
      return this.invalid()
    }

    for (const employment of snapshot.value.employments) {
      const timeline = CompanyEmploymentResourceTimelineValue.create(
        history.filter(
          (resource) => resource.type === "employment" && resource.id === employment.id,
        ),
      )

      if (timeline instanceof Error) {
        return this.invalid()
      }
    }

    // 照合用の有効区間だけを既存の人物・雇用ポリシーへ渡す。この版列は保存しない。
    const revisions = new Map<string, number>()

    const resources = effective.resources
      .toSorted((a, b) => a.revision - b.revision)
      .map((resource) => {
        const key = JSON.stringify([resource.type, resource.id])
        const revision = (revisions.get(key) ?? 0) + 1

        revisions.set(key, revision)

        return { ...resource.toProps(), revision }
      })

    const command = EmployeeResourceAdoptionEntity.create({ ...input.context, resources })

    if (command instanceof Error) {
      return command
    }

    const identity = command.validateSnapshotIdentity(snapshot)

    if (identity !== null) {
      return identity
    }

    const termination =
      input.terminationBoundaryCorrection === undefined
        ? null
        : EmployeeResourceAdoptionTerminationValue.create(
            snapshot.value,
            input.terminationBoundaryCorrection,
          )

    if (termination instanceof Error) {
      return termination
    }

    const error = command.validateFacts(termination?.source ?? snapshot.value)

    if (error !== null) {
      return error
    }

    return new EmployeeResourceAdoptionCorrectionValue(
      Object.freeze({
        command,
        termination,
        corrections: Object.freeze(corrections),
        heads: Object.freeze([...heads.values()]),
      }),
    )
  }

  private static invalid() {
    return new CompanyValidationError(
      "訂正履歴と確認した台帳が一致しません",
      "invalid_employee_resource_adoption_correction",
    )
  }
}
