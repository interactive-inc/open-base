import { ApplicationError, ConflictError, NotFoundError } from "@open-base/core/lib/errors"
import type { MeetingRepository } from "@open-base/core/talent/meeting/infrastructure/repositories/meeting.repository"
import { RevisionToDelete } from "@open-base/core/lib/validation/revision-to-delete"
import type { Context } from "@open-base/core/lib/database/execution-context"

type Deps = Readonly<{
  meetingRepository: MeetingRepository
}>

type Props = Readonly<{ id: string; expected_revision: number }>

/**
 * 面談を全ての版ごと消す。面談は危険度の低い記録なので、取り消した面談も、誤って作った面談も消せる。消せるのは作成した
 * 人だけで、相手と他の人には無い面談として扱う。読んだ最新の版を前提にする。再送は無い面談として返す。
 */
export class DeleteMeeting {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const result = await this.deps.meetingRepository.delete(new RevisionToDelete(props))

    if (result instanceof ApplicationError && result.code === "catalog_record_unavailable") {
      return new NotFoundError("meeting_unavailable", undefined, { cause: result })
    }

    if (result instanceof ApplicationError) {
      return new ConflictError("stale_meeting_revision", undefined, { cause: result })
    }

    return result
  }
}
