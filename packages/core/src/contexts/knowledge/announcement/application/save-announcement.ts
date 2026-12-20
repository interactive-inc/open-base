import {
  announcementCommandSchema,
  type AnnouncementAudience,
  type AnnouncementCommand,
} from "@open-base/core/knowledge/announcement/domain/announcement-command"
import { AnnouncementEntity } from "@open-base/core/knowledge/announcement/domain/entities/announcement.entity"
import type {
  AnnouncementAudienceFailure,
  AnnouncementRecipient,
} from "@open-base/core/knowledge/announcement/domain/policies/select-announcement-recipients.policy"
import type { AnnouncementRepository } from "@open-base/core/knowledge/announcement/infrastructure/repositories/announcement.repository"

type Store = Pick<AnnouncementRepository, "load" | "save">

/** 合成側が Company と System の公開操作から用意する。 */
export type AnnouncementPreparation = Readonly<{
  /** 会社の暦日。掲載の開始日と、終了日の判定に使う。 */
  today: string
  /** 対象の指定を、今日の在籍と主務の組織で対象者に解決する。 */
  resolveRecipients: (
    audience: AnnouncementAudience,
  ) => Promise<readonly AnnouncementRecipient[] | AnnouncementAudienceFailure>
  /** 版の追記と同じバッチに並べる通知の文。 */
  notify: (announcement: AnnouncementEntity) => Promise<readonly D1PreparedStatement[]>
}>

/**
 * 告知の版を一つ足す。同じ冪等キーの再送は保存済みの版を返し、内容が違えば拒否する。古い版を前提にした変更は
 * 対象者を解決する前に競合として返す。掲載するときだけ対象者を解決し、通知を同じバッチで送る。
 */
export async function saveAnnouncement(
  store: Store,
  input: AnnouncementCommand,
  key: string,
  preparation: AnnouncementPreparation,
) {
  const command = announcementCommandSchema.parse(input)
  const { replay, latest } = await store.load(command.id, key)
  if (replay) {
    const {
      status: _status,
      published_on: _published,
      content_revision: _content,
      recipients: _recipients,
      ...stored
    } = replay.snapshot
    return JSON.stringify(stored) === JSON.stringify(command)
      ? { id: stored.id, revision: replay.revision }
      : "idempotency_key_reused"
  }
  if ((latest?.expected_revision ?? -1) + 1 !== command.expected_revision)
    return "announcement_revision_conflict"
  const publishes = latest?.status === "draft" && command.change.type === "published"
  const recipients = publishes ? await preparation.resolveRecipients(command.audience) : null
  if (typeof recipients === "string") return recipients
  const announcement = AnnouncementEntity.change(latest, command, {
    today: preparation.today,
    recipients,
  })
  if (typeof announcement === "string") return announcement
  return store.save(announcement, key, await preparation.notify(announcement))
}
