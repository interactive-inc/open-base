import type { ApprovedSubmission } from "@open-base/core/system/workflow/domain/values/approved-submission.value"
import {
  applicationCommandSchema,
  type ApplicationCommand,
} from "@open-base/core/talent/recruitment/domain/application-command"
import {
  ApplicationEntity,
  applicationCommandOf,
} from "@open-base/core/talent/recruitment/domain/entities/application.entity"
import type { ApplicationRepository } from "@open-base/core/talent/recruitment/infrastructure/repositories/application.repository"
import type { PostingRepository } from "@open-base/core/talent/recruitment/infrastructure/repositories/posting.repository"

type Context = Readonly<{
  applications: Pick<ApplicationRepository, "load" | "save">
  postings: Pick<PostingRepository, "read" | "requireLatest">
  accountId: string
  employeeId: string
  /** 申請番号の承認を、内定の案を記録した人とその版の時刻で確かめる。 */
  authorize: (
    number: number,
    author: string,
    submittedAt: string,
  ) => Promise<{ approval: ApprovedSubmission; guard: D1PreparedStatement }>
  /** 引き渡し先の従業員が会社の台帳にいるか。 */
  employeeExists: (employeeId: string) => Promise<boolean>
}>

/**
 * 候補者と応募の版を一つ足す。同じ冪等キーの再送は保存済みの版を返し、内容が違えば拒否する。
 * 求人の最新の版で選考に関わる人であることを確かめ、その版が変わっていないことを保存と同じ
 * バッチで照合する。内定はSystemの承認を、引き渡しは従業員台帳の従業員を確かめる。
 */
export async function saveApplication(c: Context, input: ApplicationCommand, key: string) {
  const command = applicationCommandSchema.parse(input)
  const { replay, latest, recordedAt } = await c.applications.load(command.id, key)
  if (replay)
    return JSON.stringify(applicationCommandOf(replay.snapshot)) === JSON.stringify(command)
      ? { id: command.id, revision: replay.revision }
      : "idempotency_key_reused"
  if ((latest ? latest.expected_revision + 1 : 0) !== command.expected_revision)
    return "recruitment_application_revision_conflict"
  const posting = await c.postings.read(command.posting_id, command.posting_revision)
  if (!posting) return "recruitment_posting_not_found"
  if (!posting.latest.snapshot.selectors.includes(c.employeeId))
    return "recruitment_selector_required"
  const authorization =
    command.change.type === "offered" && latest?.proposed_by && recordedAt
      ? await c.authorize(command.change.application_number, latest.proposed_by, recordedAt)
      : null
  const application = ApplicationEntity.change(latest, command, {
    accountId: c.accountId,
    employeeId: c.employeeId,
    posting: posting.latest,
    shown: posting.shown,
    approval: authorization?.approval ?? null,
  })
  if (typeof application === "string") return application
  const handover = application.snapshot.handover
  if (
    command.change.type === "handed_over" &&
    handover &&
    !(await c.employeeExists(handover.employee_id))
  )
    return "recruitment_handover_employee_not_found"
  return c.applications.save(application, key, [
    ...(authorization ? [authorization.guard] : []),
    c.postings.requireLatest(command.posting_id, posting.latest.revision),
  ])
}
