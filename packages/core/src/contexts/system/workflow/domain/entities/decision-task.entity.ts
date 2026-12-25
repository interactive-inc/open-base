import type { HumanAttestationEntity } from "@open-base/core/system/workflow/domain/entities/human-attestation.entity"
import { InvalidSystemWorkflowError } from "@open-base/core/system/workflow/domain/errors"
import type { ResolvedDecisionTask } from "@open-base/core/system/workflow/domain/values/resolved-decision-task.value"
import { z } from "zod"

const countSchema = z.number().int().min(1).max(100)

const shapeSchema = z.object({
  key: z.string().min(1).max(100),
  round: z.number().int().positive(),
  requiredApprovals: countSchema,
  requiredParticipants: countSchema,
  candidates: z.array(z.unknown()).min(1).max(100),
  exclusions: z.array(z.unknown()).max(100),
  openedAt: z.date(),
  dueAt: z.date().nullable(),
})

type Outcome = "approved" | "rejected" | "returned" | "cancelled"

type Props = Readonly<{
  key: string
  round: number
  requiredApprovals: number
  requiredParticipants: number
  negativeDecisionRule: "any-reject" | "approval-impossible"
  delegationPolicy: "allowed" | "forbidden"
  returnPolicy: "allowed" | "forbidden"
  openedAt: Date
  dueAt: Date | null
  candidates: ReadonlyArray<
    Omit<ResolvedDecisionTask["candidates"][number], "accountId" | "eligibilityDigest"> &
      Readonly<{ accountId: string; eligibilityDigest: string | null }>
  >
  exclusions: ReadonlyArray<
    Readonly<{ accountId: string; reason: "creator" | "subject" | "policy" }>
  >
  attestations: ReadonlyArray<HumanAttestationEntity>
  /** 開いている間は null。 */
  outcome: Outcome | null
  closedAt: Date | null
}>

/** 案件の一つの判断段階。候補、外す人、必要な人数を開いた時に固定し、集まった判断だけで結果を決める。 */
export class DecisionTaskEntity {
  readonly key: Props["key"]
  readonly round: Props["round"]
  readonly requiredApprovals: Props["requiredApprovals"]
  readonly requiredParticipants: Props["requiredParticipants"]
  readonly negativeDecisionRule: Props["negativeDecisionRule"]
  readonly delegationPolicy: Props["delegationPolicy"]
  readonly returnPolicy: Props["returnPolicy"]
  readonly openedAt: Props["openedAt"]
  readonly dueAt: Props["dueAt"]
  readonly candidates: Props["candidates"]
  readonly exclusions: Props["exclusions"]
  readonly attestations: Props["attestations"]
  readonly outcome: Props["outcome"]
  readonly closedAt: Props["closedAt"]

  constructor(props: Props) {
    this.key = props.key
    this.round = props.round
    this.requiredApprovals = props.requiredApprovals
    this.requiredParticipants = props.requiredParticipants
    this.negativeDecisionRule = props.negativeDecisionRule
    this.delegationPolicy = props.delegationPolicy
    this.returnPolicy = props.returnPolicy
    this.openedAt = props.openedAt
    this.dueAt = props.dueAt
    this.candidates = props.candidates
    this.exclusions = props.exclusions
    this.attestations = props.attestations
    this.outcome = props.outcome
    this.closedAt = props.closedAt
    Object.freeze(this)
  }

  /** 解決済みの候補を確かめて段階を開く。案件を出した人は、必ず判断から外す。 */
  static open(
    props: Readonly<{ task: ResolvedDecisionTask; round: number; createdByAccountId: string }>,
  ): DecisionTaskEntity | InvalidSystemWorkflowError {
    const task = new DecisionTaskEntity({
      key: props.task.key,
      round: props.round,
      requiredApprovals: props.task.requiredApprovals,
      requiredParticipants: props.task.requiredParticipants ?? props.task.requiredApprovals,
      negativeDecisionRule: props.task.negativeDecisionRule ?? "any-reject",
      delegationPolicy: props.task.delegationPolicy ?? "allowed",
      returnPolicy: props.task.returnPolicy ?? "allowed",
      openedAt: props.task.openedAt,
      dueAt: props.task.dueAt,
      candidates: props.task.candidates,
      exclusions: [
        { accountId: props.createdByAccountId, reason: "creator" as const },
        ...[...new Set<string>(props.task.excludedAccountIds)]
          .filter((accountId) => accountId !== props.createdByAccountId)
          .map((accountId) => ({ accountId, reason: "policy" as const })),
      ],
      attestations: [],
      outcome: null,
      closedAt: null,
    })

    return task.refusalToOpen() ?? task
  }

  /** この段階で判断した人。代理の判断は、委ねた人も判断したことになる。 */
  get deciderAccountIds(): ReadonlyArray<string> {
    return this.attestations.flatMap((attestation) => [
      attestation.actorAccountId,
      attestation.representedAccountId,
    ])
  }

  /**
   * 判断を一つ足し、結果が決まれば段階を閉じる。段階が許さない委任と差し戻し、同じ人の二度目の判断、
   * 今は判断できない候補と外した人の判断は断る。
   */
  attest(attestation: HumanAttestationEntity): DecisionTaskEntity | InvalidSystemWorkflowError {
    if (
      (this.delegationPolicy === "forbidden" && attestation.delegationId !== null) ||
      (this.returnPolicy === "forbidden" && attestation.action === "return")
    ) {
      return new InvalidSystemWorkflowError("attestation_mismatch")
    }

    if (
      this.attestations.some(
        (previous) =>
          previous.actorAccountId === attestation.actorAccountId ||
          previous.representedAccountId === attestation.representedAccountId,
      )
    ) {
      return new InvalidSystemWorkflowError("duplicate_attestation")
    }

    if (!this.isDecidable(attestation)) {
      return new InvalidSystemWorkflowError("ineligible_decider")
    }

    const attestations = [...this.attestations, attestation]
    const outcome = this.outcomeOf(attestations)

    return new DecisionTaskEntity({
      ...this,
      attestations,
      outcome,
      closedAt: outcome === null ? null : attestation.decidedAt,
    })
  }

  /** 判断を待たずに閉じる。集まった判断は残す。 */
  cancel(at: Date): DecisionTaskEntity {
    return new DecisionTaskEntity({ ...this, outcome: "cancelled", closedAt: at })
  }

  /** その時刻に判断できる候補。期限を過ぎてから代わりに判断する候補は、期限までは入れない。 */
  candidateAccountIdsAt(at: Date): ReadonlyArray<string> {
    return this.candidates
      .filter((candidate) => candidate.eligibleFrom === null || candidate.eligibleFrom <= at)
      .map((candidate) => candidate.accountId)
  }

  private isDecidable(attestation: HumanAttestationEntity): boolean {
    return (
      this.candidateAccountIdsAt(attestation.decidedAt).includes(
        attestation.representedAccountId,
      ) &&
      !this.exclusions.some(
        (exclusion) =>
          exclusion.accountId === attestation.actorAccountId ||
          exclusion.accountId === attestation.representedAccountId,
      )
    )
  }

  /** 差し戻し、却下、承認の順に決まる。どれにも足りなければ null を返し、段階を開いたままにする。 */
  private outcomeOf(attestations: Props["attestations"]): Exclude<Outcome, "cancelled"> | null {
    if (attestations.some((attestation) => attestation.action === "return")) {
      return "returned"
    }

    const approvals = attestations.filter((attestation) => attestation.action === "approve").length
    const rejections = attestations.length - approvals

    if (
      rejections > 0 &&
      (this.negativeDecisionRule === "any-reject" ||
        rejections > this.candidates.length - this.requiredApprovals)
    ) {
      return "rejected"
    }

    return approvals >= this.requiredApprovals && attestations.length >= this.requiredParticipants
      ? "approved"
      : null
  }

  private refusalToOpen(): InvalidSystemWorkflowError | null {
    const candidateIds = new Set(this.candidates.map((candidate) => candidate.accountId))
    const parsed = shapeSchema.safeParse(this)

    if (
      !parsed.success ||
      this.requiredApprovals > candidateIds.size ||
      this.requiredParticipants > candidateIds.size
    ) {
      return new InvalidSystemWorkflowError("invalid_shape", parsed.error)
    }

    if (candidateIds.size !== this.candidates.length) {
      return new InvalidSystemWorkflowError("duplicate_candidate")
    }

    if (this.exclusions.some((exclusion) => candidateIds.has(exclusion.accountId))) {
      return new InvalidSystemWorkflowError("candidate_excluded")
    }

    // 期限を過ぎてから代わりに判断する候補だけが、判断できるようになる時刻を持つ。
    const isChronological = this.candidates.every((candidate) =>
      candidate.source === "primary"
        ? candidate.eligibleFrom === null
        : candidate.eligibleFrom !== null && candidate.eligibleFrom >= candidate.resolvedAt,
    )

    return isChronological && (this.dueAt === null || this.dueAt >= this.openedAt)
      ? null
      : new InvalidSystemWorkflowError("invalid_chronology")
  }
}
