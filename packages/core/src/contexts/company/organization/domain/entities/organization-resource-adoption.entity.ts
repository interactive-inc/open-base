import { companyId } from "@open-base/core/company/kernel/lib/company-id"
import { z } from "zod"
import { CompanyChangeValue } from "@open-base/core/company/revision/domain/values/company-change.value"
import type { ResourceRevisionInput } from "@open-base/core/company/revision/domain/values/resource-revision.value"
import {
  CompanyConflictError,
  CompanyValidationError,
} from "@open-base/core/company/kernel/domain/errors"
import { CalendarDateValue } from "@open-base/core/company/kernel/domain/values/calendar-date.value"
import type { OrganizationResourceAdoptionSnapshotValue } from "@open-base/core/company/organization/domain/values/organization-resource-adoption-snapshot.value"
import {
  COMPANY_DEFAULT_ORGANIZATION_ID,
  COMPANY_ROOT_ORGANIZATION_UNIT_ID,
} from "@open-base/core/company/kernel/lib/company-organization-identity"

const schema = z
  .object({
    commandId: z.string().regex(/^\S{1,200}$/),
    organizationUnitId: z.string().regex(/^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/),
    expectedRevision: z
      .number()
      .int()
      .nonnegative()
      .max(Number.MAX_SAFE_INTEGER - 100),
    snapshotDigest: z.string().regex(/^[a-f0-9]{64}$/),
    observedOn: z.string().date(),
    reason: z.string().trim().min(1).max(1000),
    actorAccountId: z.string().regex(/^\S{1,255}$/),
    recordedAt: z.number().int().nonnegative(),
    initializationConfirmation: z
      .object({
        startsOn: z.string().date(),
        evidenceReferences: z
          .array(
            z.object({
              context: z.string().trim().min(1).max(100),
              kind: z.string().trim().min(1).max(100),
              id: z.string().trim().min(1).max(512),
              version: z.string().trim().min(1).max(255),
            }),
          )
          .min(1)
          .max(20),
      })
      .optional(),
  })
  .readonly()
type Props = z.infer<typeof schema>
export type OrganizationResourceAdoptionInput = Omit<Props, "actorAccountId" | "recordedAt">

/** 確認した既存の組織履歴を、元の期間IDと訂正版を保って公開正本へ接続する。 */
export class OrganizationResourceAdoptionEntity {
  readonly commandId
  readonly organizationUnitId
  readonly expectedRevision
  readonly snapshotDigest
  readonly observedOn
  readonly reason
  readonly actorAccountId
  readonly recordedAt
  readonly initializationConfirmation

  private constructor(props: Props) {
    this.commandId = props.commandId
    this.organizationUnitId = props.organizationUnitId
    this.expectedRevision = props.expectedRevision
    this.snapshotDigest = props.snapshotDigest
    this.observedOn = props.observedOn
    this.reason = props.reason
    this.actorAccountId = props.actorAccountId
    this.recordedAt = props.recordedAt
    this.initializationConfirmation = props.initializationConfirmation
    Object.freeze(this)
  }
  static create(props: Props): OrganizationResourceAdoptionEntity | CompanyValidationError {
    const parsed = schema.safeParse(props)

    if (!parsed.success) {
      return new CompanyValidationError(
        "組織の接続内容が不正です",
        "invalid_organization_adoption",
        { cause: parsed.error },
      )
    }

    return new OrganizationResourceAdoptionEntity(parsed.data)
  }
  toChanges(
    snapshot: OrganizationResourceAdoptionSnapshotValue,
  ): ReadonlyArray<CompanyChangeValue> | CompanyConflictError | CompanyValidationError {
    const source = snapshot.value

    if (
      source.organizationUnit.id !== this.organizationUnitId ||
      snapshot.digest !== this.snapshotDigest ||
      (source.organizationRevision ?? 0) !== this.expectedRevision ||
      source.bindingOrganizationId !== null ||
      source.pendingOperations !== 0
    ) {
      return new CompanyConflictError(
        "移行対象が変更されています。再確認してください",
        "organization_resource_adoption_conflict",
      )
    }

    if (source.periods.length === 0 || source.periods.length > 100) {
      return new CompanyValidationError(
        "移行する期間履歴は1件から100件で指定してください",
        "invalid_organization_adoption",
      )
    }

    const revisions = new Map<string, number>()
    const changes: CompanyChangeValue[] = []

    for (const period of source.periods) {
      if (
        (period.recordedByActionId ===
          companyId.organizationOperationId("initialization:organization:default") ||
          period.recordedByActionId ===
            companyId.organizationOperationId("initialization:company:root")) &&
        period.actorAccountId === "system:initialization" &&
        period.recordedAt === 0
      ) {
        const confirmation = this.initializationConfirmation

        if (confirmation === undefined) {
          return new CompanyValidationError(
            "初期データの仮期間は組織の確定履歴へ接続できません",
            "organization_history_confirmation_required",
          )
        }

        if (
          source.periods.length !== 1 ||
          source.organizationUnit.id !== COMPANY_ROOT_ORGANIZATION_UNIT_ID ||
          source.organizationUnit.createdAt !== 0 ||
          period.organizationUnitId !== source.organizationUnit.id ||
          period.periodId !==
            companyId.generateCompanyId("initial-period", "company:root:initial") ||
          period.startsOn !== "1970-01-01" ||
          period.parentOrganizationUnitId !== null ||
          period.kind !== "COMPANY" ||
          period.revision !== 1 ||
          period.isVoid !== 0 ||
          period.endsOn !== null ||
          confirmation.startsOn > this.observedOn
        ) {
          return new CompanyValidationError(
            "確認対象の初期履歴が変更されています",
            "invalid_organization_adoption",
          )
        }

        const resource: ResourceRevisionInput = {
          organizationId: COMPANY_DEFAULT_ORGANIZATION_ID,
          type: "organization-unit",
          id: period.periodId,
          revision: 1,
          state: "void",
          effectiveFrom: CalendarDateValue.restore(period.startsOn),
          effectiveTo: null,
          attributes: {
            organizationUnitId: period.organizationUnitId,
            code: period.code,
            officialName: period.officialName,
            kind: period.kind,
            parentOrganizationUnitId: period.parentOrganizationUnitId,
          },
        }

        const change = CompanyChangeValue.createHistoryBatch({
          commandId: `org-adoption:${this.commandId}:0`,
          expectedRevision: this.expectedRevision,
          actorAccountId: this.actorAccountId,
          recordedAt: this.recordedAt,
          reason: this.reason,
          resources: [
            resource,
            {
              ...resource,
              revision: 2,
              state: "active",
              effectiveFrom: CalendarDateValue.restore(confirmation.startsOn),
            },
          ],
        })

        if (change instanceof Error) {
          return new CompanyValidationError(
            "確認した組織期間が不正です",
            "invalid_organization_adoption",
            { cause: change },
          )
        }

        return [change]
      }

      if (this.initializationConfirmation !== undefined) {
        return new CompanyValidationError(
          "初期データ以外の期間を置き換えることはできません",
          "invalid_organization_adoption",
        )
      }

      if (
        period.organizationUnitId !== source.organizationUnit.id ||
        period.revision !== (revisions.get(period.periodId) ?? 0) + 1
      ) {
        return new CompanyValidationError(
          "組織履歴に欠落または所有者の不一致があります",
          "invalid_organization_adoption",
        )
      }

      revisions.set(period.periodId, period.revision)

      const change = CompanyChangeValue.create({
        commandId: `org-adoption:${this.commandId}:${changes.length}`,
        expectedRevision: this.expectedRevision + changes.length,
        actorAccountId: this.actorAccountId,
        recordedAt: this.recordedAt,
        reason: this.reason,
        resources: [
          {
            organizationId: COMPANY_DEFAULT_ORGANIZATION_ID,
            type: "organization-unit",
            id: period.periodId,
            revision: period.revision,
            state: period.isVoid === 1 ? "void" : "active",
            effectiveFrom: CalendarDateValue.restore(period.startsOn),
            effectiveTo: period.endsOn === null ? null : CalendarDateValue.restore(period.endsOn),
            attributes: {
              organizationUnitId: period.organizationUnitId,
              code: period.code,
              officialName: period.officialName,
              kind: period.kind,
              parentOrganizationUnitId: period.parentOrganizationUnitId,
            },
          },
        ],
      })

      if (change instanceof Error) {
        return new CompanyValidationError("組織履歴が不正です", "invalid_organization_adoption", {
          cause: change,
        })
      }

      changes.push(change)
    }

    return changes
  }
}
