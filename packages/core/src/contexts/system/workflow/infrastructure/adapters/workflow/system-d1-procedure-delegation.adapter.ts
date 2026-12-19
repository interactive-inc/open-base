import { sql } from "drizzle-orm"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import { abortWhenPreviousStatementChangedNoRows } from "@open-base/core/lib/database/abort-when-previous-statement-changed-no-rows"
import { isAbortedByGuard } from "@open-base/core/lib/database/is-aborted-by-guard"
import {
  zAccountId,
  type AccountId,
} from "@open-base/core/system/identity/domain/schemas/iam/account-id.schema"
import {
  procedureKeySchema,
  type ProcedureKey,
} from "@open-base/core/system/workflow/domain/schemas/workflow/procedure-key.schema"
import type { SystemD1Context } from "@open-base/core/lib/database/execution-context"

type DelegationRow = Readonly<{
  number: number
  id: string
  delegator_account_id: string
  delegate_account_id: string
  procedure_key: string | null
  starts_at: number
  ends_at: number
  revoked_at: number | null
  created_at: number
}>

export type SystemProcedureDelegationView = Readonly<{
  number: number
  id: string
  delegatorAccountId: AccountId
  delegateAccountId: AccountId
  procedureKey: ProcedureKey | null
  startsAt: Date
  endsAt: Date
  revokedAt: Date | null
  createdAt: Date
}>

type CreateSystemProcedureDelegationInput = Readonly<{
  delegatorAccountId: AccountId
  delegateAccountId: AccountId
  procedureKey: ProcedureKey | null
  startsAt: Date
  endsAt: Date
  createdAt: Date
}>

type RevokeSystemProcedureDelegationInput = Readonly<{
  number: number
  delegatorAccountId: AccountId
  revokedAt: Date
}>
type Context = SystemD1Context

/** Procedure scope付きSystem Delegationを原子的に永続化する。 */
export class SystemD1ProcedureDelegationAdapter {
  constructor(private readonly c: Context) {}

  async create(
    input: CreateSystemProcedureDelegationInput,
  ): Promise<SystemProcedureDelegationView | "overlap" | Error> {
    if (
      input.delegatorAccountId === input.delegateAccountId ||
      input.endsAt.getTime() <= input.startsAt.getTime() ||
      input.createdAt.getTime() > input.startsAt.getTime()
    ) {
      return new Error("invalid System delegation")
    }
    const id = crypto.randomUUID()
    const database = this.c.env.DB
    try {
      const overlap = await toD1Statement(
        database,
        sql`SELECT 1 AS found
         FROM system_delegations AS existing
         LEFT JOIN system_delegation_procedure_scopes AS existing_scope
           ON existing_scope.delegation_id = existing.id
         WHERE existing.delegator_account_id = ${input.delegatorAccountId}
           AND existing.revoked_at IS NULL
           AND existing.starts_at < ${input.endsAt.getTime()}
           AND existing.ends_at > ${input.startsAt.getTime()}
           AND (
             ${input.procedureKey} IS NULL
             OR existing_scope.procedure_key IS NULL
             OR existing_scope.procedure_key = ${input.procedureKey}
           )
         LIMIT 1`,
      ).first<number>("found")
      if (overlap === 1) return "overlap"
      const statements: D1PreparedStatement[] = [
        toD1Statement(
          database,
          sql`INSERT INTO system_delegations
             (id, delegator_account_id, delegate_account_id,
              starts_at, ends_at, created_at)
           SELECT ${id}, ${input.delegatorAccountId}, ${input.delegateAccountId}, ${input.startsAt.getTime()}, ${input.endsAt.getTime()}, ${input.createdAt.getTime()}
           WHERE EXISTS (
             SELECT 1 FROM system_accounts WHERE id = ${input.delegatorAccountId} AND status = 'active'
           ) AND EXISTS (
             SELECT 1 FROM system_accounts WHERE id = ${input.delegateAccountId} AND status = 'active'
           ) AND NOT EXISTS (
             SELECT 1
             FROM system_delegations AS existing
             LEFT JOIN system_delegation_procedure_scopes AS existing_scope
               ON existing_scope.delegation_id = existing.id
             WHERE existing.delegator_account_id = ${input.delegatorAccountId}
               AND existing.revoked_at IS NULL
               AND existing.starts_at < ${input.endsAt.getTime()}
               AND existing.ends_at > ${input.startsAt.getTime()}
               AND (
                 ${input.procedureKey} IS NULL
                 OR existing_scope.procedure_key IS NULL
                 OR existing_scope.procedure_key = ${input.procedureKey}
               )
           )`,
        ),
        abortWhenPreviousStatementChangedNoRows(database),
      ]
      if (input.procedureKey !== null) {
        statements.push(
          toD1Statement(
            database,
            sql`INSERT INTO system_delegation_procedure_scopes
               (delegation_id, procedure_key)
             VALUES (${id}, ${input.procedureKey})`,
          ),
        )
      }
      statements.push(
        toD1Statement(
          database,
          sql`INSERT INTO system_delegation_numbers (delegation_id) VALUES (${id})`,
        ),
        toD1Statement(
          database,
          sql`SELECT number.number, delegation.id, delegation.delegator_account_id,
                  delegation.delegate_account_id, procedure_scope.procedure_key,
                  delegation.starts_at, delegation.ends_at, delegation.revoked_at,
                  delegation.created_at
           FROM system_delegations AS delegation
           JOIN system_delegation_numbers AS number
             ON number.delegation_id = delegation.id
           LEFT JOIN system_delegation_procedure_scopes AS procedure_scope
             ON procedure_scope.delegation_id = delegation.id
           WHERE delegation.id = ${id}`,
        ),
      )
      const results = await database.batch<DelegationRow>(statements)
      const row = results.at(-1)?.results.at(0)
      return row === undefined ? new Error("System delegation is missing") : this.restore(row)
    } catch (cause) {
      if (isAbortedByGuard(cause)) return "overlap"
      return cause instanceof Error
        ? cause
        : new Error("failed to create System delegation", { cause })
    }
  }

  async list(accountId: AccountId): Promise<ReadonlyArray<SystemProcedureDelegationView> | Error> {
    try {
      const rows = await toD1Statement(
        this.c.env.DB,
        sql`SELECT number.number, delegation.id, delegation.delegator_account_id,
                delegation.delegate_account_id, procedure_scope.procedure_key,
                delegation.starts_at, delegation.ends_at, delegation.revoked_at,
                delegation.created_at
         FROM system_delegations AS delegation
         JOIN system_delegation_numbers AS number ON number.delegation_id = delegation.id
         LEFT JOIN system_delegation_procedure_scopes AS procedure_scope
           ON procedure_scope.delegation_id = delegation.id
         WHERE delegation.delegator_account_id = ${accountId} OR delegation.delegate_account_id = ${accountId}
         ORDER BY delegation.starts_at, number.number`,
      ).all<DelegationRow>()
      const result: SystemProcedureDelegationView[] = []
      for (const row of rows.results) {
        const restored = this.restore(row)
        if (restored instanceof Error) return restored
        result.push(restored)
      }
      return result
    } catch (cause) {
      return cause instanceof Error
        ? cause
        : new Error("failed to list System delegations", { cause })
    }
  }

  async revoke(input: RevokeSystemProcedureDelegationInput): Promise<true | "not_found" | Error> {
    try {
      const result = await toD1Statement(
        this.c.env.DB,
        sql`UPDATE system_delegations
         SET revoked_at = ${input.revokedAt.getTime()}
         WHERE id = (
           SELECT delegation_id FROM system_delegation_numbers WHERE number = ${input.number}
         )
           AND delegator_account_id = ${input.delegatorAccountId}
           AND revoked_at IS NULL
           AND ${input.revokedAt.getTime()} >= created_at
           AND ${input.revokedAt.getTime()} <= ends_at
         RETURNING id`,
      ).first<string>("id")

      return result === null ? "not_found" : true
    } catch (cause) {
      return cause instanceof Error
        ? cause
        : new Error("failed to revoke System delegation", { cause })
    }
  }

  private restore(row: DelegationRow): SystemProcedureDelegationView | Error {
    const delegatorAccountId = zAccountId.safeParse(row.delegator_account_id)
    const delegateAccountId = zAccountId.safeParse(row.delegate_account_id)
    const procedureKey =
      row.procedure_key === null ? null : procedureKeySchema.safeParse(row.procedure_key)
    if (
      !delegatorAccountId.success ||
      !delegateAccountId.success ||
      (procedureKey !== null && !procedureKey.success)
    ) {
      return new Error("System delegation contains invalid identity data")
    }

    return {
      number: row.number,
      id: row.id,
      delegatorAccountId: delegatorAccountId.data,
      delegateAccountId: delegateAccountId.data,
      procedureKey: procedureKey === null ? null : procedureKey.data,
      startsAt: new Date(row.starts_at),
      endsAt: new Date(row.ends_at),
      revokedAt: row.revoked_at === null ? null : new Date(row.revoked_at),
      createdAt: new Date(row.created_at),
    }
  }
}
