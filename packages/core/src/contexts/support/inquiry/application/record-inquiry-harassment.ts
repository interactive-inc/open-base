import {
  ApplicationError,
  ConflictError,
  NotFoundError,
  UnavailableError,
} from "@open-base/core/lib/errors"
import type { InquiryDirectoryAdapter } from "@open-base/core/support/inquiry/infrastructure/adapters/inquiry-directory.adapter"
import type { InquiryRepository } from "@open-base/core/support/inquiry/infrastructure/repositories/inquiry.repository"
import type { InquiryHarassmentRepository } from "@open-base/core/support/inquiry/infrastructure/repositories/inquiry-harassment.repository"
import { omitKeys, sameJson } from "@open-base/core/lib/utils"
import type { Context } from "@open-base/core/lib/database/execution-context"
import type { WriteEffect } from "@open-base/core/lib/database/write-effect"
import { InquiryHarassmentEntity } from "@open-base/core/support/inquiry/domain/entities/inquiry-harassment.entity"
import { IsInquiryVisibleService } from "@open-base/core/support/inquiry/domain/services/is-inquiry-visible.service"

const isInquiryVisibleService = new IsInquiryVisibleService()

type Deps = Readonly<{
  directory: InquiryDirectoryAdapter

  inquiriesRepository: InquiryRepository
  harassmentRepository: InquiryHarassmentRepository
}> &
  InquiryHarassmentReferences<WriteEffect>

/** 合成側がCompanyの名簿、Systemのロール、設定から用意する。 */
export type InquiryHarassmentReferences<Effect extends object> = Readonly<{
  canReadEscalated: boolean
  /** 会社の営業日。申し出た日はこの日より後にしない。 */
  today: string
  /** 設定で指定した引き上げ先のロールのキー。未設定なら null で、引き上げない。 */
  escalationRole: string | null
  /** 申し出た従業員がCompanyの名簿にいることを確かめ、保存と同じバッチに並べる文を返す。 */
  checkEmployee: (employeeId: string) => Promise<readonly Effect[] | NotFoundError>
}>

type Props = Readonly<{
  id: string
  expected_revision: number
  inquiry_id: string
  raised_on: string
  raised_by_employee_id: string
  action: "flagged" | "escalated"
  escalated_to: string | null
  reason: string
  key: string
}>

/**
 * カスタマーハラスメントの事案の版を一つ足す。同じ冪等キーの再送は保存済みの版を返し、内容が違えば拒否する。申し出は
 * 一つの問い合わせに一つで、申し出た従業員をCompanyの名簿で確かめる。引き上げは設定で指定したロールに限り、そのロール
 * が引き上げた事案を読めることをSystemのロールで確かめる。引き上げた事案には版を足さない。
 */
export class RecordInquiryHarassment {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const loaded = await this.deps.harassmentRepository.load(props.id, props.key)
    const replay = loaded.replay
    const latest = loaded.latest

    if (replay) {
      return sameJson(replay.snapshot, omitKeys(props, ["key"]))
        ? { id: props.id, revision: replay.revision }
        : new ConflictError("idempotency_key_reused")
    }

    const state = await this.deps.inquiriesRepository.readState(props.inquiry_id)

    if (!state || !isInquiryVisibleService.isInquiryVisible(state, this.deps.canReadEscalated)) {
      return new NotFoundError("inquiry_not_found")
    }

    if (state.erased) {
      return new ConflictError("inquiry_erased")
    }

    const entity = InquiryHarassmentEntity.change(
      latest,
      omitKeys(props, ["key"]),
      this.deps.today,
      this.deps.escalationRole,
    )

    if (entity instanceof ApplicationError) {
      return entity
    }

    const references: WriteEffect[] = []

    if (!latest) {
      if (await this.deps.harassmentRepository.hasOtherCase(props.inquiry_id, props.id)) {
        return new ConflictError("inquiry_harassment_exists")
      }

      const employee = await this.deps.checkEmployee(props.raised_by_employee_id)

      if (employee instanceof ApplicationError) {
        return employee
      }

      references.push(...employee)
    }

    if (entity.escalates) {
      const permissions = await this.deps.directory.rolePermissions(props.escalated_to!)

      if (permissions instanceof Error) {
        return new UnavailableError("role_directory_unavailable", undefined, { cause: permissions })
      }

      if (!permissions.includes("inquiry:escalated:read")) {
        return new ConflictError("inquiry_escalation_role_invalid")
      }
    }

    return this.deps.harassmentRepository.save(entity, props.key, references)
  }
}
