import type { Context } from "@open-base/core/lib/database/execution-context"
import { CompanyOrganizationResourceJournalAdapter } from "@open-base/core/company/organization/infrastructure/adapters/company-organization-resource-journal.adapter"
import { OrganizationUnitChangeStatementAdapter } from "@open-base/core/company/organization/infrastructure/adapters/organization-unit-change-statement.adapter"
import { OrganizationWorkforceChangeEntity } from "@open-base/core/company/organization/domain/entities/organization-workforce-change.entity"
import {
  CompanyConflictError,
  CompanyOperationError,
  CompanyUnavailableError,
  CompanyValidationError,
} from "@open-base/core/company/kernel/domain/errors"
import type { CalendarDate } from "@open-base/core/company/kernel/domain/values/calendar-date-text.value"
import { ReadOrganizationUnits } from "@open-base/core/company/organization/interface/queries/read-organization-units"
import { sql } from "drizzle-orm"
import {
  organizationChangeOperations,
  organizationUnitPeriodVersions,
} from "@open-base/core/database/schema/company/organization/organization"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"

function writeError(cause: unknown): CompanyOperationError {
  const message = cause instanceof Error ? cause.message : String(cause)
  if (
    message.includes("organization revision conflict") ||
    message.includes("company_revision_conflict")
  ) {
    return new CompanyConflictError("組織情報が更新されています", "personnel_action_stale")
  }
  if (message.includes("UNIQUE constraint") || message.includes("request fingerprint")) {
    return new CompanyConflictError(
      "組織変更IDまたは組織コードが競合しています",
      "idempotency_conflict",
    )
  }
  if (message.includes("organization ")) {
    return new CompanyValidationError("組織変更後の状態が不正です", "invalid_change", {
      cause,
    })
  }
  return new CompanyUnavailableError(
    "組織変更を保存できません",
    "organization_change_unavailable",
    { cause },
  )
}

type FindCompletedOrganizationUnitChangeProps = Readonly<{
  operationId: string
  requestFingerprint: string
}>

type CompletedOrganizationUnitChange = Readonly<{
  resultingRevision: number
  organizationUnitId: string
}>

export class OrganizationWorkforceChangeRepository {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async readSnapshot(asOf: CalendarDate) {
    return new ReadOrganizationUnits(this.c).readSnapshot(asOf)
  }

  async find(
    props: FindCompletedOrganizationUnitChangeProps,
  ): Promise<CompletedOrganizationUnitChange | null | CompanyOperationError> {
    try {
      const existing = await toD1Statement(
        this.c.env.DB,
        sql`SELECT operation.resulting_revision, operation.status, operation.request_fingerprint,
                period.organization_unit_id
           FROM ${organizationChangeOperations} AS operation
           LEFT JOIN ${organizationUnitPeriodVersions} AS period
             ON period.recorded_by_action_id = operation.id
          WHERE operation.id = ${props.operationId}`,
      ).first<{
        resulting_revision: number
        status: "PENDING" | "COMPLETED"
        request_fingerprint: string
        organization_unit_id: string | null
      }>()

      if (existing === null) {
        return null
      }

      if (
        existing.status !== "COMPLETED" ||
        existing.request_fingerprint !== props.requestFingerprint ||
        existing.organization_unit_id === null
      ) {
        return new CompanyConflictError(
          "組織変更IDが別の操作に使われています",
          "idempotency_conflict",
        )
      }

      return {
        resultingRevision: existing.resulting_revision,
        organizationUnitId: existing.organization_unit_id,
      }
    } catch (cause) {
      return writeError(cause)
    }
  }

  async append(
    change: OrganizationWorkforceChangeEntity,
    requestFingerprint: string,
  ): Promise<
    | { resultingRevision: number; organizationUnitId: string; replayed: boolean }
    | CompanyOperationError
  > {
    try {
      const existing = await this.find({ operationId: change.operationId, requestFingerprint })

      if (existing instanceof CompanyOperationError) {
        return existing
      }

      if (existing !== null) {
        return { ...existing, replayed: true }
      }

      const journal = await new CompanyOrganizationResourceJournalAdapter(this.c).prepare(change)

      if (journal instanceof CompanyOperationError) {
        return journal
      }

      const statements = new OrganizationUnitChangeStatementAdapter(this.c).prepare(
        change,
        requestFingerprint,
      )

      const completed = statements.at(-1)

      if (completed === undefined) {
        return writeError(new Error("organization completion statement missing"))
      }

      const resultingRevision = change.expectedRevision + change.periodCount
      const organizationUnitId = change.unitPeriods[0]?.organizationUnitId ?? ""

      await this.c.env.DB.batch([
        ...this.c.var.revisions.access.guards,
        ...statements.slice(0, -1),
        ...journal,
        completed,
        ...this.c.var.revisions.access.audit({
          targetType: "organization_unit",
          targetId: organizationUnitId,
          revision: resultingRevision,
          action: "organization_unit.record.saved",
          metadata: { operationId: change.operationId },
        }),
      ])

      return {
        resultingRevision,
        organizationUnitId,
        replayed: false,
      }
    } catch (cause) {
      const raced = await this.find({ operationId: change.operationId, requestFingerprint })

      if (raced !== null && !(raced instanceof CompanyOperationError)) {
        return { ...raced, replayed: true }
      }

      if (raced instanceof CompanyConflictError) {
        return raced
      }

      return writeError(cause)
    }
  }
}
