import type { Context } from "@open-base/core/lib/database/execution-context"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import { sql } from "drizzle-orm"
import { SystemAuditWriter } from "@open-base/core/system/audit/interface/operations/system-audit-writer"
import type { SystemAuditEventProps } from "@open-base/core/system/audit/lib/events/audit-event"
import type { z } from "zod"
import { preservedRecordSearchSchema } from "@open-base/core/system/record/lib/preservation/record-preservation-input"
import type { PreservedRecordDisclosurePolicyEntity } from "@open-base/core/system/record/domain/entities/preserved-record-disclosure-policy.entity"
import { SearchPreservedRecordsAdapter } from "@open-base/core/system/record/infrastructure/adapters/records/search-preserved-records.adapter"
import { PreservedRecordDisclosurePolicyRepository } from "@open-base/core/system/record/infrastructure/repositories/records/preserved-record-disclosure-policy.repository"

type OperationOptions = Readonly<{
  authorizationAssertions: (at: Date) => ReadonlyArray<D1PreparedStatement> | Error
}>
type Search = z.output<typeof preservedRecordSearchSchema> & Readonly<{ accountId: string }>

/** 開示資格の再検査と一覧の閲覧監査を同じtransactionで確定する。 */
export class DisclosePreservedRecordIndexPersistenceAdapter {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  withAuthorization(options: OperationOptions) {
    return Object.freeze({
      findCandidates: this.findCandidates.bind(this, options),
      write: this.write.bind(this, options),
    })
  }

  async findCandidates(options: OperationOptions, search: Search, after: string | null, at: Date) {
    const assertions = options.authorizationAssertions(at)

    if (assertions instanceof Error) {
      return assertions
    }

    return new SearchPreservedRecordsAdapter(this.c).findCandidates(
      {
        assertions,
      },
      search,
      after,
    )
  }

  async write(
    options: OperationOptions,
    input: Readonly<{
      policies: ReadonlyArray<PreservedRecordDisclosurePolicyEntity>
      accountId: string
      action: "read" | "export"
      purpose: string
      at: Date
      audit: SystemAuditEventProps
    }>,
  ) {
    const assertions = options.authorizationAssertions(input.at)

    if (assertions instanceof Error) {
      return assertions
    }

    if (assertions.length === 0) {
      return new Error("record authorization is required")
    }

    const guards = [...assertions]

    const repository = new PreservedRecordDisclosurePolicyRepository(this.c).withAuthorization({
      assertions: [],
    })

    for (const policy of input.policies) {
      const policyGuards = repository.prepareDisclosureGuard(policy, {
        recordId: policy.recordId,
        accountId: input.accountId,
        action: input.action,
        purpose: input.purpose,
        at: input.at,
      })

      if (policyGuards instanceof Error) {
        return policyGuards
      }

      guards.push(...policyGuards, this.preparePeriodGuard(policy, input))
    }

    return new SystemAuditWriter(this.c).append(input.audit, guards)
  }

  /** アプリで許可した後にも、最終保存のDB時刻で同じ主体・操作・目的の期間を検査する。 */
  private preparePeriodGuard(
    policy: PreservedRecordDisclosurePolicyEntity,
    input: Readonly<{ accountId: string; action: "read" | "export"; purpose: string; at: Date }>,
  ): D1PreparedStatement {
    return toD1Statement(
      this.c.env.DB,
      sql`WITH evaluation AS (
      SELECT max(${input.at.getTime()}, CAST(round((julianday('now') - 2440587.5) * 86400000) AS INTEGER)) AS at
    ) SELECT CASE WHEN EXISTS (
      SELECT 1 FROM system_record_disclosure_policies p, json_each(p.snapshot_json, '$.grants') grant_entry
      WHERE p.id = ${policy.id} AND p.revision = ${policy.revision} AND json_extract(p.snapshot_json, '$.status') = 'active'
        AND round((julianday(json_extract(p.snapshot_json, '$.publishedAt')) - 2440587.5) * 86400000) <= (SELECT at FROM evaluation)
        AND json_extract(grant_entry.value, '$.accountId') = ${input.accountId}
        AND EXISTS (SELECT 1 FROM json_each(grant_entry.value, '$.actions') WHERE value = ${input.action})
        AND EXISTS (SELECT 1 FROM json_each(grant_entry.value, '$.purposes') WHERE value = ${input.purpose})
        AND round((julianday(json_extract(grant_entry.value, '$.validFrom')) - 2440587.5) * 86400000) <= (SELECT at FROM evaluation)
        AND (json_extract(grant_entry.value, '$.validUntil') IS NULL OR
          round((julianday(json_extract(grant_entry.value, '$.validUntil')) - 2440587.5) * 86400000) > (SELECT at FROM evaluation))
    ) THEN 1 ELSE json_extract('{}', 'record_index_disclosure_expired') END`,
    )
  }
}
