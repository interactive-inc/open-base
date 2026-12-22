import {
  ApplicationError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
  UnavailableError,
  UnprocessableError,
} from "@open-base/core/lib/errors"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import { DecideWorkflowTask } from "@open-base/core/system/workflow/interface/operations/decide-workflow-task"
import { OpenProcedureStart } from "@open-base/core/system/workflow/interface/operations/open-procedure-start"
import { OpenCancelSystemProcedure } from "@open-base/core/system/workflow/interface/operations/open-cancel-system-procedure"
import type { ReviewSession } from "@open-base/core/talent/review/lib/review-session"
import type { ReviewCommand } from "@open-base/core/talent/review/lib/review-command"
import {
  ReviewSheetEntity,
  type ReviewPhase,
  type ReviewAssessment,
} from "@open-base/core/talent/review/domain/entities/review-sheet.entity"
import type { ReviewCycleEntity } from "@open-base/core/talent/review/domain/entities/review-cycle.entity"
import { ReviewSheetRepository } from "@open-base/core/talent/review/infrastructure/repositories/review-sheet.repository"
import { ReviewCycleRepository } from "@open-base/core/talent/review/infrastructure/repositories/review-cycle.repository"
import {
  REVIEW_COMPLETION_KEYS,
  ReviewAccessAdapter,
} from "@open-base/core/talent/review/infrastructure/adapters/review-access.adapter"
import { OpenSystemProcedures } from "@open-base/core/system/workflow/interface/operations/open-system-procedures"
import { OpenSystemProposals } from "@open-base/core/system/workflow/interface/operations/open-system-proposals"
import { OpenSystemWorkflow } from "@open-base/core/system/workflow/interface/operations/open-system-workflow"
import { BuildProcedurePublication } from "@open-base/core/system/workflow/interface/operations/build-procedure-publication"
import { procedureKeySchema } from "@open-base/core/system/workflow/lib/cases/procedure-key"
import { CompanyProcedureDecisionValue } from "@open-base/core/company/organization/domain/values/company-procedure-decision.value"
import { zApplicationWorkflow } from "@open-base/core/company/organization/lib/company-procedure-workflow"
import { OpenCompanyEmployeeDirectory } from "@open-base/core/company/workforce/interface/operations/open-company-employee-directory"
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
    const publications: D1PreparedStatement[] = []

    for (const phase of ["goals", "evaluation"] as const) {
      const workflow = zApplicationWorkflow.safeParse(workflows[phase])

      if (!workflow.success) {
        return new UnprocessableError("invalid_approval_workflow")
      }

      const policy = CompanyProcedureDecisionValue.create({
        approverRoles: [],
        workflow: workflow.data,
      })

      if (policy instanceof Error) {
        return new UnprocessableError("invalid_approval_policy", undefined, { cause: policy })
      }

      const statements = new BuildProcedurePublication(this.c).execute({
        key: phase === "goals" ? cycle.goalsProcedureKey : cycle.evaluationProcedureKey,
        revision: 1,
        title: `${cycle.name}: ${phase}`,
        category: "performance-review",
        description: null,
        inputSchema: { fields: [] },
        decisionPolicy: { ...policy },
        completionOperationKey:
          phase === "goals" ? REVIEW_COMPLETION_KEYS[0] : REVIEW_COMPLETION_KEYS[1],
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
    phase: ReviewPhase,
    command: ReviewCommand,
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

    const key = phase === "goals" ? cycle.goalsProcedureKey : cycle.evaluationProcedureKey

    const definition = await new OpenSystemProcedures(this.c)
      .withGuards({})
      .find(procedureKeySchema.parse(key))

    if (definition instanceof Error || definition === null || definition.revision !== 1) {
      return new ConflictError("review_procedure_changed")
    }

    const policy = CompanyProcedureDecisionValue.parse(JSON.parse(definition.decisionPolicyJson))

    if (policy instanceof Error) {
      return new UnprocessableError("invalid_approval_policy", undefined, { cause: policy })
    }

    const applicant = await new OpenCompanyEmployeeDirectory(this.c).findById(
      session.actor.employeeId,
    )

    if (applicant instanceof Error || applicant?.employment?.status !== "ACTIVE") {
      return new ForbiddenError("applicant_unavailable")
    }

    const payload = {
      sheet_id: sheet.id,
      sheet_revision: next.revision,
      phase,
      evaluation_policy: sheet.evaluationPolicy,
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

    const writer = new OpenSystemWorkflow(this.c).withGuards({
      startGuards: [...guards, repo.guard(sheet.id, sheet.revision), ...resolved.guards],
    })

    const started = await new OpenProcedureStart(this.c, {
      writer: {
        start: async (packet) => {
          try {
            const statements = writer.prepareStartStatements(packet)

            const approval = {
              number: 1,
              proposal_id: packet.proposal.id,
              case_id: packet.workflowCase.id,
              phase,
            }

            const saved = next.withApproval(approval)

            if (saved instanceof ApplicationError) {
              return saved
            }

            const records = repo.statements(
              session.actor.accountId,
              saved,
              sheet.revision,
              command,
              {
                kind: "submission",
                seriesId: packet.proposal.seriesId,
              },
            )

            if (records instanceof ApplicationError) {
              return records
            }

            const results = await this.c.env.DB.batch<{ number: number }>([
              ...statements,
              ...records,
              toD1Statement(
                this.c.env.DB,
                sql`SELECT number FROM system_proposal_numbers WHERE series_id = ${packet.proposal.seriesId}`,
              ),
            ])

            return results.at(-1)?.results[0]?.number ?? new Error("proposal missing")
          } catch (cause) {
            return cause instanceof Error ? cause : new Error("review_submission_failed", { cause })
          }
        },
        decide: writer.decide.bind(writer),
        cancel: writer.cancel.bind(writer),
        reassign: writer.reassign.bind(writer),
      },
    }).execute({
      seriesId: this.c.var.uuid(),
      version: 1,
      procedureKey: definition.key,
      procedureRevision: definition.revision,
      body: payload,
      createdByAccountId: session.actor.accountId,
      supersedesProposalId: null,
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
      const replay = await this.revealed(session, sheet.id, command)

      if (replay !== null) {
        return replay
      }

      return new ConflictError("review_submission_conflict", undefined, { cause: started })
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
      assessments?: ReviewAssessment[]
    },
    command: ReviewCommand,
    guards: ReadonlyArray<D1PreparedStatement>,
  ) {
    const approval = sheet.approval,
      repo = new ReviewSheetRepository(this.c)

    if (approval === null || !["goals_pending", "evaluation_pending"].includes(sheet.status)) {
      return new ConflictError("sheet_not_pending")
    }

    if (approval.phase === "evaluation" && input.action === "approve") {
      const refused = sheet.validateAssessments(input.assessments ?? [])

      if (refused) {
        return refused
      }
    }

    if (input.action !== "approve" && input.assessments !== undefined) {
      return new UnprocessableError("assessments_not_expected")
    }

    if (approval.phase === "goals" && input.assessments !== undefined) {
      return new UnprocessableError("assessments_not_expected")
    }

    const proposal = await new OpenSystemProposals(this.c)
      .withVisibility({ visibleCompletionOperationKeys: [...REVIEW_COMPLETION_KEYS] })
      .findByNumber(approval.number)

    if (
      proposal instanceof Error ||
      proposal === null ||
      proposal.proposalId !== approval.proposal_id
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
        ? new ConflictError("decision_not_authorized", undefined, { cause: prepared })
        : new ForbiddenError("decision_not_authorized", undefined, { cause: prepared })
    }

    if (prepared.action !== input.action) {
      return new UnprocessableError("decision_action_does_not_match_workflow")
    }

    const now = session.now().toISOString()
    // Systemが算出した案件の状態を、同じbatch内の評価snapshotへ反映する。
    const next = sheet.decide("pending", now)

    if (next instanceof ApplicationError) {
      return next
    }

    const summary =
      approval.phase === "evaluation" && input.action === "approve"
        ? sheet.summarizeAssessments(input.assessments ?? [])
        : null

    if (summary instanceof ApplicationError) {
      return summary
    }

    const effects = repo.statements(
      session.actor.accountId,
      next,
      sheet.revision,
      {
        ...command,
        detail: {
          ...input,
          represented_account_id: prepared.representedAccountId,
          delegation_id: prepared.delegationId,
          ...(summary === null ? {} : { evaluation_summary: summary }),
        },
      },
      { kind: "decision", caseId: approval.case_id, phase: approval.phase },
    )

    if (effects instanceof ApplicationError) {
      return effects
    }

    const writer = new OpenSystemWorkflow(this.c).withGuards({
      decisionGuards: [...guards, repo.guard(sheet.id, sheet.revision), ...prepared.guards],
      decisionEffects: effects,
    })

    const result = await new DecideWorkflowTask(this.c).execute({
      writer,
      action: input.action,
      command: {
        ...prepared,
        comment: command.reason,
        decidedAt: session.now(),
      },
    })

    if (result instanceof Error) {
      const replay = await this.revealed(session, sheet.id, command)

      if (replay !== null) {
        return replay
      }

      return new ConflictError("review_decision_conflict", undefined, { cause: result })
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
    command: ReviewCommand,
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

    const writer = new OpenSystemWorkflow(this.c).withGuards({
      cancelGuards: [...guards, repo.guard(sheet.id, sheet.revision)],
      cancelEffects: effects,
    })

    const result = await new OpenCancelSystemProcedure(this.c, { writer }).execute({
      number: sheet.approval.number,
      createdByAccountId: session.actor.accountId,
      cancelledAt: session.now(),
    })

    if (result !== true) {
      const replay = await this.revealed(session, sheet.id, command)

      if (replay !== null) {
        return replay
      }

      return new ConflictError("review_cancellation_conflict")
    }

    return {
      id: next.id,
      cycle_id: next.cycleId,
      owner_account_id: next.ownerAccountId,
      employee_id: next.employeeId,
      revision: next.revision,
      status: next.status,
      goals: next.goals,
      evaluation_policy: next.evaluationPolicy,
      self_assessments: next.selfAssessments,
      approval: next.approval,
      created_at: next.createdAt,
      updated_at: next.updatedAt,
    }
  }

  /** 同じ冪等キーで保存済みの結果を、今もシートを読めることを確かめてから返す。保存済みでなければ null。 */
  private async revealed(session: ReviewSession, sheetId: string, command: ReviewCommand) {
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
