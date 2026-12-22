import type { Context } from "@open-base/core/lib/database/execution-context"
import {
  type DelegationSnapshot,
  RestoreDelegationSnapshotService,
} from "@open-base/core/system/workflow/domain/services/restore-delegation-snapshot.service"
import { sql } from "drizzle-orm"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import type { SystemAttestationView } from "@open-base/core/system/workflow/domain/values/workflow/system-task-view.value"
import { systemCaseReferenceSchema } from "@open-base/core/system/workflow/lib/cases/system-case-reference"
import { zAccountId } from "@open-base/core/system/identity/lib/authentication/account-id"
import { z } from "zod"

const restoreDelegationSnapshotService = new RestoreDelegationSnapshotService()

const dateSchema = z
  .number()
  .int()
  .transform((value) => new Date(value))
const delegationSchema = z
  .object({
    id: z.string().min(1).max(255),
    delegatorAccountId: zAccountId,
    delegateAccountId: zAccountId,
    scope: systemCaseReferenceSchema.nullable(),
    startsAt: dateSchema,
    endsAt: dateSchema,
    createdAt: dateSchema,
    revokedAt: dateSchema.nullable(),
    procedureKey: z.string().min(1).nullable(),
  })
  .strict()
function snapshotSql(caseId: string) {
  return sql`SELECT json_group_array(json_object(
  'id',id,'delegatorAccountId',delegator_account_id,'delegateAccountId',delegate_account_id,
  'scope',CASE WHEN scope_context IS NULL AND scope_kind IS NULL AND scope_id IS NULL AND scope_version IS NULL
    THEN NULL ELSE json_object('context',scope_context,'kind',scope_kind,'id',scope_id,'version',scope_version) END,
  'startsAt',starts_at,'endsAt',ends_at,'createdAt',created_at,'revokedAt',revoked_at,
  'procedureKey',procedure_key)) AS snapshot FROM (
    SELECT delegation.*,scope.procedure_key FROM system_delegations delegation
    LEFT JOIN system_delegation_procedure_scopes scope ON scope.delegation_id=delegation.id
    WHERE delegation.id IN (SELECT delegation_id FROM system_human_attestations WHERE case_id=${caseId})
    ORDER BY delegation.id
  )`
}

/** 過去の代理承認が参照する委任条件を復元し、当時の範囲と資格を検証する。 */
export class ReadPreservedRecordDelegationsAdapter {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async read(
    input: Readonly<{
      caseId: string
      subject: z.output<typeof systemCaseReferenceSchema>
      procedureKey: string
      attestations: ReadonlyArray<SystemAttestationView>
    }>,
  ) {
    try {
      const snapshot = await toD1Statement(this.c.env.DB, snapshotSql(input.caseId)).first<string>(
        "snapshot",
      )

      if (snapshot === null) {
        return new Error("record delegation history is unavailable")
      }

      const parsed = z.array(delegationSchema).safeParse(JSON.parse(snapshot))

      if (!parsed.success) {
        return new Error("record delegation history is invalid")
      }

      const delegations = new Map<string, DelegationSnapshot>()

      for (const row of parsed.data) {
        const delegation = restoreDelegationSnapshotService.restore({
          id: row.id,
          delegatorAccountId: row.delegatorAccountId,
          delegateAccountId: row.delegateAccountId,
          scope: row.scope,
          startsAt: row.startsAt,
          endsAt: row.endsAt,
          createdAt: row.createdAt,
          revokedAt: row.revokedAt,
        })

        if (delegation instanceof Error) {
          return delegation
        }

        if (
          row.procedureKey !== null &&
          (row.scope !== null || row.procedureKey !== input.procedureKey)
        ) {
          return new Error("record delegation procedure does not match")
        }

        delegations.set(row.id, delegation)
      }

      for (const attestation of input.attestations) {
        if (attestation.delegationId === null) {
          continue
        }

        const delegation = delegations.get(attestation.delegationId)

        if (
          delegation === undefined ||
          delegation.delegatorAccountId !== attestation.representedAccountId ||
          delegation.delegateAccountId !== attestation.actorAccountId ||
          !delegation.isActiveAt(attestation.decidedAt, input.subject)
        ) {
          return new Error("record attestation delegation is missing or invalid")
        }
      }

      return Object.freeze({
        delegations: Object.freeze(parsed.data),
        guard: toD1Statement(
          this.c.env.DB,
          sql`SELECT CASE WHEN EXISTS (
          SELECT 1 FROM (${snapshotSql(input.caseId)}) current WHERE current.snapshot=${snapshot}
        ) THEN 1 ELSE json_extract('{}','record_delegation_history_changed') END`,
        ),
      })
    } catch (cause) {
      return new Error("record delegation history is unavailable", { cause })
    }
  }
}
