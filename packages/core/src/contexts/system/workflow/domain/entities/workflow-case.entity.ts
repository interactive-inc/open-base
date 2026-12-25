import { DecisionTaskEntity } from "@open-base/core/system/workflow/domain/entities/decision-task.entity"
import { ExecutionGrantEntity } from "@open-base/core/system/workflow/domain/entities/execution-grant.entity"
import type { HumanAttestationEntity } from "@open-base/core/system/workflow/domain/entities/human-attestation.entity"
import type { ProposalEntity } from "@open-base/core/system/workflow/domain/entities/proposal.entity"
import { InvalidSystemWorkflowError } from "@open-base/core/system/workflow/domain/errors"
import type { ResolvedDecisionTask } from "@open-base/core/system/workflow/domain/values/resolved-decision-task.value"
import type { SystemCaseIdValue } from "@open-base/core/system/workflow/domain/values/system-case-id.value"
import { z } from "zod"

const referenceNameSchema = z
  .string()
  .max(100)
  .regex(/^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/)

const subjectSchema = z.object({
  context: referenceNameSchema,
  kind: referenceNameSchema,
  id: z.string().min(1).max(512),
  version: z.string().min(1).max(255),
})

type Status = "pending" | "approved" | "rejected" | "returned" | "cancelled" | "executed"

type Change =
  | Readonly<{ kind: "proposed" }>
  | Readonly<{ kind: "task_opened" | "task_closed"; task: DecisionTaskEntity }>
  | Readonly<{
      kind: "attested"
      task: DecisionTaskEntity
      attestation: HumanAttestationEntity
    }>
  | Readonly<{ kind: "execution_granted" | "execution_used"; grant: ExecutionGrantEntity }>
  | Readonly<{ kind: "status_changed"; status: Status; at: Date }>

type Props = Readonly<{
  id: SystemCaseIdValue["value"]
  proposal: ProposalEntity
  /** 案件が扱う対象。業務の側の記録と、その版を指す。 */
  subject: Readonly<z.output<typeof subjectSchema>>
  status: Status
  updatedAt: Date
  /** 開いた順の判断段階。 */
  tasks: ReadonlyArray<DecisionTaskEntity>
  grants: ReadonlyArray<ExecutionGrantEntity>
  /**
   * 読んだ時の状態と、段階、判断、許可、使った許可を合わせた件数。どれも足すだけで消さないので、
   * 両方が同じなら案件は読んだ時のままになる。まだ保存していない案件は null にする。
   */
  stored: Readonly<{ status: Status; entries: number }> | null
  /** 読んだ後に起きた変化。起きた順に保存する。 */
  changes: ReadonlyArray<Change>
}>

/**
 * 提案の一つの版と、その判断段階、判断、実行の許可をまとめた案件。段階を閉じる条件、次の段階を開く条件、状態の
 * 移り方はここだけで決める。操作のたびに新しい案件を返し、起きた変化を `changes` に積む。
 */
export class WorkflowCaseEntity {
  readonly id: Props["id"]
  readonly proposal: Props["proposal"]
  readonly subject: Props["subject"]
  readonly status: Props["status"]
  readonly updatedAt: Props["updatedAt"]
  readonly tasks: Props["tasks"]
  readonly grants: Props["grants"]
  readonly stored: Props["stored"]
  readonly changes: Props["changes"]

  constructor(props: Props) {
    this.id = props.id
    this.proposal = props.proposal
    this.subject = props.subject
    this.status = props.status
    this.updatedAt = props.updatedAt
    this.tasks = props.tasks
    this.grants = props.grants
    this.stored = props.stored
    this.changes = props.changes
    Object.freeze(this)
  }

  /** 提案の版を出し、最初の段階を開く。`subject` を省くと、提案そのものを対象にする。 */
  static propose(
    props: Readonly<{
      id: Props["id"]
      proposal: ProposalEntity
      subject?: Props["subject"]
      firstTask: ResolvedDecisionTask
    }>,
  ): WorkflowCaseEntity | InvalidSystemWorkflowError {
    const subject = subjectSchema.safeParse(
      props.subject ?? {
        context: "system",
        kind: "proposal",
        id: props.proposal.seriesId,
        version: String(props.proposal.version),
      },
    )

    if (!subject.success) {
      return new InvalidSystemWorkflowError("invalid_shape", subject.error)
    }

    if (props.firstTask.openedAt < props.proposal.createdAt) {
      return new InvalidSystemWorkflowError("invalid_chronology")
    }

    return new WorkflowCaseEntity({
      id: props.id,
      proposal: props.proposal,
      subject: subject.data,
      status: "pending",
      updatedAt: props.proposal.createdAt,
      tasks: [],
      grants: [],
      stored: null,
      changes: [{ kind: "proposed" }],
    }).open(props.firstTask, 1)
  }

  /** 判断を待っている段階。無ければ null。 */
  get pendingTask(): DecisionTaskEntity | null {
    return this.status === "pending"
      ? (this.tasks.find((task) => task.outcome === null) ?? null)
      : null
  }

  /** この段階より前の段階で判断した人と、その人に判断を委ねた人。 */
  deciderAccountIdsBefore(taskKey: string): ReadonlyArray<string> {
    const accountIds: string[] = []

    for (const task of this.tasks) {
      if (task.key === taskKey) {
        return accountIds
      }

      accountIds.push(...task.deciderAccountIds)
    }

    return accountIds
  }

  /**
   * 見て決めた段階に判断を一つ足す。段階が承認で閉じたら `nextTask` を開き、無ければ案件を承認にする。却下と
   * 差し戻しで閉じたら、案件も同じ状態にする。`nextTask` が失敗か、候補が多すぎるなどで開けないなら、段階が承認で
   * 閉じるときだけ断る。
   */
  decide(
    props: Readonly<{
      taskKey: string
      round: number
      attestation: HumanAttestationEntity
      nextTask: ResolvedDecisionTask | Error | null
    }>,
  ): WorkflowCaseEntity | InvalidSystemWorkflowError {
    const task = this.pendingTask

    if (task === null || task.key !== props.taskKey || task.round !== props.round) {
      return new InvalidSystemWorkflowError("invalid_transition")
    }

    const attested = task.attest(props.attestation)

    if (attested instanceof Error) {
      return attested
    }

    const decided = this.replace(attested, {
      kind: "attested",
      task: attested,
      attestation: props.attestation,
    })

    if (attested.outcome === null) {
      return decided
    }

    const closed = decided.with({}, { kind: "task_closed", task: attested })

    if (attested.outcome !== "approved" || props.nextTask === null) {
      return closed.withStatus(attested.outcome, props.attestation.decidedAt)
    }

    const opened = props.nextTask instanceof Error ? props.nextTask : closed.open(props.nextTask, 1)

    return opened instanceof Error
      ? new InvalidSystemWorkflowError("next_task_unresolved", opened)
      : opened
  }

  /** 判断を待つ案件を取り下げる。集まった判断は残す。 */
  cancel(at: Date): WorkflowCaseEntity | InvalidSystemWorkflowError {
    if (this.status !== "pending") {
      return new InvalidSystemWorkflowError("invalid_transition")
    }

    const task = this.pendingTask?.cancel(at)

    return (
      task === undefined ? this : this.replace(task, { kind: "task_closed", task })
    ).withStatus("cancelled", at)
  }

  /** 次の版へ引き継ぐ。出した本人だけが引き継げ、判断を待っていれば取り下げる。承認した案件は引き継げない。 */
  supersede(
    props: Readonly<{ createdByAccountId: string; at: Date }>,
  ): WorkflowCaseEntity | InvalidSystemWorkflowError {
    if (
      this.proposal.createdByAccountId !== props.createdByAccountId ||
      this.status === "approved" ||
      this.status === "executed"
    ) {
      return new InvalidSystemWorkflowError("invalid_transition")
    }

    return this.status === "pending" ? this.cancel(props.at) : this
  }

  /** まだ誰も判断していない段階を閉じ、必要な人数と規則を変えずに、別の候補で開き直す。 */
  reassign(
    props: Readonly<Pick<ResolvedDecisionTask, "candidates" | "excludedAccountIds"> & { at: Date }>,
  ): WorkflowCaseEntity | InvalidSystemWorkflowError {
    const task = this.pendingTask

    if (task === null || task.attestations.length > 0) {
      return new InvalidSystemWorkflowError("invalid_transition")
    }

    const closed = task.cancel(props.at)

    return this.replace(closed, { kind: "task_closed", task: closed }).open(
      {
        key: task.key,
        requiredApprovals: task.requiredApprovals,
        requiredParticipants: task.requiredParticipants,
        negativeDecisionRule: task.negativeDecisionRule,
        delegationPolicy: task.delegationPolicy,
        returnPolicy: task.returnPolicy,
        openedAt: props.at,
        dueAt: null,
        candidates: props.candidates,
        excludedAccountIds: props.excludedAccountIds,
      },
      task.round + 1,
    )
  }

  /** 承認した案件に、実行の許可を出す。同じ操作の許可は一つだけにする。 */
  grantExecution(grant: ExecutionGrantEntity): WorkflowCaseEntity | InvalidSystemWorkflowError {
    return this.status === "approved" &&
      !this.grants.some((previous) => previous.operationKey === grant.operationKey)
      ? this.with({ grants: [...this.grants, grant] }, { kind: "execution_granted", grant })
      : new InvalidSystemWorkflowError("invalid_transition")
  }

  /** 任された本人が許可を使う。全ての許可を使い終えたら、案件を実行済みにする。 */
  useExecution(
    props: Readonly<{ operationKey: string; accountId: string; at: Date }>,
  ): WorkflowCaseEntity | InvalidSystemWorkflowError {
    const grant = this.grants.find(
      (candidate) =>
        candidate.operationKey === props.operationKey &&
        candidate.grantedToAccountId === props.accountId,
    )

    if (grant === undefined || this.status !== "approved") {
      return new InvalidSystemWorkflowError("invalid_transition")
    }

    const used = grant.use(props.at)

    if (used instanceof Error) {
      return used
    }

    const grants = this.grants.map((previous) => (previous === grant ? used : previous))
    const next = this.with({ grants }, { kind: "execution_used", grant: used })

    return grants.every((each) => each.usedAt !== null)
      ? next.withStatus("executed", props.at)
      : next
  }

  private open(
    resolved: ResolvedDecisionTask,
    round: number,
  ): WorkflowCaseEntity | InvalidSystemWorkflowError {
    const task = DecisionTaskEntity.open({
      task: resolved,
      round,
      createdByAccountId: this.proposal.createdByAccountId,
    })

    return task instanceof Error
      ? task
      : this.with({ tasks: [...this.tasks, task] }, { kind: "task_opened", task })
  }

  /** 開いている段階を、判断を足したか閉じた段階に替える。 */
  private replace(task: DecisionTaskEntity, change: Change): WorkflowCaseEntity {
    return this.with(
      { tasks: this.tasks.map((previous) => (previous.outcome === null ? task : previous)) },
      change,
    )
  }

  private withStatus(status: Status, at: Date): WorkflowCaseEntity {
    return this.with({ status, updatedAt: at }, { kind: "status_changed", status, at })
  }

  private with(patch: Partial<Props>, change: Change): WorkflowCaseEntity {
    return new WorkflowCaseEntity({ ...this, ...patch, changes: [...this.changes, change] })
  }
}
