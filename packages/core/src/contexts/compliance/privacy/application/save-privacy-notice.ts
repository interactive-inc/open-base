import {
  privacyNoticeCommandSchema,
  type PrivacyNoticeCommand,
} from "@open-base/core/compliance/privacy/domain/privacy-command"
import { PrivacyNoticeEntity } from "@open-base/core/compliance/privacy/domain/entities/privacy-notice.entity"
import type { PrivacyNoticeRepository } from "@open-base/core/compliance/privacy/infrastructure/repositories/privacy-notice.repository"

type Context = Readonly<{ notices: Pick<PrivacyNoticeRepository, "load" | "save"> }>

/** 公表事項の版を一つ足す。同じ冪等キーの再送は保存済みの版を返し、内容が違えば拒否する。 */
export async function savePrivacyNotice(
  c: Context,
  input: PrivacyNoticeCommand,
  key: string,
  today: string,
) {
  const command = privacyNoticeCommandSchema.parse(input)
  const { replay, latest } = await c.notices.load(command.id, key)
  if (replay)
    return JSON.stringify(replay.snapshot) === JSON.stringify(command)
      ? { id: command.id, revision: replay.revision }
      : "idempotency_key_reused"
  const notice = PrivacyNoticeEntity.change(latest, command, today)
  if (typeof notice === "string") return notice
  return c.notices.save(notice, key)
}
