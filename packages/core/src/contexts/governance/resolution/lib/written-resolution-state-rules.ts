import type { StoredWrittenResolutionCommand } from "@open-base/core/governance/resolution/lib/stored-written-resolution-rules"
import {
  keepUntilRules,
  type RetentionEntry,
} from "@open-base/core/governance/resolution/lib/keep-until-rules"

/** 記録した意思表示。保存の順に並べる。 */
export type StoredWrittenConsent = Readonly<{
  id: string
  written_resolution_id: string
  proposal_revision: number
  target_id: string
  kind: "consent" | "objection"
  declared_at: string
  form: "paper" | "electronic"
  document: { attachment_id: string; sha256: string } | null
  note: string | null
}>

/**
 * 決議の省略の状態。取り下げた、監査役が異議を述べた、同意を待っている、決議があったとみなされた。決議になるのは、
 * 提案中のまま対象者の全員の同意がそろい、監査役の異議が無いときだけ。決議の日時は最後の同意が届いた日時にする。
 */
type WrittenResolutionState =
  | Readonly<{ status: "withdrawn" }>
  | Readonly<{ status: "objected"; objected_by: string[] }>
  | Readonly<{ status: "pending"; missing: string[] }>
  | Readonly<{
      status: "resolved"
      resolved_at: string
      resolved_on: string
      retention: RetentionEntry[]
    }>

/**
 * 提案の最新の版と記録した意思表示から状態を求める。`dateOf` は届いた日時を会社の暦日に直す関数で、合成側が会社の時刻の
 * 地域で用意する。決議が有効かは判定せず、全員の同意がそろったかだけを見る。
 */
function writtenResolutionState(
  proposal: Pick<StoredWrittenResolutionCommand, "status" | "targets" | "auditors">,
  consents: ReadonlyArray<Pick<StoredWrittenConsent, "target_id" | "kind" | "declared_at">>,
  dateOf: (instant: string) => string,
): WrittenResolutionState {
  if (proposal.status === "withdrawn") {
    return { status: "withdrawn" }
  }
  const auditors = new Set(proposal.auditors.map((auditor) => auditor.id))
  const objected = consents
    .filter((consent) => consent.kind === "objection" && auditors.has(consent.target_id))
    .map((consent) => consent.target_id)
  if (objected.length > 0) {
    return { status: "objected", objected_by: objected }
  }
  const consented = new Map(
    consents
      .filter((consent) => consent.kind === "consent")
      .map((consent) => [consent.target_id, consent.declared_at]),
  )
  const missing = proposal.targets
    .map((target) => target.id)
    .filter((targetId) => !consented.has(targetId))
  if (missing.length > 0) {
    return { status: "pending", missing }
  }
  const resolvedAt = proposal.targets
    .map((target) => consented.get(target.id)!)
    .reduce((latest, at) => (Date.parse(at) > Date.parse(latest) ? at : latest))
  const resolvedOn = dateOf(resolvedAt)
  return {
    status: "resolved",
    resolved_at: resolvedAt,
    resolved_on: resolvedOn,
    retention: keepUntilRules.writtenRetention(resolvedOn),
  }
}
export const writtenResolutionStateRules = Object.freeze({ writtenResolutionState })
