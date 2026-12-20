import { minutesRequireSignatures } from "@open-base/core/governance/resolution/domain/resolution-command"
import { meetingRetention } from "@open-base/core/governance/resolution/domain/values/keep-until.value"
import { unsignedSigners } from "@open-base/core/governance/resolution/domain/values/minutes-signatures.value"
import type { MeetingRepository } from "@open-base/core/governance/resolution/infrastructure/repositories/meeting.repository"
import type { MeetingResolutionRepository } from "@open-base/core/governance/resolution/infrastructure/repositories/meeting-resolution.repository"
import type { MinutesRepository } from "@open-base/core/governance/resolution/infrastructure/repositories/minutes.repository"
import type { MinutesSignatureRepository } from "@open-base/core/governance/resolution/infrastructure/repositories/minutes-signature.repository"

type Context = Readonly<{
  meetings: Pick<MeetingRepository, "list">
  resolutions: Pick<MeetingResolutionRepository, "history">
  minutes: Pick<MinutesRepository, "history">
  signatures: Pick<MinutesSignatureRepository, "readFor">
}>

/**
 * 一つの会議のすべての版、議題ごとの決議の版、議事録の版、署名の記録を読む。開催した会議には議事録を備え置く最後の日を
 * 示し、取締役会か監査役会の議事録の最新の版が下書きなら、検証の済んだ署名がまだ無い取締役と監査役を示す。記録が無ければ null。
 * 読んだ識別子と版を監査に残す。
 */
export async function readMeeting(c: Context, id: string) {
  const revisions = await c.meetings.list({ id, history: true, offset: 0, limit: 100 })
  const meeting = revisions[0]
  if (!meeting) return null
  const [resolutions, minutes, signatures] = await Promise.all([
    c.resolutions.history(id),
    c.minutes.history(id),
    c.signatures.readFor(id, true),
  ])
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
    retention: meeting.status === "held" ? meetingRetention(meeting.body, meeting.held_on) : [],
    unsigned_signers:
      current?.status === "draft" && signed && minutesRequireSignatures(signed.body)
        ? unsignedSigners(signed, current.revision, signatures)
        : [],
  }
}
