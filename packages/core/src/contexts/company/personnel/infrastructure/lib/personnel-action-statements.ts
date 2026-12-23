import { type EmployeeId } from "@open-base/core/company/kernel/lib/workforce-id"
import { type LifecycleSchedule } from "@open-base/core/company/kernel/domain/values/lifecycle-schedule.value"
import { HalfOpenPeriod } from "@open-base/core/lib/half-open-period"
import {
  CompanyOperationError,
  CompanyUnexpectedError,
} from "@open-base/core/company/kernel/domain/errors"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { type PersonnelActionPersistenceProps } from "@open-base/core/company/personnel/infrastructure/lib/personnel-action-persistence-props"
import { personnelPeriodStatements } from "@open-base/core/company/personnel/infrastructure/lib/personnel-period-statements"
import { createCompanySystemAuditEvent } from "@open-base/core/company/personnel/lib/create-company-system-audit-event"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import { assignmentChanges } from "@open-base/core/database/statements/company/organization"
import { lifecycleChanges } from "@open-base/core/database/statements/company/employment/lifecycle-changes"
import { stableLifecycleJson } from "@open-base/core/company/personnel/lib/lifecycle-json"
import { sql } from "drizzle-orm"
import { lifecycleOutbox } from "@open-base/core/database/schema/company/personnel/employee-lifecycle"
import { abortWhenPreviousStatementChangedNoRows } from "@open-base/core/lib/database/abort-when-previous-statement-changed-no-rows"
import { SystemAuditWriter } from "@open-base/core/system/audit/interface/operations/system-audit-writer"

type CurrentLifecycleProjection = {
  status: "active" | "leave" | "retired"
  departmentCode: string | null
  assignmentType: "primary" | null
  positionTitle: string | null
  managerEmployeeId: EmployeeId | null
  managerEmployeeCode: string | null
}

function currentProjection(
  schedule: LifecycleSchedule,
  date: string,
  employeeCodes: ReadonlyMap<EmployeeId, string>,
): CurrentLifecycleProjection {
  const employment = schedule.employments.find((period) =>
    new HalfOpenPeriod(period).containsDate(date),
  )

  if (employment === undefined) {
    return {
      status: "retired",
      departmentCode: null,
      assignmentType: null,
      positionTitle: null,
      managerEmployeeId: null,
      managerEmployeeCode: null,
    }
  }

  const status = schedule.statuses.find(
    (period) =>
      period.employmentPeriodId === employment.employmentId &&
      new HalfOpenPeriod(period).containsDate(date),
  )
  const primary = schedule.assignments.find(
    (period) =>
      period.employmentPeriodId === employment.employmentId &&
      period.assignmentType === "primary" &&
      new HalfOpenPeriod(period).containsDate(date),
  )

  return {
    status: status?.status ?? "active",
    departmentCode: primary?.departmentCode ?? null,
    assignmentType: primary === undefined ? null : "primary",
    positionTitle: primary?.positionTitle ?? null,
    managerEmployeeId: primary?.managerEmployeeId ?? null,
    managerEmployeeCode:
      primary?.managerEmployeeId === null || primary?.managerEmployeeId === undefined
        ? null
        : (employeeCodes.get(primary.managerEmployeeId) ?? null),
  }
}

function toSafeAuditState(
  state: CurrentLifecycleProjection,
  employeeRevision: number,
  organizationRevision: number,
  includeEmbeddedManager: boolean,
) {
  return {
    status: state.status,
    departmentCode: state.departmentCode,
    assignmentType: state.assignmentType,
    positionTitle: state.positionTitle,
    ...(includeEmbeddedManager ? { managerEmployeeCode: state.managerEmployeeCode } : {}),
    employeeRevision,
    organizationRevision,
  }
}

function unexpected(cause: unknown): CompanyOperationError {
  if (cause instanceof CompanyOperationError) {
    return cause
  }

  return new CompanyUnexpectedError("人事発令の確定に失敗しました", { cause })
}

function buildPersonnelActionStatements(
  c: Context,
  props: PersonnelActionPersistenceProps,
  journalStatements: ReadonlyArray<D1PreparedStatement>,
  publicAssignmentPeriodIds: ReadonlySet<string>,
  projectedEmploymentIds: ReadonlySet<string>,
  openingEmploymentStatements: ReadonlyArray<D1PreparedStatement>,
  identityStatements: ReadonlyArray<D1PreparedStatement>,
): D1PreparedStatement[] | CompanyOperationError {
  const db = c.env.DB
  const nextEmployeeRevision = props.revisions.employeeRevision + 1
  const canonicalMutations = personnelPeriodStatements.organizationMutations(
    props.projection.mutations,
  )
  // 訂正元を戻す途中で置換後の雇用を再び閉じない。各段階で親を開いてから子を開き、子を閉じてから親を閉じる。
  const persistenceMutations = [
    ...personnelPeriodStatements.orderedMutations(
      props.projection.mutations.slice(0, props.projection.restorationMutationCount),
    ),
    ...personnelPeriodStatements.orderedMutations(
      props.projection.mutations.slice(props.projection.restorationMutationCount),
    ),
  ]
  const nextOrganizationRevision = props.revisions.organizationRevision + canonicalMutations.length
  const before = currentProjection(props.scheduleBefore, props.businessDate, props.employeeCodes)
  const after = currentProjection(
    props.projection.schedule,
    props.businessDate,
    props.employeeCodes,
  )
  const sourceAction =
    props.command.input.kind === "corrected"
      ? props.command.input.replacementAction
      : props.command.input
  if (c.var.auditContext === undefined) {
    return unexpected(new Error("Missing request audit"))
  }
  const audit = createCompanySystemAuditEvent(c.var.uuid(), {
    actorAccountId: props.command.session.accountId,
    actorEmployeeId: props.command.session.employeeId,
    action:
      props.action.kind === "corrected"
        ? "employee.lifecycle.corrected"
        : "employee.lifecycle.applied",
    targetType: "employee",
    targetId: String(props.action.employeeId),
    outcome: "succeeded",
    reasonCode: null,
    authorization:
      props.action.sourceType === "application"
        ? { workflowTask: true, applicationId: props.action.sourceApplicationId }
        : { permission: "employee:lifecycle:apply" },
    before: toSafeAuditState(
      before,
      props.revisions.employeeRevision,
      props.revisions.organizationRevision,
      publicAssignmentPeriodIds.size === 0,
    ),
    after: toSafeAuditState(
      after,
      nextEmployeeRevision,
      nextOrganizationRevision,
      publicAssignmentPeriodIds.size === 0,
    ),
    metadata: {
      ...("positionReference" in sourceAction && sourceAction.positionReference !== undefined
        ? { positionReference: sourceAction.positionReference }
        : {}),
      actionKind: props.action.kind,
      effectiveOn: props.action.eventOn,
      ...(props.command.expectedCompanyRevision === undefined
        ? {}
        : { expectedCompanyRevision: props.command.expectedCompanyRevision }),
    },
    occurredAt: new Date(props.action.recordedAt * 1_000),
    requestAudit: c.var.auditContext,
  })
  if (audit instanceof Error) {
    return new CompanyUnexpectedError("人事発令の監査イベントを作成できません", { cause: audit })
  }
  const statements: Array<D1PreparedStatement> = []

  // 新しい従業員は、公開した人と従業員からの投影として作る。発令の行が参照するので先に置く。
  if (props.prospectiveEmployee !== undefined) {
    if (identityStatements.length === 0) {
      return new CompanyUnexpectedError("新しい従業員の公開記録がありません")
    }
    statements.push(...identityStatements)
  }

  if (props.projection.affectsOrganization) {
    statements.push(
      toD1Statement(
        db,
        assignmentChanges.registerOrganizationChange({
          id: props.action.id,
          expectedRevision: props.revisions.organizationRevision,
          changeCount: canonicalMutations.length,
          recordedAt: props.action.recordedAt * 1_000,
          actorAccountId: String(props.command.session.accountId),
          reason: `personnel_action:${props.action.kind}`,
          evidenceReferencesJson: stableLifecycleJson([
            {
              context: "company",
              kind: "personnel_action",
              id: props.action.id,
              version: String(nextEmployeeRevision),
            },
          ]),
        }),
      ),
    )
  }

  statements.push(
    toD1Statement(
      db,
      lifecycleChanges.ensureRevision({
        employeeId: props.action.employeeId,
        updatedAt: props.action.recordedAt,
      }),
    ),
    toD1Statement(
      db,
      lifecycleChanges.advanceRevision({
        employeeId: props.action.employeeId,
        updatedAt: props.action.recordedAt,
        expectedRevision: props.revisions.employeeRevision,
      }),
    ),
    abortWhenPreviousStatementChangedNoRows(db),
  )

  statements.push(
    toD1Statement(
      db,
      lifecycleChanges.recordAction({
        actionId: props.action.id,
        employeeId: props.action.employeeId,
        kind: props.action.kind,
        eventOn: props.action.eventOn,
        recordedAt: props.action.recordedAt,
        recordedByAccountId: props.action.recordedByAccountId,
        requestedByEmployeeId: props.action.requestedByEmployeeId,
        sourceType: props.action.sourceType,
        sourceApplicationId: props.action.sourceApplicationId,
        correctsActionId: props.action.correctsActionId,
        operationId: props.action.operationId,
        payloadFingerprint: props.action.payloadFingerprint,
        summaryJson: stableLifecycleJson(props.action.summary),
      }),
    ),
    abortWhenPreviousStatementChangedNoRows(db),
    // 訂正では元の発令を戻し終えてから新しい雇用を開く。同じ従業員の有効な雇用を並べない。
    ...persistenceMutations.flatMap((mutation, index) => [
      ...(index === props.projection.restorationMutationCount ? openingEmploymentStatements : []),
      ...personnelPeriodStatements.mutationStatements(db, mutation, {
        restoring: index < props.projection.restorationMutationCount,
        businessDate: props.businessDate,
        newEmploymentType: props.projection.newEmploymentType,
        publicAssignmentPeriodIds,
        projectedEmploymentIds,
      }),
    ]),
    ...(persistenceMutations.length <= props.projection.restorationMutationCount
      ? openingEmploymentStatements
      : []),
    ...journalStatements,
  )

  if (props.projection.affectsOrganization) {
    statements.push(
      toD1Statement(db, assignmentChanges.completeOrganizationChange(props.action.id)),
      abortWhenPreviousStatementChangedNoRows(db),
    )
  }

  if (props.action.kind === "hire" || props.action.kind === "retired") {
    statements.push(
      toD1Statement(
        db,
        sql`INSERT INTO ${lifecycleOutbox}
             (personnel_action_id, effect_type, payload_json, attempt_count,
              next_attempt_at, processed_at, last_error_code, created_at)
           VALUES (${props.action.id}, ${props.action.kind}, ${stableLifecycleJson({ actionId: props.action.id, employeeId: props.action.employeeId })}, 0, ${props.action.recordedAt}, NULL, NULL, ${props.action.recordedAt})`,
      ),
    )
  }

  statements.push(...new SystemAuditWriter(c).prepareAppend(audit))
  return statements
}

export const personnelActionStatements = Object.freeze({
  unexpected,
  buildPersonnelActionStatements,
})
