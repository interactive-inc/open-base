import { z } from "zod"
import type { ApprovedSubmission } from "@open-base/core/system/workflow/domain/values/approved-submission.value"
import {
  CLOSED_STATUSES,
  applicationCommandSchema,
  applicationFieldsSchema,
  isConsistentApplication,
  type ApplicationCommand,
} from "@open-base/core/talent/recruitment/domain/application-command"
import { allowsApplicationTransition } from "@open-base/core/talent/recruitment/domain/application-transition"
import type { PostingSnapshot } from "@open-base/core/talent/recruitment/domain/entities/posting.entity"
import { conditionDifferences } from "@open-base/core/talent/recruitment/domain/working-conditions"

const derivedSchema = z.strictObject({
  proposed_by: z.uuid().nullable(),
  approval: z
    .strictObject({
      application_number: z.number().int().positive(),
      offer_revision: z.number().int().positive(),
    })
    .nullable(),
  condition_differences: z.array(z.string()).nullable(),
  erase_due_on: z.iso.date().nullable(),
})
type Derived = z.infer<typeof derivedSchema>
const DERIVED_KEYS = Object.keys(derivedSchema.shape)

export const applicationSnapshotSchema = applicationFieldsSchema
  .extend(derivedSchema.shape)
  .refine(isConsistentApplication, "inconsistent application")
export type ApplicationSnapshot = ApplicationCommand & Derived

export type ApplicationFailure =
  | "recruitment_application_revision_conflict"
  | "recruitment_selector_required"
  | "recruitment_posting_closed"
  | "recruitment_offer_approval_invalid"
  | "recruitment_offer_terms_too_long"
  | "invalid_recruitment_application_transition"

export type ApplicationContext = Readonly<{
  accountId: string
  employeeId: string
  /** 応募が属する求人の最新の版と、その版の番号。選考に関わる人と消去までの日数はここから読む。 */
  posting: Readonly<{ snapshot: PostingSnapshot; revision: number }>
  /** 応募した時に示していた求人の版。内定の条件との差を求める。 */
  shown: PostingSnapshot
  approval: ApprovedSubmission | null
}>

/** 申請の本文の上限。承認の画面に一度に出せる大きさに抑える。 */
const MAX_TERMS_LENGTH = 10000

/** 保存した版から、版ごとに導いた項目を除いて依頼の形に戻す。再送の比較に使う。 */
export function applicationCommandOf(snapshot: ApplicationSnapshot): ApplicationCommand {
  const entries = Object.entries(snapshot).filter(([key]) => !DERIVED_KEYS.includes(key))
  return applicationCommandSchema.parse(Object.fromEntries(entries))
}

/**
 * 承認の申請の本文にする内定の案。候補者の氏名や連絡先を入れず、応募の識別子と条件だけを渡す。
 * 承認の記録はSystemに残り、候補者の消去の対象にならないため。
 */
export function applicationApprovalPayload(snapshot: ApplicationSnapshot) {
  if (snapshot.status !== "offer_proposed" || snapshot.offer === null) return null
  return {
    application_id: snapshot.id,
    application_revision: snapshot.expected_revision + 1,
    offer_terms: JSON.stringify({
      posting_id: snapshot.posting_id,
      posting_revision: snapshot.posting_revision,
      offer: snapshot.offer,
      condition_differences: snapshot.condition_differences,
    }),
  }
}

/** 暦日を日数だけ進める。日付は `YYYY-MM-DD` の UTC の暦日として扱う。 */
function addDays(date: string, days: number) {
  return new Date(Date.parse(`${date}T00:00:00Z`) + days * 86400000).toISOString().slice(0, 10)
}

/**
 * 候補者と応募の版。受け付けた版から、評価、段階の進行、不採用、辞退、内定の案、承認を受けた内定、
 * 承諾か辞退、従業員台帳への引き渡し、訂正、取消を新しい版として足す。操作する人は、応募が属する
 * 求人の最新の版で選考に関わる人でなければならない。
 */
export class ApplicationEntity {
  private constructor(readonly snapshot: Readonly<ApplicationSnapshot>) {
    Object.freeze(this)
  }

  static change(
    previous: ApplicationSnapshot | null,
    input: ApplicationCommand,
    context: ApplicationContext,
  ): ApplicationEntity | ApplicationFailure {
    const next = applicationCommandSchema.parse(input)
    if ((previous?.expected_revision ?? -1) + 1 !== next.expected_revision)
      return "recruitment_application_revision_conflict"
    const { posting } = context
    if (
      posting.snapshot.id !== next.posting_id ||
      !posting.snapshot.selectors.includes(context.employeeId)
    )
      return "recruitment_selector_required"
    if (previous) {
      if (previous.id !== next.id || previous.status === "handed_over")
        return "invalid_recruitment_application_transition"
      const command = applicationCommandOf(previous)
      if (!allowsApplicationTransition(command, next, posting.snapshot, context.employeeId))
        return "invalid_recruitment_application_transition"
    } else {
      if (posting.snapshot.status !== "open") return "recruitment_posting_closed"
      if (
        next.change.type !== "applied" ||
        next.posting_revision !== posting.revision ||
        next.stage !== posting.snapshot.stages[0] ||
        next.evaluations.length > 0 ||
        next.offer !== null
      )
        return "invalid_recruitment_application_transition"
    }
    if (context.shown.id !== next.posting_id) return "invalid_recruitment_application_transition"
    const approval = ApplicationEntity.approve(previous, next, context.approval)
    if (approval === "recruitment_offer_approval_invalid") return approval
    const snapshot = applicationSnapshotSchema.parse({
      ...next,
      proposed_by:
        next.change.type === "offer_proposed" ? context.accountId : (previous?.proposed_by ?? null),
      approval,
      condition_differences:
        next.offer === null
          ? null
          : conditionDifferences(context.shown.conditions, next.offer.conditions),
      erase_due_on: ApplicationEntity.eraseDueOn(previous, next, posting.snapshot.retention_days),
    })
    const payload = applicationApprovalPayload(snapshot)
    if (payload && payload.offer_terms.length > MAX_TERMS_LENGTH)
      return "recruitment_offer_terms_too_long"
    return new ApplicationEntity(snapshot)
  }

  /** 内定の版では、直前の案の版を本文にした承認を確かめる。それ以外の版は直前の承認を引き継ぐ。 */
  private static approve(
    previous: ApplicationSnapshot | null,
    next: ApplicationCommand,
    approval: ApprovedSubmission | null,
  ) {
    if (next.change.type !== "offered") return previous?.approval ?? null
    const payload = previous && applicationApprovalPayload(previous)
    if (!payload || !approval?.matches(next.change.application_number, payload))
      return "recruitment_offer_approval_invalid" as const
    return {
      application_number: next.change.application_number,
      offer_revision: payload.application_revision,
    }
  }

  /**
   * 選考を終えた日に求人の消去までの日数を足した日。選考を終えた日が変わらなければ前の期限を保ち、
   * 後から求人の日数を変えても、終えた応募の期限を動かさない。
   */
  private static eraseDueOn(
    previous: ApplicationSnapshot | null,
    next: ApplicationCommand,
    retentionDays: number,
  ) {
    if (!CLOSED_STATUSES.includes(next.status) || next.closed_on === null) return null
    if (previous?.erase_due_on && previous.closed_on === next.closed_on)
      return previous.erase_due_on
    return addDays(next.closed_on, retentionDays)
  }
}
