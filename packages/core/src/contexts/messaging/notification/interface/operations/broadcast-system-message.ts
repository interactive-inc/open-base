import { isAbortedByGuard } from "@open-base/core/lib/database/is-aborted-by-guard"
import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import type { RevisionAccess } from "@open-base/core/lib/d1/revision-access"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { ConflictError, UnavailableError, ValidationError } from "@open-base/core/lib/errors"
import { NotificationMessageEntity } from "@open-base/core/messaging/notification/domain/entities/notification-message.entity"
import { BroadcastAudienceValue } from "@open-base/core/messaging/notification/domain/values/broadcast-audience.value"
import { NotificationMessageRepository } from "@open-base/core/messaging/notification/infrastructure/repositories/notification-message.repository"

type Props = Readonly<{
  audience: "all" | "humans" | "agents"
  title: string
  body: string
  idempotencyKey: string
  /** 初回だけ、配信を許した人と、有効なアカウントとその時点の所有者を読む。 */
  readDirectory: () => Promise<
    Readonly<{
      /** 読んだ名簿・所有者に変更があれば broadcast_audience_changed で保存を止める文。 */
      guard: RevisionAccess["guards"][number]
      eligibleHumanIds: ReadonlySet<string | null>
      activeAccounts: readonly Readonly<{ id: string; kind: string; owner: string | null }>[]
    }>
  >
}>

/** 送り主ごとに初回の宛先を固定する。同時に届いた再送でも、新着の合図は保存した側だけが出す。 */
export class BroadcastSystemMessage {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const sender = this.c.var.revisions.access.accountId
    const publicationKey = "message:broadcast:" + sender + ":" + props.idempotencyKey
    const repository = new NotificationMessageRepository(this.c)
    const kind = "system:message"
    const source = "message:broadcast"

    const readSaved = () =>
      repository
        .findBroadcast(publicationKey)
        .catch(
          (cause: unknown) =>
            new UnavailableError("broadcast_message_unavailable", undefined, { cause }),
        )

    let saved = await readSaved()

    if (!saved) {
      const directory = await props.readDirectory()

      const recipients = new BroadcastAudienceValue({ audience: props.audience }).recipients(
        directory,
      )

      if (!recipients.length) {
        // 最初の照会と名簿の取得の間に、別の要求が同じ配信を確定した場合。
        saved = await readSaved()

        if (!saved) {
          return new ValidationError("empty_audience")
        }
      } else {
        const message = NotificationMessageEntity.create(
          {
            kind,
            title: props.title,
            body: props.body,
            recipientAccountIds: recipients,
            source: { type: source, id: props.audience },
            sender: { accountId: sender, label: null },
            publicationKey,
            createdAt: this.c.var.revisions.access.now,
          },
          this.c.var.uuid,
        )

        if (message instanceof Error) {
          return message
        }

        const access = this.c.var.revisions.access

        const guarded = withRevisionAccess(this.c, {
          ...access,
          guards: [...access.guards, directory.guard],
        })

        const published = await new NotificationMessageRepository(guarded).save(message)

        if (published instanceof Error) {
          if (!isAbortedByGuard(published, "broadcast_audience_changed", "causes")) {
            return published
          }
        } else if (published.id === message.id) {
          return {
            id: published.id,
            count: published.recipients.length,
            notify: published.recipients.map((row) => row.accountId),
          }
        }

        // 同じ鍵で別の要求が先に保存した。先に確定した本文と範囲で再送を判定する。
        saved = await readSaved()

        if (!saved && published instanceof Error) {
          return new ConflictError("broadcast_audience_changed", undefined, { cause: published })
        }
      }
    }

    if (saved instanceof Error) {
      return saved
    }

    if (!saved) {
      return new UnavailableError("broadcast_message_unavailable")
    }

    if (
      saved.sender !== sender ||
      saved.kind !== kind ||
      saved.source !== source ||
      saved.title !== props.title ||
      saved.body !== props.body ||
      saved.audience !== props.audience
    ) {
      return new ConflictError("idempotency_conflict")
    }

    return { id: saved.id, count: saved.count, notify: [] as string[] }
  }
}
