import type { Context } from "@open-base/core/lib/database/execution-context"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import { sql } from "drizzle-orm"
import { z } from "zod"
import { CompanyUnavailableError } from "@open-base/core/company/kernel/domain/errors"
import { GradeAwardSourceSnapshotValue } from "@open-base/core/company/workforce/domain/values/grade-award-source-snapshot.value"
import { COMPANY_DEFAULT_ORGANIZATION_ID } from "@open-base/core/company/kernel/lib/company-organization-identity"

const recordSchema = z.object({
  command_id: z.string(),
  employee_id: z.string(),
  fingerprint: z.string(),
  actor_account_id: z.string(),
  reason: z.string(),
  observed_on: z.string().date(),
  observed_company_revision: z.number().int().nonnegative(),
  snapshot_digest: z.string(),
  source_json: z.string(),
  recorded_at: z.number().int().nonnegative(),
})

/** 旧台帳に依存せず、保全済みの等級付与原文と主体を取得する。 */
export class GradeAwardArchiveReadAdapter {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async find(commandId: string) {
    try {
      const row = await toD1Statement(
        this.c.env.DB,
        sql`SELECT * FROM company_grade_award_archives WHERE organization_id = ${COMPANY_DEFAULT_ORGANIZATION_ID} AND command_id = ${commandId}`,
      ).first()

      if (row === null) {
        return null
      }

      const record = recordSchema.parse(row)
      const source = await GradeAwardSourceSnapshotValue.create(record.source_json)

      if (source instanceof Error) {
        return this.unavailable(source)
      }

      if (
        source.digest !== record.snapshot_digest ||
        source.value.employeeId !== record.employee_id ||
        source.value.organizationRevision !== record.observed_company_revision
      ) {
        return this.unavailable(new Error("archive evidence mismatch"))
      }

      return {
        commandId: record.command_id,
        employeeId: record.employee_id,
        actorAccountId: record.actor_account_id,
        reason: record.reason,
        observedOn: record.observed_on,
        observedCompanyRevision: record.observed_company_revision,
        recordedAt: record.recorded_at,
        snapshotDigest: record.snapshot_digest,
        source: source.value,
      }
    } catch (cause) {
      return this.unavailable(cause)
    }
  }

  async findByEmployee(employeeId: string) {
    try {
      const row = await toD1Statement(
        this.c.env.DB,
        sql`SELECT command_id FROM company_grade_award_archives WHERE organization_id = ${COMPANY_DEFAULT_ORGANIZATION_ID} AND employee_id = ${employeeId}`,
      ).first<{ command_id: string }>()

      if (row === null) {
        return null
      }

      return this.find(row.command_id)
    } catch (cause) {
      return this.unavailable(cause)
    }
  }

  private unavailable(cause: unknown) {
    return new CompanyUnavailableError(
      "等級付与の原記録を取得できませんでした",
      "grade_award_archive_unavailable",
      { cause },
    )
  }
}
