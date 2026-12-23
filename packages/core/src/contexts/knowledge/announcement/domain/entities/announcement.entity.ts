import { type ApplicationError, ConflictError } from "@open-base/core/lib/errors"
import { omitKeys } from "@open-base/core/lib/utils"
import { z } from "zod"
import {
  AnnouncementChangeValue,
  type AnnouncementAudience,
  type AnnouncementRecipient,
} from "@open-base/core/knowledge/announcement/domain/values/announcement-change.value"

const id = z.uuid().lowercase()
const unique = (ids: readonly string[]) => new Set(ids).size === ids.length

const snapshotSchema = z.strictObject({
  id,
  expected_revision: z.number().int().min(0).max(2147483646),
  /** 通知の題名にもなるため、改行などの制御文字を含めない。 */
  title: z
    .string()
    .trim()
    .min(1)
    .max(200)
    .regex(/^\P{Cc}+$/u, "control characters are not allowed"),
  body: z.string().trim().min(1).max(10000),
  audience: z.discriminatedUnion("type", [
    z.strictObject({ type: z.literal("all") }),
    z.strictObject({
      type: z.literal("organization_units"),
      organization_unit_ids: z.array(id).min(1).max(20).refine(unique, "duplicate unit"),
    }),
    z.strictObject({
      type: z.literal("employees"),
      employee_ids: z.array(id).min(1).max(200).refine(unique, "duplicate employee"),
    }),
  ]),
  ends_on: z.iso.date().refine((value) => value >= "1900-01-01", "date out of range"),
  requires_acknowledgment: z.boolean(),
  change: z.strictObject({
    type: z.enum(["drafted", "revised", "published", "amended", "withdrawn"]),
  }),
  /** 変えた理由。告知は危険度が低いので省ける。書いたときは版に残す。 */
  reason: z.string().trim().min(1).max(1000).optional(),
  status: z.enum(["draft", "published", "withdrawn"]),
  /** 掲載した日（会社の暦日）。掲載の開始日で、後から変えない。 */
  published_on: z.iso.date().nullable(),
  /** 確認の対象になる本文の版。掲載と、題名か本文を変えた訂正の版。 */
  content_revision: z.number().int().positive().nullable(),
  recipients: z
    .array(z.strictObject({ employee_id: z.uuid(), account_id: z.uuid().nullable() }))
    .min(1)
    .max(AnnouncementChangeValue.MAX_ANNOUNCEMENT_RECIPIENTS)
    .nullable(),
})

export type AnnouncementSnapshot = z.infer<typeof snapshotSchema>

/** 版の記録の項目。内容が同じかを比べるときは除く。 */
const RECORD_FIELDS = new Set(["expected_revision", "change", "reason"])
/** 掲載した後に訂正できる項目。対象と確認の要否は掲載した版のまま変えない。 */
const AMENDABLE = new Set(["title", "body", "ends_on"])

function sameContent(
  a: AnnouncementChangeValue,
  b: AnnouncementChangeValue,
  allowed = new Set<string>(),
) {
  const content = (value: AnnouncementChangeValue) =>
    JSON.stringify(
      Object.entries(value).filter(
        (entry) => !RECORD_FIELDS.has(entry[0]) && !allowed.has(entry[0]),
      ),
    )
  return content(a) === content(b)
}

function commandOf(snapshot: AnnouncementSnapshot): Readonly<AnnouncementChangeValue> {
  const command = omitKeys(snapshot, ["status", "published_on", "content_revision", "recipients"])
  return command
}
type AnnouncementTransition = {
  type: "withdrawn" | "published" | "drafted" | "revised" | "amended"
}

type Props = Readonly<{
  id: string
  baseRevision: number
  title: string
  body: string
  audience: AnnouncementAudience
  endsOn: string
  requiresAcknowledgment: boolean
  change: AnnouncementTransition
  status: "withdrawn" | "draft" | "published"
  publishedOn: string | null
  contentRevision: number | null
  recipients: AnnouncementRecipient[] | null
  reason: string | undefined
  notification: "published" | "amended" | null
}>

/**
 * 告知の版。下書きは何度でも直せ、掲載した日の在籍と所属で決めた対象者を版に固定する。掲載した後の
 * 訂正は題名、本文、終了日だけを変え、題名か本文を変えると確認の対象の版が新しくなる。取り下げた告知には
 * 版を足せない。
 */
export class AnnouncementEntity {
  readonly id
  readonly baseRevision
  readonly title
  readonly body
  readonly audience
  readonly endsOn
  readonly requiresAcknowledgment
  readonly change
  readonly status
  readonly publishedOn
  readonly contentRevision
  readonly recipients
  readonly reason
  readonly notification

  private constructor(props: Props) {
    this.id = props.id
    this.baseRevision = props.baseRevision
    this.title = props.title
    this.body = props.body
    this.audience = props.audience
    this.endsOn = props.endsOn
    this.requiresAcknowledgment = props.requiresAcknowledgment
    this.change = props.change
    this.status = props.status
    this.publishedOn = props.publishedOn
    this.contentRevision = props.contentRevision
    this.recipients = props.recipients
    this.reason = props.reason
    this.notification = props.notification
    Object.freeze(this)
  }
  /** 掲載時は全対象者、本文の訂正時は過去の版を確認済みの対象者に通知する。 */
  publication(acknowledged: readonly { employee_id: string }[]) {
    if (this.notification === null || this.recipients === null) {
      return null
    }

    const accounts = new Map(
      this.recipients.map((recipient) => [recipient.employee_id, recipient.account_id]),
    )

    const employees =
      this.notification === "published"
        ? [...accounts.keys()]
        : [...new Set(acknowledged.map((item) => item.employee_id))]

    return {
      kind: this.notification,
      announcementId: this.id,
      publicationKey: `${this.id}:${this.baseRevision + 1}`,
      title: this.title,
      accountIds: employees.flatMap((employeeId) => accounts.get(employeeId) ?? []),
    }
  }

  private static fromVersion(
    fields: AnnouncementSnapshot,
    notification: "published" | "amended" | null,
  ) {
    const version = snapshotSchema.parse(fields)

    return new AnnouncementEntity({
      id: version.id,
      baseRevision: version.expected_revision,
      title: version.title,
      body: version.body,
      audience: version.audience,
      endsOn: version.ends_on,
      requiresAcknowledgment: version.requires_acknowledgment,
      change: version.change,
      status: version.status,
      publishedOn: version.published_on,
      contentRevision: version.content_revision,
      recipients: version.recipients,
      reason: version.reason,
      notification,
    })
  }

  /** 前の版に照らして告知を変える。`recipients` は掲載するときだけ合成側が解決して渡す。 */
  static change(
    previous: AnnouncementSnapshot | null,
    input: AnnouncementChangeValue,
    context: Readonly<{ today: string; recipients: readonly AnnouncementRecipient[] | null }>,
  ): AnnouncementEntity | ApplicationError {
    const next = new AnnouncementChangeValue(input)
    const revision = next.expected_revision + 1

    if ((previous?.expected_revision ?? -1) + 1 !== next.expected_revision) {
      return new ConflictError("announcement_revision_conflict")
    }

    if (previous?.status === "withdrawn") {
      return new ConflictError("announcement_withdrawn")
    }

    if (previous && previous.id !== next.id) {
      return new ConflictError("invalid_announcement_transition")
    }

    const type = next.change.type

    if (!previous) {
      return type === "drafted"
        ? AnnouncementEntity.fromVersion(AnnouncementEntity.draft(next), null)
        : new ConflictError("invalid_announcement_transition")
    }

    const before = commandOf(previous)
    // 理由は版ごとに書くので、取り下げの版に前の版の理由を引き継がない。
    const kept = omitKeys(previous, ["reason"])

    if (type === "withdrawn") {
      return sameContent(before, next)
        ? AnnouncementEntity.fromVersion(
            {
              ...kept,
              id: next.id,
              expected_revision: next.expected_revision,
              title: next.title,
              body: next.body,
              audience: next.audience,
              ends_on: next.ends_on,
              requires_acknowledgment: next.requires_acknowledgment,
              change: next.change,
              ...(next.reason === undefined ? {} : { reason: next.reason }),
              status: "withdrawn",
            },
            null,
          )
        : new ConflictError("invalid_announcement_transition")
    }

    if (previous.status === "draft") {
      if (type === "revised") {
        return AnnouncementEntity.fromVersion(AnnouncementEntity.draft(next), null)
      }

      if (type !== "published" || !context.recipients?.length) {
        return new ConflictError("invalid_announcement_transition")
      }

      if (next.ends_on < context.today) {
        return new ConflictError("announcement_ended")
      }

      return AnnouncementEntity.fromVersion(
        {
          id: next.id,
          expected_revision: next.expected_revision,
          title: next.title,
          body: next.body,
          audience: next.audience,
          ends_on: next.ends_on,
          requires_acknowledgment: next.requires_acknowledgment,
          change: next.change,
          ...(next.reason === undefined ? {} : { reason: next.reason }),
          status: "published",
          published_on: context.today,
          content_revision: revision,
          recipients: [...context.recipients],
        },
        "published",
      )
    }

    if (type !== "amended" || !sameContent(before, next, AMENDABLE) || sameContent(before, next)) {
      return new ConflictError("invalid_announcement_transition")
    }

    if (next.ends_on < context.today || next.ends_on < (previous.published_on ?? "")) {
      return new ConflictError("announcement_ended")
    }

    const rewritten = before.title !== next.title || before.body !== next.body

    return AnnouncementEntity.fromVersion(
      {
        id: next.id,
        expected_revision: next.expected_revision,
        title: next.title,
        body: next.body,
        audience: next.audience,
        ends_on: next.ends_on,
        requires_acknowledgment: next.requires_acknowledgment,
        change: next.change,
        ...(next.reason === undefined ? {} : { reason: next.reason }),
        status: "published",
        published_on: previous.published_on,
        content_revision: rewritten ? revision : previous.content_revision,
        recipients: previous.recipients,
      },
      rewritten ? "amended" : null,
    )
  }

  private static draft(command: AnnouncementChangeValue): AnnouncementSnapshot {
    return snapshotSchema.parse({
      id: command.id,
      expected_revision: command.expected_revision,
      title: command.title,
      body: command.body,
      audience: command.audience,
      ends_on: command.ends_on,
      requires_acknowledgment: command.requires_acknowledgment,
      change: command.change,
      ...(command.reason === undefined ? {} : { reason: command.reason }),
      status: "draft",
      published_on: null,
      content_revision: null,
      recipients: null,
    })
  }
}
