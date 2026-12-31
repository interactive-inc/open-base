type Actor = Readonly<{ accountId: string; principalId: string; kind: "human" | "agent" }>
type State = "offered" | "active" | "review_pending" | "completed" | "cancelled"
type Action =
  | { kind: "accept" | "submit" | "cancel" | "request_handover" }
  | { kind: "approve" | "return"; matchesResult: boolean; bySubmitter: boolean }
  | { kind: "accept_handover" | "decline_handover"; handoverId: string }
type Props = Readonly<{
  revision: number
  commandId: string
  action: "create" | Action["kind"]
  state: State
  createdAt: string
  recordedAt: string
  dueAt: string | null
  previousRevisionId: string | null
  createdBy: Actor
  assignee: Actor
  accountable: Actor
  actor: Actor
  result: Readonly<{ id: string; submittedBy: Actor; submittedAt: string }> | null
  handover: Readonly<{ id: string; to: Actor; requestedBy: Actor; requestedAt: string }> | null
  recovery: boolean
}>

/** 入力の形と本人確認を済ませた作業依頼の版。権限や追加認証は呼び出し側で確かめる。 */
export class WorkItemLifecycleValue {
  private readonly item: Props

  constructor(props: Props) {
    this.item = props
    Object.freeze(this)
  }

  /** 同じ参加者を指すにはアカウント、主体、種類のすべてが一致する必要がある。 */
  static sameActor(left: Actor, right: Actor): boolean {
    return (
      left.accountId === right.accountId &&
      left.principalId === right.principalId &&
      left.kind === right.kind
    )
  }

  /** 自己承認の照合では種類を問わず、アカウントか主体の片方の一致でも拒む。 */
  static overlap(left: Actor, right: Actor): boolean {
    return left.accountId === right.accountId || left.principalId === right.principalId
  }

  /** 履歴の1版を読み直す。前の版が必要な照合は変更を受け付ける時に行う。 */
  isConsistent(): boolean {
    const v = this.item
    const start = Date.parse(v.createdAt)
    const recorded = Date.parse(v.recordedAt)

    if (
      start < 0 ||
      recorded < start ||
      (v.dueAt !== null && Date.parse(v.dueAt) < start) ||
      (v.revision === 1) !== (v.action === "create") ||
      (v.state === "offered" && v.result !== null) ||
      ((v.state === "review_pending" || v.state === "completed") && v.result === null) ||
      (v.state === "completed" && v.action !== "approve") ||
      (v.state === "cancelled" && v.action !== "cancel") ||
      ((v.state === "completed" || v.state === "cancelled") && v.handover !== null) ||
      (v.recovery && v.action !== "request_handover")
    ) {
      return false
    }

    if (
      v.result !== null &&
      (!WorkItemLifecycleValue.sameActor(v.result.submittedBy, v.assignee) ||
        Date.parse(v.result.submittedAt) < start ||
        Date.parse(v.result.submittedAt) > recorded)
    ) {
      return false
    }

    if (
      v.handover !== null &&
      (WorkItemLifecycleValue.sameActor(v.handover.to, v.accountable) ||
        Date.parse(v.handover.requestedAt) < start ||
        Date.parse(v.handover.requestedAt) > recorded)
    ) {
      return false
    }

    switch (v.action) {
      case "create":
        return (
          v.state === "offered" &&
          v.result === null &&
          v.handover === null &&
          v.createdAt === v.recordedAt &&
          WorkItemLifecycleValue.sameActor(v.actor, v.createdBy) &&
          WorkItemLifecycleValue.sameActor(v.actor, v.accountable) &&
          v.previousRevisionId !== v.commandId
        )
      case "accept":
        return (
          v.state === "active" &&
          v.result === null &&
          v.handover === null &&
          WorkItemLifecycleValue.sameActor(v.actor, v.assignee)
        )
      case "submit":
        return (
          v.state === "review_pending" &&
          v.result?.id === v.commandId &&
          v.result.submittedAt === v.recordedAt &&
          v.handover === null &&
          WorkItemLifecycleValue.sameActor(v.actor, v.assignee)
        )
      case "return":
        return (
          v.state === "active" &&
          v.result !== null &&
          v.handover === null &&
          WorkItemLifecycleValue.sameActor(v.actor, v.accountable)
        )
      case "request_handover":
        return (
          v.handover?.id === v.commandId &&
          v.handover.requestedAt === v.recordedAt &&
          WorkItemLifecycleValue.sameActor(v.actor, v.handover.requestedBy) &&
          (v.recovery || WorkItemLifecycleValue.sameActor(v.actor, v.accountable))
        )
      case "accept_handover":
        return v.handover === null && WorkItemLifecycleValue.sameActor(v.actor, v.accountable)
      case "decline_handover":
        return (
          v.handover === null &&
          v.actor.kind === "human" &&
          !WorkItemLifecycleValue.sameActor(v.actor, v.accountable)
        )
      case "cancel":
        return WorkItemLifecycleValue.sameActor(v.actor, v.accountable)
      case "approve":
        return (
          v.state !== "completed" ||
          (WorkItemLifecycleValue.sameActor(v.actor, v.accountable) &&
            v.result !== null &&
            !WorkItemLifecycleValue.overlap(v.actor, v.result.submittedBy))
        )
    }
  }

  canAdvanceAt(now: Date): boolean {
    return (
      this.item.revision < Number.MAX_SAFE_INTEGER &&
      now.getTime() >= Date.parse(this.item.recordedAt) &&
      this.item.state !== "completed" &&
      this.item.state !== "cancelled"
    )
  }

  /** 引継ぎ待ちの作業を進めない。復旧の許可があれば引継ぎ先を選び直せる。 */
  blocksDuringHandover(kind: Action["kind"], recovery: boolean): boolean {
    return (
      this.item.handover !== null &&
      kind !== "accept_handover" &&
      kind !== "decline_handover" &&
      kind !== "cancel" &&
      !(kind === "request_handover" && recovery)
    )
  }

  /** 確認した成果が一致する場合も、同じ主体か同じアカウントの承認は認めない。 */
  submittedBy(actor: Actor): boolean {
    return (
      this.item.result !== null &&
      WorkItemLifecycleValue.overlap(actor, this.item.result.submittedBy)
    )
  }

  /** 申し出の許可を確かめた後、受取人を照合し、責任者の不在や引継ぎのやり直しを記録する。 */
  handoverTo(
    toAccountId: string,
    recipient: Actor,
    requestedBy: Actor,
  ): "invalid" | "regular" | "recovery" {
    if (
      recipient.kind !== "human" ||
      recipient.accountId !== toAccountId ||
      WorkItemLifecycleValue.sameActor(recipient, this.item.accountable)
    ) {
      return "invalid"
    }

    return this.item.handover !== null ||
      !WorkItemLifecycleValue.sameActor(requestedBy, this.item.accountable)
      ? "recovery"
      : "regular"
  }

  /** 版と時刻を確かめた後に使う。提出者の照合には、呼び出し元とこの版の両方の情報を使う。 */
  next(action: Action, actor: Actor, recovery: boolean): State | "forbidden" | "conflict" {
    if (
      this.item.state === "completed" ||
      this.item.state === "cancelled" ||
      this.blocksDuringHandover(action.kind, recovery)
    ) {
      return "conflict"
    }

    switch (action.kind) {
      case "accept":
      case "submit":
        if (!WorkItemLifecycleValue.sameActor(actor, this.item.assignee)) {
          return "forbidden"
        }

        if (action.kind === "accept") {
          return this.item.state === "offered" ? "active" : "conflict"
        }

        return this.item.state === "active" ? "review_pending" : "conflict"
      case "approve":
      case "return":
        if (!WorkItemLifecycleValue.sameActor(actor, this.item.accountable)) {
          return "forbidden"
        }

        if (
          this.item.state !== "review_pending" ||
          this.item.result === null ||
          !action.matchesResult
        ) {
          return "conflict"
        }

        if (
          action.kind === "approve" &&
          (action.bySubmitter !== false ||
            WorkItemLifecycleValue.overlap(actor, this.item.result.submittedBy))
        ) {
          return "forbidden"
        }

        return action.kind === "approve" ? "completed" : "active"
      case "request_handover":
        return WorkItemLifecycleValue.sameActor(actor, this.item.accountable) || recovery
          ? this.item.state
          : "forbidden"
      case "accept_handover":
      case "decline_handover":
        if (this.item.handover === null || this.item.handover.id !== action.handoverId) {
          return "conflict"
        }

        return WorkItemLifecycleValue.sameActor(actor, this.item.handover.to)
          ? this.item.state
          : "forbidden"
      case "cancel":
        return WorkItemLifecycleValue.sameActor(actor, this.item.accountable)
          ? "cancelled"
          : "forbidden"
    }
  }
}
