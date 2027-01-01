import { MeetingRepository } from "@open-base/core/governance/resolution/infrastructure/repositories/meeting.repository"
import { MeetingResolutionRepository } from "@open-base/core/governance/resolution/infrastructure/repositories/meeting-resolution.repository"
import { MinutesRepository } from "@open-base/core/governance/resolution/infrastructure/repositories/minutes.repository"
import { MinutesSignatureRepository } from "@open-base/core/governance/resolution/infrastructure/repositories/minutes-signature.repository"
import type { Context } from "@open-base/core/lib/database/execution-context"

type Props = Readonly<{ id: string }>

/**
 * 一つの会議のすべての版、議題ごとの決議の版、議事録の版、署名の記録を読む。開催した会議には議事録を備え置く最後の日を
 * 示し、取締役会か監査役会の議事録の最新の版が下書きなら、検証の済んだ署名がまだ無い取締役と監査役を示す。記録が無ければ null。
 * 読んだ識別子と版を監査に残す。
 */
export class ReadMeeting {
  private readonly meetingsRepository
  private readonly resolutionsRepository
  private readonly minutesRepository
  private readonly signaturesRepository

  constructor(c: Context) {
    this.meetingsRepository = new MeetingRepository(c)
    this.resolutionsRepository = new MeetingResolutionRepository(c)
    this.minutesRepository = new MinutesRepository(c)
    this.signaturesRepository = new MinutesSignatureRepository(c)
    Object.freeze(this)
  }

  async execute(props: Props) {
    const versions = await this.meetingsRepository.history(props.id)
    const latest = versions[0]

    if (!latest) {
      return null
    }

    const results = await Promise.all([
      this.resolutionsRepository.history(props.id),
      this.minutesRepository.history(props.id),
      this.signaturesRepository.history(props.id),
    ])

    const meetings = new Map(versions.map((version) => [version.meeting.revision, version.meeting]))
    const current = results[1][0]

    const signed =
      current?.status === "draft"
        ? versions.find((version) => version.meeting.revision === current.meeting_revision)
        : undefined

    return {
      meeting: latest.record,
      revisions: versions.map((version) => version.record),
      resolutions:
        latest.meeting.version.body === "audit_board"
          ? results[0].map((row) => ({
              ...row,
              audit_board_tally:
                meetings.get(row.meeting_revision)?.auditBoardTally(row.votes) ?? null,
            }))
          : results[0],
      minutes: results[1],
      signatures: results[2].map((item) => item.record),
      retention: latest.meeting.retention,
      unsigned_signers:
        current && signed
          ? signed.meeting.unsignedSigners(
              current.revision,
              results[2].map((item) => item.signature),
            )
          : [],
    }
  }
}
