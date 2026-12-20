import { z } from "zod"
import {
  announcementCommandSchema,
  MAX_ANNOUNCEMENT_RECIPIENTS,
  type AnnouncementCommand,
} from "@open-base/core/knowledge/announcement/domain/announcement-command"
import {
  announcementRecipientSchema,
  type AnnouncementRecipient,
} from "@open-base/core/knowledge/announcement/domain/policies/select-announcement-recipients.policy"

export const announcementSnapshotSchema = announcementCommandSchema.extend({
  status: z.enum(["draft", "published", "withdrawn"]),
  /** 掲載した日（会社の暦日）。掲載の開始日で、後から変えない。 */
  published_on: z.iso.date().nullable(),
  /** 確認の対象になる本文の版。掲載と、題名か本文を変えた訂正の版。 */
  content_revision: z.number().int().positive().nullable(),
  recipients: z
    .array(announcementRecipientSchema)
    .min(1)
    .max(MAX_ANNOUNCEMENT_RECIPIENTS)
    .nullable(),
})
export type AnnouncementSnapshot = z.infer<typeof announcementSnapshotSchema>

export type AnnouncementFailure =
  | "announcement_revision_conflict"
  | "announcement_withdrawn"
  | "announcement_ended"
  | "invalid_announcement_transition"

/** 版の記録の項目。内容が同じかを比べるときは除く。 */
const RECORD_FIELDS = new Set(["expected_revision", "change", "reason"])
/** 掲載した後に訂正できる項目。対象と確認の要否は掲載した版のまま変えない。 */
const AMENDABLE = new Set(["title", "body", "ends_on"])

function sameContent(a: AnnouncementCommand, b: AnnouncementCommand, allowed = new Set<string>()) {
  const content = (value: AnnouncementCommand) =>
    JSON.stringify(
      Object.entries(value).filter(([key]) => !RECORD_FIELDS.has(key) && !allowed.has(key)),
    )
  return content(a) === content(b)
}

function commandOf(snapshot: AnnouncementSnapshot): AnnouncementCommand {
  const {
    status: _status,
    published_on: _published,
    content_revision: _content,
    recipients: _recipients,
    ...command
  } = snapshot
  return command
}

/**
 * 告知の版。下書きは何度でも直せ、掲載した日の在籍と所属で決めた対象者を版に固定する。掲載した後の
 * 訂正は題名、本文、終了日だけを変え、題名か本文を変えると確認の対象の版が新しくなる。取り下げた告知には
 * 版を足せない。
 */
export class AnnouncementEntity {
  private constructor(
    readonly snapshot: Readonly<AnnouncementSnapshot>,
    /** この版で知らせる相手。掲載は対象者、本文の訂正は確認した人。 */
    readonly notification: "published" | "amended" | null,
  ) {
    Object.freeze(this)
  }

  /** 前の版に照らして告知を変える。`recipients` は掲載するときだけ合成側が解決して渡す。 */
  static change(
    previous: AnnouncementSnapshot | null,
    input: AnnouncementCommand,
    context: Readonly<{ today: string; recipients: readonly AnnouncementRecipient[] | null }>,
  ): AnnouncementEntity | AnnouncementFailure {
    const next = announcementCommandSchema.parse(input)
    const revision = next.expected_revision + 1
    if ((previous?.expected_revision ?? -1) + 1 !== next.expected_revision)
      return "announcement_revision_conflict"
    if (previous?.status === "withdrawn") return "announcement_withdrawn"
    if (previous && previous.id !== next.id) return "invalid_announcement_transition"
    const type = next.change.type
    if (!previous)
      return type === "drafted"
        ? new AnnouncementEntity(AnnouncementEntity.draft(next), null)
        : "invalid_announcement_transition"
    const before = commandOf(previous)
    // 理由は版ごとに書くので、取り下げの版に前の版の理由を引き継がない。
    const { reason: _reason, ...kept } = previous
    if (type === "withdrawn")
      return sameContent(before, next)
        ? new AnnouncementEntity(
            announcementSnapshotSchema.parse({ ...kept, ...next, status: "withdrawn" }),
            null,
          )
        : "invalid_announcement_transition"
    if (previous.status === "draft") {
      if (type === "revised") return new AnnouncementEntity(AnnouncementEntity.draft(next), null)
      if (type !== "published" || !context.recipients?.length)
        return "invalid_announcement_transition"
      if (next.ends_on < context.today) return "announcement_ended"
      return new AnnouncementEntity(
        announcementSnapshotSchema.parse({
          ...next,
          status: "published",
          published_on: context.today,
          content_revision: revision,
          recipients: context.recipients,
        }),
        "published",
      )
    }
    if (type !== "amended" || !sameContent(before, next, AMENDABLE) || sameContent(before, next))
      return "invalid_announcement_transition"
    if (next.ends_on < context.today || next.ends_on < (previous.published_on ?? ""))
      return "announcement_ended"
    const rewritten = before.title !== next.title || before.body !== next.body
    return new AnnouncementEntity(
      announcementSnapshotSchema.parse({
        ...next,
        status: "published",
        published_on: previous.published_on,
        content_revision: rewritten ? revision : previous.content_revision,
        recipients: previous.recipients,
      }),
      rewritten ? "amended" : null,
    )
  }

  private static draft(command: AnnouncementCommand): AnnouncementSnapshot {
    return announcementSnapshotSchema.parse({
      ...command,
      status: "draft",
      published_on: null,
      content_revision: null,
      recipients: null,
    })
  }
}
