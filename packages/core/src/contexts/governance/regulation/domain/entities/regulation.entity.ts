import { z } from "zod"
import type { ApprovedSubmission } from "@open-base/core/system/workflow/domain/values/approved-submission.value"
import {
  isWellFormedRegulation,
  regulationApplicationNumberSchema,
  regulationCommandSchema,
  regulationFieldsSchema,
  type RegulationCommand,
  type RegulationDocument,
} from "@open-base/core/governance/regulation/domain/regulation-command"
import { regulationApprovalPayload } from "@open-base/core/governance/regulation/domain/regulation-approval"

/** 一度に紐付ける原本の上限。添付の確認は一度に10件までを扱う。 */
const MAX_ADDED_DOCUMENTS = 10

/** 最後に確定した版。改定の下書きを足しても、承認を受けて確定するまでこの版が最新の確定の版として残る。 */
const establishedSchema = z.strictObject({
  version: z.number().int().positive(),
  revision: z.number().int().positive(),
  application_number: regulationApplicationNumberSchema,
  effective_from: z.iso.date(),
  effective_until: z.iso.date().nullable(),
})
export type RegulationEstablished = z.infer<typeof establishedSchema>

const derivedSchema = z.strictObject({
  status: z.enum(["draft", "established", "cancelled"]),
  /** 最後の下書きの版を記録した人のアカウント。確定の承認は、この人以外の判断を求める。 */
  drafted_by: z.uuid(),
  /** 確定の版の通し番号。確定の版だけが持ち、下書きと取消の版では null。 */
  version: z.number().int().positive().nullable(),
  established: establishedSchema.nullable(),
})
const DERIVED_KEYS = Object.keys(derivedSchema.shape)

const STATUS_OF = { drafted: "draft", established: "established", cancelled: "cancelled" } as const

export const regulationSnapshotSchema = regulationFieldsSchema
  .extend(derivedSchema.shape)
  .refine(isWellFormedRegulation, "invalid regulation")
  .refine(
    (value) =>
      value.status === STATUS_OF[value.change.type] &&
      (value.change.type === "established") === (value.version !== null) &&
      (value.change.type !== "established" ||
        (value.established?.revision === value.expected_revision + 1 &&
          value.established.version === value.version &&
          value.established.application_number === value.change.application_number &&
          value.established.effective_from === value.effective_from &&
          value.established.effective_until === value.effective_until)),
    "inconsistent regulation",
  )
export type RegulationSnapshot = z.infer<typeof regulationSnapshotSchema>

export type RegulationFailure =
  | "regulation_revision_conflict"
  | "invalid_regulation_transition"
  | "regulation_cancelled"
  | "regulation_amendment_summary_required"
  | "regulation_effective_from_not_after_previous"
  | "regulation_approval_invalid"

/** 保存した版から利用者が送った版を取り出す。再送の比較に使う。 */
export function regulationCommandOf(snapshot: RegulationSnapshot): RegulationCommand {
  const entries = Object.entries(snapshot).filter(([key]) => !DERIVED_KEYS.includes(key))
  return regulationCommandSchema.parse(Object.fromEntries(entries))
}

/** 下書きの版を承認に回す本文。下書きでなければ無い。 */
export function regulationApprovalPayloadOf(snapshot: RegulationSnapshot) {
  if (snapshot.status !== "draft") return null
  return regulationApprovalPayload(snapshot, {
    kind: snapshot.kind,
    title: snapshot.title,
    version: (snapshot.established?.version ?? 0) + 1,
    effective_from: snapshot.effective_from,
    effective_until: snapshot.effective_until,
    body_length: snapshot.body.length,
    limits: snapshot.limits.length,
    documents: snapshot.documents.length,
    amendment_summary: snapshot.amendment_summary,
  })
}

/** 更新の担当者の在籍をCompanyで確かめる版か。下書きで担当者を新しく決めたか変えたときに確かめる。 */
export function requiresRegulationRenewalOwner(
  previous: RegulationSnapshot | null,
  command: RegulationCommand,
) {
  return (
    command.change.type === "drafted" &&
    command.renewal !== null &&
    previous?.renewal?.owner_employee_id !== command.renewal.owner_employee_id
  )
}

const contentOf = (value: RegulationCommand | RegulationSnapshot) =>
  JSON.stringify([
    value.kind,
    value.title,
    value.body,
    value.effective_from,
    value.effective_until,
    value.limits,
    value.documents,
    value.renewal,
    value.amendment_summary,
  ])

/** 前の版に無い原本。同じ添付を別の内容で指すときは無効とし、null を返す。 */
function addedDocuments(previous: RegulationSnapshot | null, next: RegulationCommand) {
  const kept = new Map(
    (previous?.documents ?? []).map((document) => [document.attachment_id, document]),
  )
  const added: RegulationDocument[] = []
  for (const document of next.documents) {
    const prior = kept.get(document.attachment_id)
    if (!prior) added.push(document)
    else if (JSON.stringify(prior) !== JSON.stringify(document)) return null
  }
  return added.length <= MAX_ADDED_DOCUMENTS ? added : null
}

export type RegulationContext = Readonly<{
  accountId: string
  /** 確定の版で、直前の下書きの版を本文にした承認。 */
  approval: ApprovedSubmission | null
}>

/**
 * 規程か協定の版。下書きは何度でも直せ、確定は直前の下書きの版を本文にした承認を、その下書きを記録した人以外が
 * 判断したときだけ足せる。確定の版は下書きの内容を変えず、確定の通し番号を持つ。施行した版は変えず、改定は確定した
 * 規程に下書きを足し、承認を受けて確定するまで前の確定の版が残る。改定の施行日は前の確定の版の施行日より後にする。
 * 取消は一度も確定していない下書きだけで、取り消した規程には版を足さない。種類は最初の版から変えない。
 */
export class RegulationEntity {
  private constructor(
    readonly snapshot: Readonly<RegulationSnapshot>,
    readonly addedDocuments: readonly RegulationDocument[],
  ) {
    Object.freeze(this)
  }

  static change(
    previous: RegulationSnapshot | null,
    input: RegulationCommand,
    context: RegulationContext,
  ): RegulationEntity | RegulationFailure {
    const next = regulationCommandSchema.parse(input)
    if ((previous?.expected_revision ?? -1) + 1 !== next.expected_revision)
      return "regulation_revision_conflict"
    if (previous?.status === "cancelled") return "regulation_cancelled"
    if (previous && (previous.id !== next.id || previous.kind !== next.kind))
      return "invalid_regulation_transition"
    if (!previous && next.change.type !== "drafted") return "invalid_regulation_transition"
    const established = previous?.established ?? null
    const { type } = next.change
    if (type === "drafted") {
      if (established === null && next.amendment_summary !== null)
        return "invalid_regulation_transition"
      if (established !== null && next.amendment_summary === null)
        return "regulation_amendment_summary_required"
    } else {
      if (previous?.status !== "draft" || contentOf(previous) !== contentOf(next))
        return "invalid_regulation_transition"
      if (type === "cancelled" && established !== null) return "invalid_regulation_transition"
    }
    if (established !== null && next.effective_from <= established.effective_from)
      return "regulation_effective_from_not_after_previous"
    const added = addedDocuments(previous, next)
    if (!added) return "invalid_regulation_transition"
    const confirmed = RegulationEntity.establish(previous, next, context)
    if (typeof confirmed === "string") return confirmed
    return new RegulationEntity(
      regulationSnapshotSchema.parse({
        ...next,
        status: STATUS_OF[type],
        drafted_by: type === "drafted" ? context.accountId : previous?.drafted_by,
        version: type === "established" ? (confirmed?.version ?? null) : null,
        established: confirmed,
      }),
      added,
    )
  }

  /** 確定の版では直前の下書きの版に結び付いた承認を確かめ、通し番号を足す。それ以外は前の確定を残す。 */
  private static establish(
    previous: RegulationSnapshot | null,
    next: RegulationCommand,
    context: RegulationContext,
  ) {
    const established = previous?.established ?? null
    if (next.change.type !== "established") return established
    const payload = previous && regulationApprovalPayloadOf(previous)
    if (!payload || !context.approval?.matches(next.change.application_number, payload))
      return "regulation_approval_invalid" as const
    return {
      version: (established?.version ?? 0) + 1,
      revision: next.expected_revision + 1,
      application_number: next.change.application_number,
      effective_from: next.effective_from,
      effective_until: next.effective_until,
    }
  }
}
