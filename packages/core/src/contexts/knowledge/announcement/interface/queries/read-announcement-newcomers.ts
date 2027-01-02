import type { Context } from "@open-base/core/lib/database/execution-context"
import { ApplicationError, ConflictError } from "@open-base/core/lib/errors"
import type { AnnouncementEntity } from "@open-base/core/knowledge/announcement/domain/entities/announcement.entity"
import { AnnouncementAudienceAdapter } from "@open-base/core/knowledge/announcement/infrastructure/adapters/announcement-audience.adapter"

type Props = Readonly<{ announcement: AnnouncementEntity; today: string }>

/** 掲載した時の対象者を変えず、同じ条件で今日選ばれる人との差だけを読む。 */
export class ReadAnnouncementNewcomers {
  constructor(private readonly c: Context) {}

  async execute(props: Props) {
    if (!props.announcement.recipients || props.announcement.status !== "published") {
      return new ConflictError("announcement_not_published")
    }

    if (props.announcement.version.audience.type === "employees") {
      return []
    }

    const directory = new AnnouncementAudienceAdapter(this.c)
    const current = await directory.resolve(props.announcement.version.audience, props.today)

    if (current instanceof ApplicationError) {
      return current.code === "announcement_audience_empty" ? [] : current
    }

    const original = new Set(
      props.announcement.recipients.map((recipient) => recipient.employee_id),
    )

    return current.map((recipient) => recipient.employee_id).filter((id) => !original.has(id))
  }
}
