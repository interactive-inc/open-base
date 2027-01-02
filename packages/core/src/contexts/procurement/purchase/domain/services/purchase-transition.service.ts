import type { PurchaseChangeValue } from "@open-base/core/procurement/purchase/domain/values/purchase-change.value"

type Field = keyof PurchaseChangeValue
type Status = PurchaseChangeValue["status"]
type Notice = NonNullable<PurchaseChangeValue["notice"]>

export class PurchaseTransitionService {
  /** 版の記録の項目。内容の比較から外す。 */
  private static readonly RECORD_FIELDS = new Set<string>([
    "expected_revision",
    "change",
    "reason",
    "status",
  ])
  /** 承認に回す依頼の内容。発注した後は変えない。 */
  private static readonly REQUEST_TERMS: readonly Field[] = [
    "name",
    "purpose",
    "counterparty_revision",
    "counterparty_name",
    "recipient_person_id",
    "contract",
    "kind",
    "currency",
    "lines",
    "total_minor",
  ]
  private static readonly IN_PROGRESS: readonly Status[] = [
    "ordered",
    "received",
    "redo",
    "accepted",
  ]

  private static readonly same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b)

  /** 版の記録の項目と、変えてよい項目を除いて、内容が同じかを比べる。 */
  sameTerms(a: PurchaseChangeValue, b: PurchaseChangeValue, allowed: readonly Field[] = []) {
    const omitted = new Set<string>([...PurchaseTransitionService.RECORD_FIELDS, ...allowed])

    const terms = (value: PurchaseChangeValue) =>
      JSON.stringify(Object.entries(value).filter((entry) => !omitted.has(entry[0])))

    return terms(a) === terms(b)
  }

  /** 前の一覧を変えずに一件だけ足したか。 */
  private static appendsOne<T>(previous: readonly T[], next: readonly T[]) {
    return (
      next.length === previous.length + 1 &&
      PurchaseTransitionService.same(next.slice(0, previous.length), previous)
    )
  }

  /** 受領のときに変えてよいのは、支払期日を早めるか、未定だった支払期日を決めることだけ。 */
  private static advancesPaymentDue(previous: Notice | null, next: Notice | null) {
    if (!previous || !next) {
      return previous === next
    }

    const rest = (notice: Notice) => ({
      ...notice,
      payment_due_on: null,
      pending: notice.pending.filter((entry) => entry.item !== "payment_due_on"),
    })

    if (!PurchaseTransitionService.same(rest(previous), rest(next))) {
      return false
    }

    const pendingAfter = next.pending.some((entry) => entry.item === "payment_due_on")

    if (previous.payment_due_on === null) {
      return !pendingAfter || PurchaseTransitionService.same(previous, next)
    }

    return next.payment_due_on !== null && next.payment_due_on <= previous.payment_due_on
  }

  /** 訂正では記録の件数と、検査の結果と、協議の応答の有無を変えない。 */
  private static keepsShape(previous: PurchaseChangeValue, next: PurchaseChangeValue) {
    return (
      previous.receipts.length === next.receipts.length &&
      PurchaseTransitionService.same(
        previous.inspections.map((item) => item.result),
        next.inspections.map((item) => item.result),
      ) &&
      previous.nonconformities.length === next.nonconformities.length &&
      PurchaseTransitionService.same(
        previous.negotiations.map((item) => item.responded_on === null),
        next.negotiations.map((item) => item.responded_on === null),
      ) &&
      (previous.payment === null) === (next.payment === null) &&
      (previous.payment?.parts?.length ?? 0) === (next.payment?.parts?.length ?? 0) &&
      (!previous.payment?.parts ||
        (previous.payment.amount_minor === previous.total_minor) ===
          (next.payment?.amount_minor === next.total_minor)) &&
      previous.notice?.ordered_on === next.notice?.ordered_on
    )
  }

  /** 明細の訂正で変えられるのは、費用を負担する案件と部門と、消費税の区分だけ。 */
  private static keepsStock(previous: PurchaseChangeValue, next: PurchaseChangeValue) {
    return (
      PurchaseTransitionService.same(previous.agreedLines, next.agreedLines) &&
      PurchaseTransitionService.same(
        previous.lines.map((item) => item.item_id ?? null),
        next.lines.map((item) => item.item_id ?? null),
      )
    )
  }

  private static respondsToLast(previous: PurchaseChangeValue, next: PurchaseChangeValue) {
    const open = previous.negotiations.at(-1)
    const answered = next.negotiations.at(-1)

    return (
      open !== undefined &&
      answered !== undefined &&
      open.responded_on === null &&
      answered.responded_on !== null &&
      previous.negotiations.length === next.negotiations.length &&
      PurchaseTransitionService.same(
        previous.negotiations.slice(0, -1),
        next.negotiations.slice(0, -1),
      ) &&
      open.requested_on === answered.requested_on &&
      open.request === answered.request
    )
  }

  /**
   * 直前の版から次の版へ移れるか。依頼は最初の版だけで、取り消した購買には版を足せない。
   * `approvedTotal` は発注の承認を受けた総額で、変更でこれを超えられない。
   */
  allowsTransition(
    previous: PurchaseChangeValue,
    next: PurchaseChangeValue,
    approvedTotal: number | null,
  ) {
    const active = PurchaseTransitionService.IN_PROGRESS.includes(previous.status)

    switch (next.change.type) {
      case "requested":
        return false
      case "revised":
        return (
          previous.status === "requested" &&
          this.sameTerms(previous, next, [...PurchaseTransitionService.REQUEST_TERMS, "scale"]) &&
          !this.sameTerms(previous, next)
        )
      case "ordered":
        return (
          previous.status === "requested" && this.sameTerms(previous, next, ["scale", "notice"])
        )
      case "amended":
        return (
          active &&
          previous.payment === null &&
          approvedTotal !== null &&
          next.total_minor <= approvedTotal &&
          (!previous.receipts.some((item) => item.quantities !== undefined) ||
            PurchaseTransitionService.same(previous.lines, next.lines)) &&
          next.notice !== null &&
          next.notice.ordered_on === previous.notice?.ordered_on &&
          next.change.agreed_on >= next.notice.ordered_on &&
          this.sameTerms(previous, next, ["name", "purpose", "lines", "total_minor", "notice"]) &&
          !this.sameTerms(previous, next)
        )
      case "received":
        return (
          (previous.status === "ordered" ||
            previous.status === "redo" ||
            (previous.status === "received" &&
              previous.receipts.length === previous.inspections.length)) &&
          PurchaseTransitionService.appendsOne(previous.receipts, next.receipts) &&
          PurchaseTransitionService.advancesPaymentDue(previous.notice, next.notice) &&
          this.sameTerms(previous, next, ["receipts", "notice"])
        )
      case "inspected":
        return (
          previous.status === "received" &&
          previous.receipts.length === previous.inspections.length + 1 &&
          PurchaseTransitionService.appendsOne(previous.inspections, next.inspections) &&
          this.sameTerms(previous, next, ["inspections"])
        )
      case "nonconformity_notified":
        return (
          previous.status === "accepted" &&
          PurchaseTransitionService.appendsOne(previous.nonconformities, next.nonconformities) &&
          next.nonconformities.every(
            (item) => item.notified_on >= (previous.inspections.at(-1)?.inspected_on ?? ""),
          ) &&
          this.sameTerms(previous, next, ["nonconformities"])
        )
      case "negotiation_requested":
        return (
          active &&
          PurchaseTransitionService.appendsOne(previous.negotiations, next.negotiations) &&
          next.negotiations.at(-1)?.responded_on === null &&
          this.sameTerms(previous, next, ["negotiations"])
        )
      case "negotiation_responded":
        return (
          active &&
          PurchaseTransitionService.respondsToLast(previous, next) &&
          this.sameTerms(previous, next, ["negotiations"])
        )
      case "paid":
        return (
          active &&
          next.payment !== null &&
          (previous.payment === null
            ? (next.payment.parts?.length ?? 1) === 1
            : Boolean(
                previous.payment.parts &&
                next.payment.parts &&
                PurchaseTransitionService.appendsOne(previous.payment.parts, next.payment.parts),
              )) &&
          this.sameTerms(previous, next, ["payment"])
        )
      case "corrected":
        return (
          active &&
          previous.status === next.status &&
          PurchaseTransitionService.keepsShape(previous, next) &&
          PurchaseTransitionService.keepsStock(previous, next) &&
          this.sameTerms(previous, next, [
            "name",
            "purpose",
            "recipient_person_id",
            "lines",
            "scale",
            "notice",
            "receipts",
            "inspections",
            "nonconformities",
            "negotiations",
            "payment",
          ]) &&
          !this.sameTerms(previous, next)
        )
      case "cancelled":
        return (
          (previous.status === "requested" || previous.status === "ordered") &&
          previous.payment === null &&
          this.sameTerms(previous, next)
        )
    }
  }
}
