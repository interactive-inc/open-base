import { companyId } from "@open-base/core/company/kernel/lib/company-id"
import { workforceResponsibilityType } from "@open-base/core/company/workforce/lib/workforce-responsibility-type"
import { z } from "zod"
import { ResourceRevisionValue } from "@open-base/core/company/revision/domain/values/resource-revision.value"
import { CompanyChangeValue } from "@open-base/core/company/revision/domain/values/company-change.value"
import {
  CompanyConflictError,
  CompanyValidationError,
} from "@open-base/core/company/kernel/domain/errors"
import { CalendarDateValue } from "@open-base/core/company/kernel/domain/values/calendar-date.value"
import { restoreOpaqueWorkforceId } from "@open-base/core/company/kernel/lib/opaque-workforce-id"
import type { OrgResponsibilityPeriod } from "@open-base/core/company/workforce/lib/workforce-schedule"
import type { ResponsibilityResourceAdoptionSnapshotValue } from "@open-base/core/company/organization/domain/values/responsibility-resource-adoption-snapshot.value"
import { CanonicalSystemJsonValue } from "@open-base/core/system/workflow/domain/values/audit/canonical-system-json.value"
import { ProposalDigestValue } from "@open-base/core/system/workflow/domain/values/workflow/proposal-digest.value"
import { ResponsibilityResourceConnectionValue } from "@open-base/core/company/organization/domain/values/responsibility-resource-connection.value"
import { COMPANY_DEFAULT_ORGANIZATION_ID } from "@open-base/core/company/kernel/lib/company-organization-identity"

const schema = z
  .object({
    commandId: z.string().regex(/^\S{1,200}$/),
    employeeId: z.string().regex(/^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/),
    expectedRevision: z
      .number()
      .int()
      .nonnegative()
      .max(Number.MAX_SAFE_INTEGER - 10_000),
    snapshotDigest: z.string().regex(/^[a-f0-9]{64}$/),
    observedOn: z.string().date(),
    reason: z.string().trim().min(1).max(1000),
    mappings: z
      .array(
        z
          .object({
            periodId: z.string().regex(/^\S{1,255}$/),
            responsibilityId: z.string().regex(/^\S{1,255}$/),
            authorityScopeId: z.string().regex(/^\S{1,255}$/),
            existingResourceId: z
              .string()
              .regex(/^\S{1,255}$/)
              .optional(),
          })
          .strict()
          .readonly(),
      )
      .min(1)
      .max(1000)
      .readonly(),
    actorAccountId: z.string().regex(/^\S{1,255}$/),
    recordedAt: z.number().int().nonnegative(),
  })
  .readonly()
type Props = z.infer<typeof schema>
export type ResponsibilityResourceAdoptionInput = Omit<Props, "actorAccountId" | "recordedAt">
type AdoptedResponsibility = Readonly<{
  resource: ResourceRevisionValue
  period: OrgResponsibilityPeriod
}>

/** 確認した全改訂を保全し、現在有効な訂正内容を公開責務へ接続する。 */
export class ResponsibilityResourceAdoptionEntity {
  readonly commandId
  readonly employeeId
  readonly expectedRevision
  readonly snapshotDigest
  readonly observedOn
  readonly reason
  readonly mappings
  readonly actorAccountId
  readonly recordedAt

  private constructor(props: Props) {
    this.commandId = props.commandId
    this.employeeId = props.employeeId
    this.expectedRevision = props.expectedRevision
    this.snapshotDigest = props.snapshotDigest
    this.observedOn = props.observedOn
    this.reason = props.reason
    this.mappings = props.mappings
    this.actorAccountId = props.actorAccountId
    this.recordedAt = props.recordedAt
    Object.freeze(this)
  }

  static create(props: Props): ResponsibilityResourceAdoptionEntity | CompanyValidationError {
    const parsed = schema.safeParse(props)

    if (!parsed.success) {
      return new CompanyValidationError(
        "責務の接続内容が不正です",
        "invalid_responsibility_adoption",
        {
          cause: parsed.error,
        },
      )
    }

    return new ResponsibilityResourceAdoptionEntity(parsed.data)
  }

  async toResponsibilities(
    snapshot: ResponsibilityResourceAdoptionSnapshotValue,
  ): Promise<ReadonlyArray<AdoptedResponsibility> | Error> {
    const source = snapshot.value

    if (
      source.employeeId !== this.employeeId ||
      snapshot.digest !== this.snapshotDigest ||
      source.organizationRevision !== this.expectedRevision ||
      source.pendingOperations !== 0
    ) {
      return new CompanyConflictError(
        "移行対象が変更されています。再確認してください",
        "responsibility_resource_adoption_conflict",
      )
    }

    if (source.employeeOrganizationId !== COMPANY_DEFAULT_ORGANIZATION_ID) {
      return new CompanyValidationError(
        "先に従業員と雇用の履歴を接続してください",
        "invalid_responsibility_adoption",
      )
    }

    const latest = new Map<string, (typeof source.periods)[number]>()

    for (const period of source.periods) {
      if (
        period.employeeId !== source.employeeId ||
        period.revision !== (latest.get(period.periodId)?.revision ?? 0) + 1 ||
        period.operationStatus !== "COMPLETED" ||
        period.actorAccountId === null ||
        period.reason === null ||
        period.evidenceReferencesJson === null ||
        period.requestFingerprint === null ||
        (period.endsOn !== null && period.endsOn <= period.startsOn)
      ) {
        return new CompanyValidationError(
          "責務履歴に欠落または所有者の不一致があります",
          "invalid_responsibility_adoption",
        )
      }

      latest.set(period.periodId, period)
    }

    if (
      [...latest.values()].some(
        (period) => period.resourceId !== null && period.periodRevision !== period.revision,
      )
    ) {
      return new CompanyConflictError(
        "責務の接続版が更新されています",
        "responsibility_resource_adoption_conflict",
      )
    }

    const unbound = [...latest.values()].filter((period) => period.resourceId === null)

    if (unbound.length === 0 || unbound.length > 1000) {
      return new CompanyValidationError(
        "未接続の責務期間は1件から1000件で指定してください",
        "invalid_responsibility_adoption",
      )
    }

    if (
      this.mappings.length !== unbound.length ||
      new Set(this.mappings.map((mapping) => mapping.periodId)).size !== unbound.length ||
      this.mappings.some(
        (mapping) => !unbound.some((period) => period.periodId === mapping.periodId),
      )
    ) {
      return new CompanyValidationError(
        "未接続の全責務期間の接続先を指定してください",
        "invalid_responsibility_adoption",
      )
    }

    const responsibilities: AdoptedResponsibility[] = []

    for (const original of unbound) {
      const mapping = this.mappings.find((mapping) => mapping.periodId === original.periodId)

      if (mapping === undefined) {
        return new CompanyValidationError(
          "責務の接続先がありません",
          "invalid_responsibility_adoption",
        )
      }

      const canonical = CanonicalSystemJsonValue.create(original.periodId)

      if (canonical instanceof Error) {
        return canonical
      }

      const digest = await ProposalDigestValue.create(canonical)

      if (digest instanceof Error) {
        return digest
      }

      const resource = ResourceRevisionValue.create({
        organizationId: COMPANY_DEFAULT_ORGANIZATION_ID,
        type: "responsibility-assignment",
        id: companyId.generateCompanyId("responsibility-adoption-resource", digest.toString()),
        revision: 1,
        state: original.isVoid === 1 ? "void" : "active",
        effectiveFrom: CalendarDateValue.restore(original.startsOn),
        effectiveTo: original.endsOn === null ? null : CalendarDateValue.restore(original.endsOn),
        attributes: {
          responsibilityId: mapping.responsibilityId,
          authorityScopeId: mapping.authorityScopeId,
          holderType: "employee",
          holderId: original.employeeId,
          delegationAllowed: false,
        },
      })

      if (resource instanceof Error) {
        return resource
      }

      responsibilities.push({
        resource,
        period: {
          periodId: restoreOpaqueWorkforceId("period", original.periodId),
          revision: original.revision + 1,
          employeeId: restoreOpaqueWorkforceId("employee", original.employeeId),
          employmentId: restoreOpaqueWorkforceId("employment", original.employmentId),
          organizationUnitId: restoreOpaqueWorkforceId(
            "organization_unit",
            original.organizationUnitId,
          ),
          responsibilityType: workforceResponsibilityType.restoreWorkforceResponsibilityType(
            original.responsibilityType,
          ),
          startsOn: resource.effectiveFrom,
          endsOn: resource.effectiveTo,
          isVoid: original.isVoid === 1,
          recordedByActionId: restoreOpaqueWorkforceId(
            "personnel_action",
            companyId.organizationOperationId(`responsibility-adoption:${this.snapshotDigest}`),
          ),
          recordedAt: this.recordedAt,
        },
      })
    }

    return this.connectExisting(responsibilities, snapshot)
  }

  private connectExisting(
    responsibilities: ReadonlyArray<AdoptedResponsibility>,
    snapshot: ResponsibilityResourceAdoptionSnapshotValue,
  ): ReadonlyArray<AdoptedResponsibility> | Error {
    const groups = new Map<string, AdoptedResponsibility[]>()
    const connected: AdoptedResponsibility[] = []

    for (const entry of responsibilities) {
      const target = this.mappings.find(
        (mapping) => mapping.periodId === entry.period.periodId,
      )?.existingResourceId

      if (target === undefined) {
        connected.push(entry)

        continue
      }

      const group = groups.get(target) ?? []

      group.push(entry)
      groups.set(target, group)
    }

    for (const entry of groups) {
      const resolved = this.connectGroup(entry[0], entry[1], snapshot)

      if (resolved instanceof Error) {
        return resolved
      }

      connected.push(...resolved)
    }

    return connected
  }

  private connectGroup(
    target: string,
    entries: ReadonlyArray<AdoptedResponsibility>,
    snapshot: ResponsibilityResourceAdoptionSnapshotValue,
  ): ReadonlyArray<AdoptedResponsibility> | Error {
    const first = entries[0]

    if (first === undefined) {
      return new CompanyValidationError("接続対象がありません", "invalid_responsibility_connection")
    }

    const history: ResourceRevisionValue[] = []

    for (const row of snapshot.value.publicResponsibilities.filter(
      (resource) => resource.resourceId === target,
    )) {
      if (row.bindingEmployeeId !== null) {
        return new CompanyValidationError(
          "接続先は既に期間台帳へ接続されています",
          "invalid_responsibility_connection",
        )
      }

      const attributes = z.record(z.string(), z.json()).safeParse(
        (() => {
          try {
            return JSON.parse(row.attributesJson)
          } catch {
            return null
          }
        })(),
      )

      if (!attributes.success) {
        return new CompanyValidationError(
          "公開責務の属性が不正です",
          "invalid_responsibility_connection",
        )
      }

      const resource = ResourceRevisionValue.create({
        organizationId: COMPANY_DEFAULT_ORGANIZATION_ID,
        type: "responsibility-assignment",
        id: target,
        revision: row.revision,
        state: row.state,
        effectiveFrom: CalendarDateValue.restore(row.effectiveFrom),
        effectiveTo: row.effectiveTo === null ? null : CalendarDateValue.restore(row.effectiveTo),
        attributes: attributes.data,
      })

      if (resource instanceof Error) {
        return resource
      }

      history.push(resource)
    }

    const responsibilityId = first.resource.readText("responsibilityId")
    const authorityScopeId = first.resource.readText("authorityScopeId")

    if (responsibilityId === null || authorityScopeId === null) {
      return new CompanyValidationError(
        "接続先の定義がありません",
        "invalid_responsibility_connection",
      )
    }

    const connection = ResponsibilityResourceConnectionValue.create({
      history,
      periods: entries.map((entry) => entry.period),
      source: {
        ...first.period,
        responsibilityId,
        authorityScopeId,
      },
    })

    if (connection instanceof Error) {
      return connection
    }

    if (
      entries.some(
        (entry) =>
          entry.resource.readText("responsibilityId") !==
            first.resource.readText("responsibilityId") ||
          entry.resource.readText("authorityScopeId") !==
            first.resource.readText("authorityScopeId"),
      )
    ) {
      return new CompanyValidationError(
        "同じ接続先への定義が一致しません",
        "invalid_responsibility_connection",
      )
    }

    const resource = ResourceRevisionValue.create({
      ...connection.head.toProps(),
      revision: connection.head.revision + 1,
    })

    if (resource instanceof Error) {
      return resource
    }

    return entries.map((entry) => ({ ...entry, resource }))
  }

  toChanges(
    resources: ReadonlyArray<ResourceRevisionValue>,
  ): ReadonlyArray<CompanyChangeValue> | Error {
    const groups = new Map<string, ResourceRevisionValue[]>()

    for (const resource of new Map(
      resources.map((resource) => [
        `${resource.type}:${resource.id}:${resource.revision}`,
        resource,
      ]),
    ).values()) {
      const key = `${resource.type}:${resource.id}`
      const versions = groups.get(key) ?? []

      versions.push(resource)
      groups.set(key, versions)
    }

    const changes: CompanyChangeValue[] = []

    while (groups.size > 0) {
      const batch: ResourceRevisionValue[] = []

      for (const entry of groups) {
        if (batch.length === 100) {
          break
        }

        const resource = entry[1].shift()

        if (resource !== undefined) {
          batch.push(resource)
        }

        if (entry[1].length === 0) {
          groups.delete(entry[0])
        }
      }

      const change = CompanyChangeValue.create({
        commandId: `responsibility-adoption:${this.snapshotDigest}:${changes.length}`,
        expectedRevision: this.expectedRevision + changes.length,
        actorAccountId: this.actorAccountId,
        recordedAt: this.recordedAt,
        reason: this.reason,
        resources: batch,
      })

      if (change instanceof Error) {
        return change
      }

      changes.push(change)
    }

    return changes
  }
}
