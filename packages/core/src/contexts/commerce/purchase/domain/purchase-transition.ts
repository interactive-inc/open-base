import type {
  PurchaseCommand,
  PurchaseNotice,
} from "@open-base/core/commerce/purchase/domain/purchase-command"

type Field = keyof PurchaseCommand
type Status = PurchaseCommand["status"]

/** 版の記録の項目。内容の比較から外す。 */
const RECORD_FIELDS = new Set<string>(["expected_revision", "change", "reason", "status"])
/** 承認に回す依頼の内容。発注した後は変えない。 */
const REQUEST_TERMS: readonly Field[] = [
  "name",
  "purpose",
  "counterparty_revision",
  "counterparty_name",
  "contract",
  "kind",
  "currency",
  "lines",
  "total_minor",
]
const IN_PROGRESS: readonly Status[] = ["ordered", "received", "redo", "accepted"]

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b)

/** 版の記録の項目と、変えてよい項目を除いて、内容が同じかを比べる。 */
export function sameTerms(a: PurchaseCommand, b: PurchaseCommand, allowed: readonly Field[] = []) {
  const omitted = new Set<string>([...RECORD_FIELDS, ...allowed])
  const terms = (value: PurchaseCommand) =>
    JSON.stringify(Object.entries(value).filter(([key]) => !omitted.has(key)))
  return terms(a) === terms(b)
}

/** 前の一覧を変えずに一件だけ足したか。 */
function appendsOne<T>(previous: readonly T[], next: readonly T[]) {
  return next.length === previous.length + 1 && same(next.slice(0, previous.length), previous)
}

/** 受領のときに変えてよいのは、支払期日を早めるか、未定だった支払期日を決めることだけ。 */
function advancesPaymentDue(previous: PurchaseNotice | null, next: PurchaseNotice | null) {
  if (!previous || !next) return previous === next
  const rest = (notice: PurchaseNotice) => ({
    ...notice,
    payment_due_on: null,
    pending: notice.pending.filter((entry) => entry.item !== "payment_due_on"),
  })
  if (!same(rest(previous), rest(next))) return false
  const pendingAfter = next.pending.some((entry) => entry.item === "payment_due_on")
  if (previous.payment_due_on === null) return !pendingAfter || same(previous, next)
  return next.payment_due_on !== null && next.payment_due_on <= previous.payment_due_on
}

/** 訂正では記録の件数と、検査の結果と、協議の応答の有無を変えない。 */
function keepsShape(previous: PurchaseCommand, next: PurchaseCommand) {
  return (
    previous.receipts.length === next.receipts.length &&
    same(
      previous.inspections.map((item) => item.result),
      next.inspections.map((item) => item.result),
    ) &&
    previous.nonconformities.length === next.nonconformities.length &&
    same(
      previous.negotiations.map((item) => item.responded_on === null),
      next.negotiations.map((item) => item.responded_on === null),
    ) &&
    (previous.payment === null) === (next.payment === null) &&
    previous.notice?.ordered_on === next.notice?.ordered_on
  )
}

function respondsToLast(previous: PurchaseCommand, next: PurchaseCommand) {
  const open = previous.negotiations.at(-1)
  const answered = next.negotiations.at(-1)
  return (
    open !== undefined &&
    answered !== undefined &&
    open.responded_on === null &&
    answered.responded_on !== null &&
    previous.negotiations.length === next.negotiations.length &&
    same(previous.negotiations.slice(0, -1), next.negotiations.slice(0, -1)) &&
    open.requested_on === answered.requested_on &&
    open.request === answered.request
  )
}

/**
 * 直前の版から次の版へ移れるか。依頼は最初の版だけで、取り消した購買には版を足せない。
 * `approvedTotal` は発注の承認を受けた総額で、変更でこれを超えられない。
 */
export function allowsTransition(
  previous: PurchaseCommand,
  next: PurchaseCommand,
  approvedTotal: number | null,
) {
  const active = IN_PROGRESS.includes(previous.status)
  switch (next.change.type) {
    case "requested":
      return false
    case "revised":
      return (
        previous.status === "requested" &&
        sameTerms(previous, next, [...REQUEST_TERMS, "scale"]) &&
        !sameTerms(previous, next)
      )
    case "ordered":
      return previous.status === "requested" && sameTerms(previous, next, ["scale", "notice"])
    case "amended":
      return (
        active &&
        previous.payment === null &&
        approvedTotal !== null &&
        next.total_minor <= approvedTotal &&
        next.notice !== null &&
        next.notice.ordered_on === previous.notice?.ordered_on &&
        next.change.agreed_on >= next.notice.ordered_on &&
        sameTerms(previous, next, ["name", "purpose", "lines", "total_minor", "notice"]) &&
        !sameTerms(previous, next)
      )
    case "received":
      return (
        (previous.status === "ordered" || previous.status === "redo") &&
        appendsOne(previous.receipts, next.receipts) &&
        advancesPaymentDue(previous.notice, next.notice) &&
        sameTerms(previous, next, ["receipts", "notice"])
      )
    case "inspected":
      return (
        previous.status === "received" &&
        appendsOne(previous.inspections, next.inspections) &&
        sameTerms(previous, next, ["inspections"])
      )
    case "nonconformity_notified":
      return (
        previous.status === "accepted" &&
        appendsOne(previous.nonconformities, next.nonconformities) &&
        next.nonconformities.every(
          (item) => item.notified_on >= (previous.inspections.at(-1)?.inspected_on ?? ""),
        ) &&
        sameTerms(previous, next, ["nonconformities"])
      )
    case "negotiation_requested":
      return (
        active &&
        appendsOne(previous.negotiations, next.negotiations) &&
        next.negotiations.at(-1)?.responded_on === null &&
        sameTerms(previous, next, ["negotiations"])
      )
    case "negotiation_responded":
      return active && respondsToLast(previous, next) && sameTerms(previous, next, ["negotiations"])
    case "paid":
      return (
        active &&
        previous.payment === null &&
        next.payment !== null &&
        sameTerms(previous, next, ["payment"])
      )
    case "corrected":
      return (
        active &&
        keepsShape(previous, next) &&
        sameTerms(previous, next, [
          "name",
          "purpose",
          "scale",
          "notice",
          "receipts",
          "inspections",
          "nonconformities",
          "negotiations",
          "payment",
        ]) &&
        !sameTerms(previous, next)
      )
    case "cancelled":
      return (
        (previous.status === "requested" || previous.status === "ordered") &&
        previous.payment === null &&
        sameTerms(previous, next)
      )
  }
}

/** 取引先と契約を照合する版。新しく依頼するか発注する版だけが、利用中の取引先と契約を要する。 */
export function referenceCheck(next: PurchaseCommand) {
  const type = next.change.type
  return type === "requested" || type === "revised" || type === "ordered"
}
