import {
  CompanyConflictError,
  type CompanyOperationError,
  CompanyResourceValidationError,
  CompanyUnavailableError,
  CompanyValidationError,
} from "@open-base/core/company/kernel/domain/errors"
import type { OrganizationUnitChangeEntity } from "@open-base/core/company/organization/domain/entities/organization-unit-change.entity"
import type { OrganizationUnitSnapshotValue } from "@open-base/core/company/organization/domain/values/organization-unit-snapshot.value"
import { ReadOrganizationUnits } from "@open-base/core/company/organization/interface/queries/read-organization-units"
import { CompanyResourceJournal } from "@open-base/core/company/revision/interface/operations/company-resource-journal"
import { organizationChanges } from "@open-base/core/database/statements/company/organization"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"

/** 組織単位の変更を、会社の台帳へ版として足し、操作の受付を残す。 */
export class OrganizationUnitChangeRepository {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async readSnapshot(): Promise<OrganizationUnitSnapshotValue | CompanyOperationError> {
    const snapshot = await new ReadOrganizationUnits(this.c).readSnapshot()

    return snapshot instanceof Error
      ? new CompanyUnavailableError("組織情報を取得できません", "organization_change_unavailable", {
          cause: snapshot,
        })
      : snapshot
  }

  /** 同じ操作IDで確定した変更があれば、変えた組織単位を返す。送った内容が違えば競合を返す。 */
  async find(
    props: Readonly<{ operationId: string; requestFingerprint: string }>,
  ): Promise<Readonly<{ organizationUnitId: string }> | null | CompanyOperationError> {
    try {
      const receipt = await toD1Statement(
        this.c.env.DB,
        sql`SELECT request_fingerprint, organization_unit_id
          FROM company_organization_change_receipts WHERE id = ${props.operationId}`,
      ).first<{ request_fingerprint: string; organization_unit_id: string }>()

      if (receipt === null) {
        return null
      }

      return receipt.request_fingerprint === props.requestFingerprint
        ? { organizationUnitId: receipt.organization_unit_id }
        : new CompanyConflictError("組織変更IDが別の操作に使われています", "idempotency_conflict")
    } catch (cause) {
      return this.unavailable(cause)
    }
  }

  async save(entity: OrganizationUnitChangeEntity): Promise<null | CompanyOperationError> {
    const journal = await new CompanyResourceJournal(this.c).prepare(entity.change)

    if (journal instanceof Error) {
      return this.refusal(journal)
    }

    try {
      await this.c.env.DB.batch([
        ...this.c.var.revisions.access.guards,
        ...journal.statements,
        toD1Statement(
          this.c.env.DB,
          sql`INSERT INTO company_organization_change_receipts
              (id, request_fingerprint, organization_unit_id, recorded_at)
            VALUES (${entity.operationId}, ${entity.requestFingerprint}, ${entity.organizationUnitId}, ${entity.change.recordedAt})`,
        ),
        toD1Statement(
          this.c.env.DB,
          organizationChanges.advanceRevision({ updatedAt: entity.change.recordedAt }),
        ),
        journal.commit,
        ...this.c.var.revisions.access.audit({
          targetType: "organization_unit",
          targetId: entity.organizationUnitId,
          revision: entity.organizationRevision + 1,
          action: "organization_unit.record.saved",
          metadata: { operationId: entity.operationId },
        }),
      ])

      return null
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : String(cause)

      // 同じ会社の版か同じ操作IDで、先に別の変更が確定した。
      return message.includes("company_revision_conflict") || message.includes("UNIQUE constraint")
        ? new CompanyConflictError("組織情報が更新されています", "personnel_action_stale")
        : this.unavailable(cause)
    }
  }

  private refusal(cause: Error): CompanyOperationError {
    if (cause instanceof CompanyConflictError) {
      return new CompanyConflictError("組織情報が更新されています", "personnel_action_stale", {
        cause,
      })
    }

    return cause instanceof CompanyResourceValidationError
      ? new CompanyValidationError(
          "親組織、子組織、所属者の期間を確認してください",
          "invalid_change",
          { cause },
        )
      : this.unavailable(cause)
  }

  private unavailable(cause: unknown): CompanyUnavailableError {
    return new CompanyUnavailableError(
      "組織変更を保存できません",
      "organization_change_unavailable",
      { cause },
    )
  }
}
