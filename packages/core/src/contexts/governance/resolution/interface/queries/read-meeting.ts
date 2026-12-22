import { MeetingRepository } from "@open-base/core/governance/resolution/infrastructure/repositories/meeting.repository"
import { MeetingResolutionRepository } from "@open-base/core/governance/resolution/infrastructure/repositories/meeting-resolution.repository"
import { MinutesRepository } from "@open-base/core/governance/resolution/infrastructure/repositories/minutes.repository"
import { MinutesSignatureRepository } from "@open-base/core/governance/resolution/infrastructure/repositories/minutes-signature.repository"
import { meetingBodyRules } from "@open-base/core/governance/resolution/lib/meeting-body-rules"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { keepUntilRules } from "@open-base/core/governance/resolution/lib/keep-until-rules"
import { minutesSignaturesRules } from "@open-base/core/governance/resolution/lib/minutes-signatures-rules"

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
    const revisions = await this.meetingsRepository.list({
      id: props.id,
      history: true,
      offset: 0,
      limit: 100,
    })

    const meeting = revisions[0]

    if (!meeting) {
      return null
    }

    const results = await Promise.all([
      this.resolutionsRepository.history(props.id),
      this.minutesRepository.history(props.id),
      this.signaturesRepository.readFor(props.id, true),
    ])

    const resolutions = results[0]
    const minutes = results[1]
    const signatures = results[2]
    const current = minutes[0] ?? null

    const signed = current
      ? revisions.find((revision) => revision.revision === current.meeting_revision)
      : undefined

    return {
      meeting,
      revisions,
      resolutions,
      minutes,
      signatures,
      retention:
        meeting.status === "held"
          ? keepUntilRules.meetingRetention(meeting.body, meeting.held_on)
          : [],
      unsigned_signers:
        current?.status === "draft" &&
        signed &&
        meetingBodyRules.minutesRequireSignatures(signed.body)
          ? minutesSignaturesRules.unsignedSigners(signed, current.revision, signatures)
          : [],
    }
  }
}
