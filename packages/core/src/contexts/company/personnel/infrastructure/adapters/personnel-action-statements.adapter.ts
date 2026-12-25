import { CompanyOperationError } from "@open-base/core/company/kernel/domain/errors"
import type { EmployeeHistoryEntity } from "@open-base/core/company/personnel/domain/entities/employee-history.entity"
import type { ConfirmedPersonnelAction } from "@open-base/core/company/personnel/domain/values/confirmed-personnel-action.value"
import { PersonnelActionInputValue } from "@open-base/core/company/personnel/domain/values/personnel-action-input.value"
import { PersonnelRecordJsonValue } from "@open-base/core/company/personnel/domain/values/personnel-record-json.value"
import { PersonnelWriteFailureAdapter } from "@open-base/core/company/personnel/infrastructure/adapters/personnel-write-failure.adapter"
import { CompanyResourceJournal } from "@open-base/core/company/revision/interface/operations/company-resource-journal"
import { lifecycleOutbox } from "@open-base/core/database/schema/company/personnel/employee-lifecycle"
import { lifecycleChanges } from "@open-base/core/database/statements/company/employment/lifecycle-changes"
import { organizationChanges } from "@open-base/core/database/statements/company/organization"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import { abortWhenPreviousStatementChangedNoRows } from "@open-base/core/lib/database/abort-when-previous-statement-changed-no-rows"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"

/** 人事発令を確定する文。台帳の版、従業員と組織の版、発令の行、監査を一つのbatchに並べる。 */
export class PersonnelActionStatementsAdapter {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async prepare(
    props: ConfirmedPersonnelAction,
  ): Promise<D1PreparedStatement[] | CompanyOperationError> {
    const journal =
      props.change === null
        ? { statements: [], commit: null }
        : await new CompanyResourceJournal(this.c).prepare(props.change)

    if (journal instanceof Error) {
      return new PersonnelWriteFailureAdapter(this.c).refusal(journal)
    }

    return [
      // 新しい従業員の行は台帳の文が作る。発令の行がそれを参照するので、台帳の文を先に置く。
      ...journal.statements,
      ...this.recordAction(props),
      ...(props.change?.affectsOrganization === true
        ? [
            toD1Statement(
              this.c.env.DB,
              organizationChanges.advanceRevision({ updatedAt: props.change.recordedAt }),
            ),
          ]
        : []),
      ...this.audit(props),
      ...(journal.commit === null ? [] : [journal.commit]),
    ]
  }

  private recordAction(props: ConfirmedPersonnelAction): ReadonlyArray<D1PreparedStatement> {
    const input = new PersonnelActionInputValue({ action: props.command.input })

    const statements = [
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
          input: new PersonnelRecordJsonValue({ record: input.declared }).text,
          summaryJson: new PersonnelRecordJsonValue({ record: props.action.summary }).text,
        }),
      ),
    ]

    if (props.action.kind !== "hire" && props.action.kind !== "retired") {
      return statements
    }

    const payload = new PersonnelRecordJsonValue({
      record: { actionId: props.action.id, employeeId: props.action.employeeId },
    })

    return [
      ...statements,
      toD1Statement(
        this.c.env.DB,
        sql`INSERT INTO ${lifecycleOutbox}
             (personnel_action_id, effect_type, payload_json, attempt_count,
              next_attempt_at, processed_at, last_error_code, created_at)
           VALUES (${props.action.id}, ${props.action.kind}, ${payload.text}, 0, ${props.action.recordedAt}, NULL, NULL, ${props.action.recordedAt})`,
      ),
    ]
  }

  private audit(props: ConfirmedPersonnelAction): ReadonlyArray<D1PreparedStatement> {
    const action = new PersonnelActionInputValue({ action: props.command.input }).effective

    return this.c.var.revisions.access.audit({
      targetType: "employee",
      targetId: props.action.employeeId,
      revision: props.revisions.employeeRevision + 1,
      action:
        props.action.kind === "corrected"
          ? "employee.lifecycle.corrected"
          : "employee.lifecycle.applied",
      before: {
        ...this.stateOf(props, props.projection.before),
        employeeRevision: props.revisions.employeeRevision,
        organizationRevision: props.revisions.organizationRevision,
      },
      after: {
        ...this.stateOf(props, props.projection.after),
        employeeRevision: props.revisions.employeeRevision + 1,
        organizationRevision:
          props.revisions.organizationRevision + Number(props.change?.affectsOrganization === true),
      },
      metadata: {
        ...("positionReference" in action && action.positionReference !== undefined
          ? { positionReference: action.positionReference }
          : {}),
        actionKind: props.action.kind,
        effectiveOn: props.action.eventOn,
        ...(props.command.expectedCompanyRevision === undefined
          ? {}
          : { expectedCompanyRevision: props.command.expectedCompanyRevision }),
      },
    })
  }

  /** 会社の営業日の、監査に残してよい在籍状態と主務。 */
  private stateOf(props: ConfirmedPersonnelAction, history: EmployeeHistoryEntity) {
    const employment = history.employmentOn(props.businessDate)
    const primary = history.assignmentOn(props.businessDate, "primary")

    if (employment === null || primary === null) {
      return {
        status:
          employment === null
            ? "retired"
            : employment.period.attributes.status === "ON_LEAVE"
              ? "leave"
              : "active",
        departmentCode: null,
        assignmentType: null,
        positionTitle: null,
      }
    }

    return {
      status: employment.period.attributes.status === "ON_LEAVE" ? "leave" : "active",
      departmentCode: props.references.departmentCodeOn(
        String(primary.period.attributes.organizationUnitId),
        props.businessDate,
      ),
      assignmentType: "primary",
      positionTitle: primary.period.attributes.positionTitle ?? null,
    }
  }
}
