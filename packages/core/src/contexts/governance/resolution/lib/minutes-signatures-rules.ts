import { type MinutesForm } from "@open-base/core/governance/resolution/domain/values/minutes-change.value"
import { type StoredMeetingCommand } from "@open-base/core/governance/resolution/lib/stored-meeting-rules"
import { meetingBodyRules } from "@open-base/core/governance/resolution/lib/meeting-body-rules"

/** 記録した署名。保存した順に並べる。 */
export type StoredMinutesSignature = Readonly<{
  id: string
  meeting_id: string
  minutes_revision: number
  attendee_id: string
  method: "signature" | "name_and_seal" | "electronic_signature"
  verification: {
    attachment_id: string
    sha256: string
    outcome: "verified" | "failed"
    verifier: string
    verified_at: string
  }
  note: string | null
}>

/** 議事録の形で使える署名の方法。電磁的記録は電子署名（施行規則225条）、書面は署名か記名押印（会社法369条3項）。 */
function signatureMethodFits(form: MinutesForm, method: StoredMinutesSignature["method"]) {
  return form === "electronic"
    ? method === "electronic_signature"
    : method !== "electronic_signature"
}

/**
 * 署名を求める出席者。会議に出席した取締役と監査役（会社法369条3項）。監査役会では出席者に取締役の任期はいないので、
 * 出席した監査役になる（393条2項）。会計参与は出席しても署名しない。
 */
function signerIds(meeting: Pick<StoredMeetingCommand, "attendees">) {
  return meeting.attendees
    .filter((attendee) =>
      (meetingBodyRules.SIGNER_KINDS as readonly string[]).includes(attendee.kind),
    )
    .map((attendee) => attendee.id)
}

/**
 * 議事録のある版について、検証の済んだ署名がまだ無い取締役と監査役。同じ人の署名は後に記録したものが前のものに代わる
 * ので、後の記録の検証が失敗なら署名が無いものとして扱う。
 */
function unsignedSigners(
  meeting: Pick<StoredMeetingCommand, "attendees">,
  minutesRevision: number,
  signatures: ReadonlyArray<StoredMinutesSignature>,
) {
  const latest = new Map<string, StoredMinutesSignature>()
  for (const signature of signatures) {
    if (signature.minutes_revision === minutesRevision) {
      latest.set(signature.attendee_id, signature)
    }
  }
  return signerIds(meeting).filter(
    (attendeeId) => latest.get(attendeeId)?.verification.outcome !== "verified",
  )
}
export const minutesSignaturesRules = Object.freeze({
  signatureMethodFits,
  signerIds,
  unsignedSigners,
})
