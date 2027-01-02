import {
  systemDelegationNumbers as numbers,
  systemDelegationProcedureScopes as procedureScopes,
} from "@open-base/core/database/schema/approval/workflow/system-procedure-delegation"
import { systemDelegations as delegations } from "@open-base/core/database/schema/approval/workflow/system-workflow"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import { abortUnless } from "@open-base/core/lib/database/abort-unless"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { isAbortedByGuard } from "@open-base/core/lib/database/is-aborted-by-guard"
import { ConflictError, UnavailableError } from "@open-base/core/lib/errors"
import { ActiveAccountIdsSql } from "@open-base/core/access/identity/interface/queries/active-account-ids-sql"
import { DelegationEntity } from "@open-base/core/approval/workflow/domain/entities/delegation.entity"
import { PendingDecisionSql } from "@open-base/core/approval/workflow/interface/queries/pending-decision-sql"
import { and, asc, eq, gt, isNull, lt, notExists, or, sql, type SQL } from "drizzle-orm"

/** 判断の委任を、番号と範囲と一緒に読み書きする。 */
export class DelegationRepository {
  private static readonly refusals = {
    delegation_account_unavailable: "delegation account is not an active human",
    delegation_overlap: "delegation period overlaps",
    delegation_target_changed: "delegation target changed",
    delegation_changed: "delegation was already changed",
  }

  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async findByNumber(number: number): Promise<DelegationEntity | null | UnavailableError> {
    const found = await this.read(eq(numbers.number, number))

    return found instanceof Error ? found : (found[0] ?? null)
  }

  /** 任せた分と任された分を、始まりの順に返す。取り消した分と終わった分も含む。 */
  listByAccount(
    accountId: DelegationEntity["delegatorAccountId"],
  ): Promise<ReadonlyArray<DelegationEntity> | UnavailableError> {
    return this.read(
      or(
        eq(delegations.delegatorAccountId, accountId),
        eq(delegations.delegateAccountId, accountId),
      ),
    )
  }

  /**
   * 新しい委任を足すか、読んだ委任の取り消しを残し、番号の付いた委任を返す。
   *
   * 判断するのは人だけなので、任せる側と任される側のどちらかが今は有効な人でなければ `delegation_account_unavailable`、
   * 同じ人の、範囲も期間も重なる委任があれば `delegation_overlap`、先に取り消されていれば `delegation_changed` で断る。
   */
  async save(
    delegation: DelegationEntity,
  ): Promise<DelegationEntity | ConflictError | UnavailableError> {
    const connection = this.c.env.DB

    try {
      const results = await connection.batch<{ number: number }>(
        (delegation.number === null
          ? this.prepareInsert(delegation)
          : this.prepareRevocation(delegation)
        ).map((statement) => toD1Statement(connection, statement)),
      )

      return new DelegationEntity({
        ...delegation,
        pendingTask: undefined,
        number: delegation.number ?? results.at(-1)?.results[0]?.number ?? null,
      })
    } catch (cause) {
      const refusal = Object.entries(DelegationRepository.refusals).find((entry) =>
        isAbortedByGuard(cause, entry[0]),
      )

      return refusal === undefined
        ? new UnavailableError("delegation_unavailable", undefined, { cause })
        : new ConflictError(refusal[1], refusal[0], { cause })
    }
  }

  private prepareInsert(delegation: DelegationEntity) {
    const database = this.c.var.database

    const active = new ActiveAccountIdsSql().execute({
      accountIds: [delegation.delegatorAccountId, delegation.delegateAccountId],
      humanAt: delegation.createdAt,
    })

    // どちらかが範囲を限らないか、同じ範囲を指していれば、一つの判断に二つの委任が当たる。
    const overlapping = database
      .select({ id: delegations.id })
      .from(delegations)
      .leftJoin(procedureScopes, eq(procedureScopes.delegationId, delegations.id))
      .where(
        and(
          eq(delegations.delegatorAccountId, delegation.delegatorAccountId),
          isNull(delegations.revokedAt),
          lt(delegations.startsAt, delegation.endsAt),
          gt(delegations.endsAt, delegation.startsAt),
          delegation.procedureKey === null
            ? undefined
            : or(
                isNull(procedureScopes.procedureKey),
                eq(procedureScopes.procedureKey, delegation.procedureKey),
              ),
          delegation.subject === null
            ? undefined
            : or(
                isNull(delegations.scopeContext),
                and(
                  eq(delegations.scopeContext, delegation.subject.context),
                  eq(delegations.scopeKind, delegation.subject.kind),
                  eq(delegations.scopeId, delegation.subject.id),
                  eq(delegations.scopeVersion, delegation.subject.version),
                ),
              ),
        ),
      )

    return [
      abortUnless({
        database,
        condition: sql`(SELECT count(*) FROM ${active}) = 2`,
        reason: "delegation_account_unavailable",
      }),
      ...(delegation.pendingTask === undefined
        ? []
        : [
            abortUnless({
              database,
              condition: sql`EXISTS (
            SELECT 1 FROM system_cases AS workflow_case
            JOIN system_proposal_cases AS link ON link.case_id = workflow_case.id
            JOIN system_proposals AS proposal ON proposal.id = link.proposal_id
            WHERE workflow_case.id = ${delegation.pendingTask.caseId}
              AND workflow_case.subject_context = ${delegation.subject?.context ?? null}
              AND workflow_case.subject_kind = ${delegation.subject?.kind ?? null}
              AND workflow_case.subject_id = ${delegation.subject?.id ?? null}
              AND workflow_case.subject_version = ${delegation.subject?.version ?? null}
              AND proposal.procedure_key = ${delegation.procedureKey}
              AND ${new PendingDecisionSql().forNewDelegation({
                delegatorAccountId: delegation.delegatorAccountId,
                delegateAccountId: delegation.delegateAccountId,
                at: delegation.createdAt,
                expectedTask: delegation.pendingTask,
              })}
          )`,
              reason: "delegation_target_changed",
            }),
          ]),
      abortUnless({
        database,
        condition: notExists(overlapping),
        reason: "delegation_overlap",
      }),
      database.insert(delegations).values({
        id: delegation.id,
        delegatorAccountId: delegation.delegatorAccountId,
        delegateAccountId: delegation.delegateAccountId,
        scopeContext: delegation.subject?.context,
        scopeKind: delegation.subject?.kind,
        scopeId: delegation.subject?.id,
        scopeVersion: delegation.subject?.version,
        startsAt: delegation.startsAt,
        endsAt: delegation.endsAt,
        createdAt: delegation.createdAt,
      }),
      ...(delegation.procedureKey === null
        ? []
        : [
            database
              .insert(procedureScopes)
              .values({ delegationId: delegation.id, procedureKey: delegation.procedureKey }),
          ]),
      database
        .insert(numbers)
        .values({ delegationId: delegation.id })
        .returning({ number: numbers.number }),
    ]
  }

  private prepareRevocation(delegation: DelegationEntity) {
    const database = this.c.var.database

    return [
      database
        .update(delegations)
        .set({ revokedAt: delegation.revokedAt })
        .where(and(eq(delegations.id, delegation.id), isNull(delegations.revokedAt))),
      abortUnless({ database, condition: sql`changes() = 1`, reason: "delegation_changed" }),
    ]
  }

  private async read(
    condition: SQL | undefined,
  ): Promise<ReadonlyArray<DelegationEntity> | UnavailableError> {
    try {
      const rows = await this.c.var.database
        .select({
          number: numbers.number,
          delegation: delegations,
          procedureKey: procedureScopes.procedureKey,
        })
        .from(delegations)
        .innerJoin(numbers, eq(numbers.delegationId, delegations.id))
        .leftJoin(procedureScopes, eq(procedureScopes.delegationId, delegations.id))
        .where(condition)
        .orderBy(asc(delegations.startsAt), asc(numbers.number))

      return rows.map(
        (row) =>
          new DelegationEntity({
            ...row.delegation,
            number: row.number,
            procedureKey: row.procedureKey,
            subject:
              row.delegation.scopeContext === null ||
              row.delegation.scopeKind === null ||
              row.delegation.scopeId === null ||
              row.delegation.scopeVersion === null
                ? null
                : {
                    context: row.delegation.scopeContext,
                    kind: row.delegation.scopeKind,
                    id: row.delegation.scopeId,
                    version: row.delegation.scopeVersion,
                  },
          }),
      )
    } catch (cause) {
      return new UnavailableError("delegation_unavailable", undefined, { cause })
    }
  }
}
