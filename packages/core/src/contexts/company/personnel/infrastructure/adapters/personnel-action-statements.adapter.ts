import type { EmployeeId } from "@open-base/core/company/kernel/domain/values/employee-id.value"
import { type LifecycleSchedule } from "@open-base/core/company/kernel/domain/values/lifecycle-schedule.value"
import { HalfOpenPeriod } from "@open-base/core/lib/half-open-period"
import {
  CompanyOperationError,
  CompanyUnexpectedError,
} from "@open-base/core/company/kernel/domain/errors"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import { assignmentChanges } from "@open-base/core/database/statements/company/organization"
import { lifecycleChanges } from "@open-base/core/database/statements/company/employment/lifecycle-changes"
import { sql } from "drizzle-orm"
import { lifecycleOutbox } from "@open-base/core/database/schema/company/personnel/employee-lifecycle"
import { abortWhenPreviousStatementChangedNoRows } from "@open-base/core/lib/database/abort-when-previous-statement-changed-no-rows"
import { SystemAuditWriter } from "@open-base/core/system/audit/interface/operations/system-audit-writer"
import type { ConfirmedPersonnelAction } from "@open-base/core/company/personnel/domain/values/confirmed-personnel-action.value"
import { PersonnelActionInputValue } from "@open-base/core/company/personnel/domain/values/personnel-action-input.value"
import { LifecycleMutationSequenceValue } from "@open-base/core/company/personnel/domain/values/lifecycle-mutation-sequence.value"
import { PersonnelRecordJsonValue } from "@open-base/core/company/personnel/domain/values/personnel-record-json.value"
import { CreateCompanySystemAuditEventService } from "@open-base/core/company/personnel/domain/services/create-company-system-audit-event.service"
import { PersonnelPeriodStatementsAdapter } from "@open-base/core/company/personnel/infrastructure/adapters/personnel-period-statements.adapter"

type CurrentLifecycleProjection = {
  status: "active" | "leave" | "retired"
  departmentCode: string | null
  assignmentType: "primary" | null
  positionTitle: string | null
  managerEmployeeId: EmployeeId | null
  managerEmployeeCode: string | null
}

type Props = ConfirmedPersonnelAction &
  Readonly<{
    /** 公開した人、雇用、所属の履歴を進める文と、その履歴が扱う期間。 */
    journal: Readonly<{
      statements: ReadonlyArray<D1PreparedStatement>
      identityStatements: ReadonlyArray<D1PreparedStatement>
      openingEmploymentStatements: ReadonlyArray<D1PreparedStatement>
      assignmentPeriodIds: ReadonlySet<string>
      projectedEmploymentIds: ReadonlySet<string>
    }>
  }>

/** 人事発令を確定する文。版の競合の検査、発令の行、期間の版、公開した履歴、監査を一つのbatchに並べる。 */
export class PersonnelActionStatementsAdapter {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  prepare(props: Props): D1PreparedStatement[] | CompanyOperationError {
    const periodStatements = new PersonnelPeriodStatementsAdapter(this.c)
    const nextEmployeeRevision = props.revisions.employeeRevision + 1

    const canonicalMutations = new LifecycleMutationSequenceValue({
      mutations: props.projection.mutations,
    }).organizational

    // 訂正元を戻す途中で置換後の雇用を再び閉じない。各段階で親を開いてから子を開き、子を閉じてから親を閉じる。
    const persistenceMutations = [
      ...new LifecycleMutationSequenceValue({
        mutations: props.projection.mutations.slice(0, props.projection.restorationMutationCount),
      }).inWriteOrder,
      ...new LifecycleMutationSequenceValue({
        mutations: props.projection.mutations.slice(props.projection.restorationMutationCount),
      }).inWriteOrder,
    ]

    const nextOrganizationRevision =
      props.revisions.organizationRevision + canonicalMutations.length

    const before = this.currentProjection(
      props.scheduleBefore,
      props.businessDate,
      props.employeeCodes,
    )

    const after = this.currentProjection(
      props.projection.schedule,
      props.businessDate,
      props.employeeCodes,
    )

    const sourceAction = new PersonnelActionInputValue({ action: props.command.input }).effective

    if (this.c.var.auditContext === undefined) {
      return new CompanyUnexpectedError("人事発令の確定に失敗しました", {
        cause: new Error("Missing request audit"),
      })
    }

    const audit = new CreateCompanySystemAuditEventService().create({
      eventId: this.c.var.uuid(),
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
      before: this.toSafeAuditState(
        before,
        props.revisions.employeeRevision,
        props.revisions.organizationRevision,
        props.journal.assignmentPeriodIds.size === 0,
      ),
      after: this.toSafeAuditState(
        after,
        nextEmployeeRevision,
        nextOrganizationRevision,
        props.journal.assignmentPeriodIds.size === 0,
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
      requestAudit: this.c.var.auditContext,
    })

    if (audit instanceof Error) {
      return new CompanyUnexpectedError("人事発令の監査イベントを作成できません", { cause: audit })
    }

    const statements: Array<D1PreparedStatement> = []

    // 新しい従業員は、公開した人と従業員からの投影として作る。発令の行が参照するので先に置く。
    if (props.prospectiveEmployee !== undefined) {
      if (props.journal.identityStatements.length === 0) {
        return new CompanyUnexpectedError("新しい従業員の公開記録がありません")
      }

      statements.push(...props.journal.identityStatements)
    }

    if (props.projection.affectsOrganization) {
      statements.push(
        toD1Statement(
          this.c.env.DB,
          assignmentChanges.registerOrganizationChange({
            id: props.action.id,
            expectedRevision: props.revisions.organizationRevision,
            changeCount: canonicalMutations.length,
            recordedAt: props.action.recordedAt * 1_000,
            actorAccountId: String(props.command.session.accountId),
            reason: `personnel_action:${props.action.kind}`,
            evidenceReferencesJson: new PersonnelRecordJsonValue({
              record: [
                {
                  context: "company",
                  kind: "personnel_action",
                  id: props.action.id,
                  version: String(nextEmployeeRevision),
                },
              ],
            }).text,
          }),
        ),
      )
    }

    statements.push(
      toD1Statement(
        this.c.env.DB,
        lifecycleChanges.ensureRevision({
          employeeId: props.action.employeeId,
          updatedAt: props.action.recordedAt,
        }),
      ),
      toD1Statement(
        this.c.env.DB,
        lifecycleChanges.advanceRevision({
          employeeId: props.action.employeeId,
          updatedAt: props.action.recordedAt,
          expectedRevision: props.revisions.employeeRevision,
        }),
      ),
      abortWhenPreviousStatementChangedNoRows(this.c.env.DB),
    )

    statements.push(
      toD1Statement(
        this.c.env.DB,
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
          summaryJson: new PersonnelRecordJsonValue({ record: props.action.summary }).text,
        }),
      ),
      abortWhenPreviousStatementChangedNoRows(this.c.env.DB),
      // 訂正では元の発令を戻し終えてから新しい雇用を開く。同じ従業員の有効な雇用を並べない。
      ...persistenceMutations.flatMap((mutation, index) => [
        ...(index === props.projection.restorationMutationCount
          ? props.journal.openingEmploymentStatements
          : []),
        ...periodStatements.prepare({
          mutation,
          restoring: index < props.projection.restorationMutationCount,
          businessDate: props.businessDate,
          newEmploymentType: props.projection.newEmploymentType,
          publicAssignmentPeriodIds: props.journal.assignmentPeriodIds,
          projectedEmploymentIds: props.journal.projectedEmploymentIds,
        }),
      ]),
      ...(persistenceMutations.length <= props.projection.restorationMutationCount
        ? props.journal.openingEmploymentStatements
        : []),
      ...props.journal.statements,
    )

    if (props.projection.affectsOrganization) {
      statements.push(
        toD1Statement(this.c.env.DB, assignmentChanges.completeOrganizationChange(props.action.id)),
        abortWhenPreviousStatementChangedNoRows(this.c.env.DB),
      )
    }

    if (props.action.kind === "hire" || props.action.kind === "retired") {
      statements.push(
        toD1Statement(
          this.c.env.DB,
          sql`INSERT INTO ${lifecycleOutbox}
               (personnel_action_id, effect_type, payload_json, attempt_count,
                next_attempt_at, processed_at, last_error_code, created_at)
             VALUES (${props.action.id}, ${props.action.kind}, ${new PersonnelRecordJsonValue({ record: { actionId: props.action.id, employeeId: props.action.employeeId } }).text}, 0, ${props.action.recordedAt}, NULL, NULL, ${props.action.recordedAt})`,
        ),
      )
    }

    statements.push(...new SystemAuditWriter(this.c).prepareAppend(audit))

    return statements
  }

  private currentProjection(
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

  private toSafeAuditState(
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
}
