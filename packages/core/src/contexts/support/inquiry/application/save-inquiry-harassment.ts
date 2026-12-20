import {
  inquiryHarassmentCommandSchema,
  type InquiryHarassmentCommand,
} from "@open-base/core/support/inquiry/domain/inquiry-command"
import { InquiryHarassmentEntity } from "@open-base/core/support/inquiry/domain/entities/inquiry-harassment.entity"
import { isInquiryVisible } from "@open-base/core/support/inquiry/domain/policies/is-inquiry-visible.policy"
import type { InquiryRepository } from "@open-base/core/support/inquiry/infrastructure/repositories/inquiry.repository"
import type { InquiryHarassmentRepository } from "@open-base/core/support/inquiry/infrastructure/repositories/inquiry-harassment.repository"

type Context = Readonly<{
  inquiries: Pick<InquiryRepository, "readState">
  harassment: Pick<InquiryHarassmentRepository, "load" | "hasOtherCase" | "save">
}>

/** 合成側がCompanyの名簿、Systemのロール、設定から用意する。 */
export type InquiryHarassmentPreparation = Readonly<{
  canReadEscalated: boolean
  /** 会社の営業日。申し出た日はこの日より後にしない。 */
  today: string
  /** 設定で指定した引き上げ先のロールのキー。未設定なら null で、引き上げない。 */
  escalationRole: string | null
  /** 申し出た従業員がCompanyの名簿にいることを確かめ、保存と同じバッチに並べる文を返す。 */
  checkEmployee: (
    employeeId: string,
  ) => Promise<readonly D1PreparedStatement[] | "employee_not_found">
  /** 引き上げ先のロールが記録され、引き上げた事案を読む権限を持つか。 */
  checkEscalationRole: (roleKey: string) => Promise<boolean>
}>

/**
 * カスタマーハラスメントの事案の版を一つ足す。同じ冪等キーの再送は保存済みの版を返し、内容が違えば拒否する。申し出は
 * 一つの問い合わせに一つで、申し出た従業員をCompanyの名簿で確かめる。引き上げは設定で指定したロールに限り、そのロール
 * が引き上げた事案を読めることをSystemのロールで確かめる。引き上げた事案には版を足さない。
 */
export async function saveInquiryHarassment(
  c: Context,
  input: InquiryHarassmentCommand,
  key: string,
  preparation: InquiryHarassmentPreparation,
) {
  const command = inquiryHarassmentCommandSchema.parse(input)
  const { replay, latest } = await c.harassment.load(command.id, key)
  if (replay)
    return JSON.stringify(replay.snapshot) === JSON.stringify(command)
      ? { id: command.id, revision: replay.revision }
      : "idempotency_key_reused"
  const state = await c.inquiries.readState(command.inquiry_id)
  if (!state || !isInquiryVisible(state, preparation.canReadEscalated)) return "inquiry_not_found"
  if (state.erased) return "inquiry_erased"
  const entity = InquiryHarassmentEntity.change(
    latest,
    command,
    preparation.today,
    preparation.escalationRole,
  )
  if (typeof entity === "string") return entity
  const references: D1PreparedStatement[] = []
  if (!latest) {
    if (await c.harassment.hasOtherCase(command.inquiry_id, command.id))
      return "inquiry_harassment_exists"
    const employee = await preparation.checkEmployee(command.raised_by_employee_id)
    if (typeof employee === "string") return employee
    references.push(...employee)
  }
  if (entity.escalates && !(await preparation.checkEscalationRole(command.escalated_to!)))
    return "inquiry_escalation_role_invalid"
  return c.harassment.save(entity, key, references)
}
