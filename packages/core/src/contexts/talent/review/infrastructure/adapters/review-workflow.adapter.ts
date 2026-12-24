import { ProcedureKeyValue } from "@open-base/core/system/workflow/domain/values/procedure-key.value"
import {
  ApplicationError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
  UnavailableError,
  UnprocessableError,
} from "@open-base/core/lib/errors"
import type { BatchStatement } from "@open-base/core/lib/database/batch-statement"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { PrepareWorkflowCancellation } from "@open-base/core/system/workflow/interface/operations/prepare-workflow-cancellation"
import { PrepareWorkflowDecision } from "@open-base/core/system/workflow/interface/operations/prepare-workflow-decision"
import { PrepareWorkflowStart } from "@open-base/core/system/workflow/interface/operations/prepare-workflow-start"
import { SaveWorkflowCase } from "@open-base/core/system/workflow/interface/operations/save-workflow-case"
import { FindWorkflowCase } from "@open-base/core/system/workflow/interface/queries/find-workflow-case"
import type { ReviewSession } from "@open-base/core/talent/review/domain/values/review-session.value"
import type { ReviewCommandValue } from "@open-base/core/talent/review/domain/values/review-command.value"
import type { ReviewSheetEntity } from "@open-base/core/talent/review/domain/entities/review-sheet.entity"
import type { ReviewCycleEntity } from "@open-base/core/talent/review/domain/entities/review-cycle.entity"
import { ReviewSheetRepository } from "@open-base/core/talent/review/infrastructure/repositories/review-sheet.repository"
import { ReviewCycleRepository } from "@open-base/core/talent/review/infrastructure/repositories/review-cycle.repository"
import { ReviewPhaseValue } from "@open-base/core/talent/review/domain/values/review-phase.value"
import { ReviewAccessAdapter } from "@open-base/core/talent/review/infrastructure/adapters/review-access.adapter"
import { ReadSystemProcedure } from "@open-base/core/system/workflow/interface/queries/read-system-procedure"
import { SystemProposals } from "@open-base/core/system/workflow/interface/queries/system-proposals"
import { BuildProcedurePublication } from "@open-base/core/system/workflow/interface/operations/build-procedure-publication"
import { CompanyProcedureDecisionValue } from "@open-base/core/company/organization/domain/values/company-procedure-decision.value"
import { CompanyEmployeeDirectory } from "@open-base/core/company/workforce/interface/queries/company-employee-directory"
import { ResolveCompanyProcedureTask } from "@open-base/core/company/organization/interface/queries/resolve-company-procedure-task"
import { AuthorizeCompanyProcedureDecision } from "@open-base/core/company/organization/interface/queries/authorize-company-procedure-decision"
import { CompanyOperationError } from "@open-base/core/company/kernel/domain/errors"

type ReviewDecisionTarget = {
  proposal_version: number
  proposal_digest: string
  task_key: string
  task_round: number
}

/** 評価の正本とSystem案件を原子的に接続し、判断資格をCompanyへ委ねる。 */
export class ReviewWorkflowAdapter {
  constructor(private readonly c: Context) {}
  prepareCycle(
    session: ReviewSession,
    cycle: ReviewCycleEntity,
    workflows: { goals: unknown; evaluation: unknown },
  ) {
    const publications: BatchStatement[] = []

    for (const phase of ReviewPhaseValue.all()) {
      const policy = CompanyProcedureDecisionValue.create({
        approverRoles: [],
        workflow: workflows[phase.value],
      })

      if (policy instanceof Error || policy.workflow === null) {
        return new UnprocessableError("invalid_approval_workflow")
      }

      const statements = new BuildProcedurePublication(this.c).execute({
        key: cycle.procedureKeyOf(phase),
        revision: 1,
        title: `${cycle.name}: ${phase.value}`,
        category: "performance-review",
        description: null,
        inputSchema: { fields: [] },
        decisionPolicy: { ...policy },
        completionOperationKey: phase.completionOperationKey,
        createdByAccountId: session.actor.accountId,
        createdAt: new Date(cycle.createdAt),
      })

      if (statements instanceof Error) {
        return new UnprocessableError("invalid_review_procedure", undefined, { cause: statements })
      }

      publications.push(...statements)
    }

    return publications
  }
  async submit(
    session: ReviewSession,
    sheet: ReviewSheetEntity,
    phase: ReviewPhaseValue["value"],
    command: ReviewCommandValue,
    guards: ReadonlyArray<D1PreparedStatement>,
  ) {
    const next = sheet.submit(phase, session.now().toISOString()),
      repo = new ReviewSheetRepository(this.c)

    if (next instanceof ApplicationError) {
      return next
    }

    const cycle = await new ReviewCycleRepository(this.c).find(sheet.cycleId)

    if (cycle instanceof ApplicationError) {
      return cycle
    }

    if (cycle === null) {
      return new NotFoundError("cycle_not_found")
    }

    const key = cycle.procedureKeyOf(new ReviewPhaseValue({ value: phase }))

    const definition = await new ReadSystemProcedure(this.c).execute({
      key: new ProcedureKeyValue({ value: key }).value,
    })

    if (definition instanceof Error || definition === null || definition.revision !== 1) {
      return new ConflictError("review_procedure_changed")
    }

    const policy = CompanyProcedureDecisionValue.parse(JSON.parse(definition.decisionPolicyJson))

    if (policy instanceof Error) {
      return new UnprocessableError("invalid_approval_policy", undefined, { cause: policy })
    }

    const applicant = await new CompanyEmployeeDirectory(this.c).findById(session.actor.employeeId)

    if (applicant instanceof Error || applicant?.employment?.status !== "ACTIVE") {
      return new ForbiddenError("applicant_unavailable")
    }

    const payload = {
      sheet_id: sheet.id,
      sheet_revision: next.revision,
      phase,
      evaluation_policy: sheet.evaluationPolicy.terms(),
      goals: sheet.goals,
      self_assessments: phase === "evaluation" ? sheet.selfAssessments : [],
    }

    const resolved = await new ResolveCompanyProcedureTask(this.c).resolveCompanyProcedureTask({
      policy,
      payload,
      applicant: {
        employeeId: applicant.id,
        employeeCode: applicant.employeeCode,
        employmentStatus: applicant.employment.status,
        organizationUnitId: applicant.primaryAssignment?.organizationUnitId ?? null,
        organizationUnitCode: applicant.primaryAssignment?.organizationUnitCode ?? null,
        organizationUnitName: applicant.primaryAssignment?.organizationUnitName ?? null,
        positionTitle: applicant.primaryAssignment?.positionTitle ?? null,
      },
      activatedAt: session.now(),
      afterTaskKey: null,
      excludedEmployeeIds: new Set([session.actor.employeeId]),
    })

    if (resolved instanceof Error || resolved === null) {
      return new UnprocessableError("approval_authority_unresolvable", undefined, {
        cause: resolved,
      })
    }

    const started = await new PrepareWorkflowStart(this.c).execute({
      previous: null,
      procedureKey: definition.key,
      procedureRevision: definition.revision,
      body: payload,
      createdByAccountId: session.actor.accountId,
      createdAt: session.now(),
      firstTask: resolved.task,
      subject: {
        context: "performance-review",
        kind: "review-sheet",
        id: sheet.id,
        version: String(next.revision),
      },
    })

    if (started instanceof Error) {
      return this.refuse(session, sheet.id, command, "review_submission_conflict", started)
    }

    // 申請の番号は保存した時に決まるので、評価の版には保存の文が書き込む。
    const submitted = next.withApproval({
      number: 1,
      proposal_id: started.workflowCase.proposal.id,
      case_id: started.workflowCase.id,
      phase,
    })

    if (submitted instanceof ApplicationError) {
      return submitted
    }

    const records = repo.statements(
      session.actor.accountId,
      submitted,
      sheet.revision,
      command,
      started.workflowCase.proposal.seriesId,
    )

    if (records instanceof ApplicationError) {
      return records
    }

    const saved = await new SaveWorkflowCase(this.c).execute({
      before: [...guards, repo.guard(sheet.id, sheet.revision), ...resolved.guards],
      statements: started.statements,
      after: records,
    })

    if (saved instanceof Error) {
      return this.refuse(session, sheet.id, command, "review_submission_conflict", saved)
    }

    const result = await repo.replay(session.actor.accountId, command)

    if (result === null) {
      return new UnavailableError("sheet_unavailable")
    }

    return result
  }
  async decide(
    session: ReviewSession,
    sheet: ReviewSheetEntity,
    input: {
      action: "approve" | "reject" | "return"
      target: ReviewDecisionTarget
      assessments?: { goal_id: string; score: number; comment: string }[]
    },
    command: ReviewCommandValue,
    guards: ReadonlyArray<D1PreparedStatement>,
  ) {
    const repo = new ReviewSheetRepository(this.c)

    if (
      sheet.approval === null ||
      !["goals_pending", "evaluation_pending"].includes(sheet.status)
    ) {
      return new ConflictError("sheet_not_pending")
    }

    if (sheet.approval.phase === "evaluation" && input.action === "approve") {
      const refused = sheet.validateAssessments(input.assessments ?? [])

      if (refused) {
        return refused
      }
    }

    if (input.action !== "approve" && input.assessments !== undefined) {
      return new UnprocessableError("assessments_not_expected")
    }

    if (sheet.approval.phase === "goals" && input.assessments !== undefined) {
      return new UnprocessableError("assessments_not_expected")
    }

    const proposal = await new SystemProposals(this.c)
      .withVisibility({
        visibleCompletionOperationKeys: ReviewPhaseValue.all().map(
          (phase) => phase.completionOperationKey,
        ),
      })
      .findByNumber(sheet.approval.number)

    if (
      proposal instanceof Error ||
      proposal === null ||
      proposal.proposalId !== sheet.approval.proposal_id
    ) {
      return new ConflictError("proposal_changed")
    }

    const prepared = await new AuthorizeCompanyProcedureDecision(this.c).execute({
      proposal,
      decisionTarget: {
        proposalVersion: input.target.proposal_version,
        proposalDigest: input.target.proposal_digest,
        taskKey: input.target.task_key,
        taskRound: input.target.task_round,
      },
      actorAccountId: session.actor.accountId,
      actorEmployeeId: session.actor.employeeId,
      subjectEmployeeId: sheet.employeeId as typeof session.actor.employeeId,
      targetDepartmentCode: null,
      excludedEmployeeIds: new Set([sheet.employeeId as typeof session.actor.employeeId]),
      action: input.action === "approve" ? "approve" : "reject",
      decidedAt: session.now(),
    })

    if (prepared instanceof CompanyOperationError) {
      return prepared.code === "decision_target_changed"
        ? new ConflictError("decision_target_changed", undefined, { cause: prepared })
        : new ForbiddenError("decision_not_authorized", undefined, { cause: prepared })
    }

    if (prepared.action !== input.action) {
      return new UnprocessableError("decision_action_does_not_match_workflow")
    }

    const summary =
      sheet.approval.phase === "evaluation" && input.action === "approve"
        ? sheet.summarizeAssessments(input.assessments ?? [])
        : null

    if (summary instanceof ApplicationError) {
      return summary
    }

    const workflowCase = await new FindWorkflowCase(this.c).execute({
      caseId: sheet.approval.case_id,
    })

    if (workflowCase instanceof Error || workflowCase === null) {
      return new UnavailableError("workflow_unavailable", undefined, { cause: workflowCase })
    }

    const decided = new PrepareWorkflowDecision(this.c).execute({
      ...prepared,
      workflowCase,
      comment: command.reason,
      decidedAt: session.now(),
    })

    if (decided instanceof Error) {
      return this.refuse(session, sheet.id, command, "review_decision_conflict", decided)
    }

    const status = decided.workflowCase.status

    if (status === "cancelled" || status === "executed") {
      return new ConflictError("review_decision_conflict")
    }

    const next = sheet.decide(status, session.now().toISOString())

    if (next instanceof ApplicationError) {
      return next
    }

    const effects = repo.statements(
      session.actor.accountId,
      next,
      sheet.revision,
      command.withDetail({
        ...input,
        represented_account_id: prepared.representedAccountId,
        delegation_id: prepared.delegationId,
        ...(summary === null ? {} : { evaluation_summary: summary }),
      }),
    )

    if (effects instanceof ApplicationError) {
      return effects
    }

    const result = await new SaveWorkflowCase(this.c).execute({
      before: [...guards, repo.guard(sheet.id, sheet.revision), ...prepared.guards],
      statements: decided.statements,
      after: effects,
    })

    if (result instanceof Error) {
      return this.refuse(session, sheet.id, command, "review_decision_conflict", result)
    }

    const saved = await repo.replay(session.actor.accountId, command)

    if (saved === null) {
      return new UnavailableError("sheet_unavailable")
    }

    return saved
  }
  async cancel(
    session: ReviewSession,
    sheet: ReviewSheetEntity,
    command: ReviewCommandValue,
    guards: ReadonlyArray<D1PreparedStatement>,
  ) {
    const next = sheet.cancel(session.now().toISOString()),
      repo = new ReviewSheetRepository(this.c)

    if (next instanceof ApplicationError) {
      return next
    }

    if (
      !["goals_pending", "evaluation_pending"].includes(sheet.status) ||
      sheet.approval === null
    ) {
      return repo.save(session.actor.accountId, next, sheet.revision, command, guards, async () => {
        const current = await repo.find(sheet.id)

        if (current instanceof ApplicationError) {
          return current
        }

        const read = await new ReviewAccessAdapter(this.c).revealReplay(session, current)

        if (read instanceof ApplicationError) {
          return read
        }

        return [...read.guards, repo.guard(read.sheet.id, read.sheet.revision)]
      })
    }

    const effects = repo.statements(session.actor.accountId, next, sheet.revision, command)

    if (effects instanceof ApplicationError) {
      return effects
    }

    const workflowCase = await new FindWorkflowCase(this.c).execute({
      caseId: sheet.approval.case_id,
    })

    if (workflowCase instanceof Error || workflowCase === null) {
      return new UnavailableError("workflow_unavailable", undefined, { cause: workflowCase })
    }

    const cancelled = new PrepareWorkflowCancellation(this.c).execute({
      workflowCase,
      cancelledAt: session.now(),
    })

    const result =
      cancelled instanceof Error
        ? cancelled
        : await new SaveWorkflowCase(this.c).execute({
            before: [...guards, repo.guard(sheet.id, sheet.revision)],
            statements: cancelled.statements,
            after: effects,
          })

    if (result instanceof Error) {
      return this.refuse(session, sheet.id, command, "review_cancellation_conflict", result)
    }

    return next
  }

  /** 保存できなかったときに、同じ冪等キーの先の要求が保存していればその結果を返し、無ければ競合として断る。 */
  private async refuse(
    session: ReviewSession,
    sheetId: string,
    command: ReviewCommandValue,
    code: string,
    cause: Error,
  ) {
    return (
      (await this.revealed(session, sheetId, command)) ??
      new ConflictError(code, undefined, { cause })
    )
  }

  /** 同じ冪等キーで保存済みの結果を、今もシートを読めることを確かめてから返す。保存済みでなければ null。 */
  private async revealed(session: ReviewSession, sheetId: string, command: ReviewCommandValue) {
    const repo = new ReviewSheetRepository(this.c)
    const replay = await repo.replay(session.actor.accountId, command)

    if (replay === null || replay instanceof ApplicationError) {
      return replay
    }

    const current = await repo.find(sheetId)

    if (current instanceof ApplicationError) {
      return current
    }

    const read = await new ReviewAccessAdapter(this.c).revealReplay(session, current)

    if (read instanceof ApplicationError) {
      return read
    }

    const changed = await repo.verify([
      ...read.guards,
      repo.guard(read.sheet.id, read.sheet.revision),
    ])

    return changed ?? replay
  }
}
