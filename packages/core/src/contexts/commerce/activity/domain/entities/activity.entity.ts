import { ConflictError, NotFoundError, UnprocessableError } from "@open-base/core/lib/errors"
import type { ActivityChangeValue } from "@open-base/core/commerce/activity/domain/values/activity-change.value"

type Props = Readonly<{ version: ActivityChangeValue }>

/** 活動の今の形。前の形は残さない。予定、済み、取りやめは、どの向きにも直せる。 */
export class ActivityEntity {
  readonly version

  constructor(props: Props) {
    this.version = props.version
    Object.freeze(this)
  }

  /** 新しい活動。直す依頼なのに活動が無ければ、消した後とみなす。 */
  static open(command: ActivityChangeValue, today: string) {
    return command.expected_revision === 0
      ? ActivityEntity.accept(command, today)
      : new NotFoundError("activity_not_found")
  }

  /** 済みの活動の日は、した日なので、今日より後にできない。 */
  private static accept(command: ActivityChangeValue, today: string) {
    return command.status === "done" && command.activity_on > today
      ? new UnprocessableError("activity_done_after_today")
      : new ActivityEntity({ version: command })
  }

  get id() {
    return this.version.id
  }

  get revision() {
    return this.version.revision
  }

  /** 全ての項目を入れ替えた活動。読んだ番号が今の番号でなければ、ほかの人が先に直している。 */
  change(command: ActivityChangeValue, today: string) {
    return command.expected_revision === this.revision
      ? ActivityEntity.accept(command, today)
      : new ConflictError("activity_revision_conflict")
  }
}
