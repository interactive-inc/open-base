import {
  minutesSignatureCommandSchema,
  type MinutesSignatureCommand,
} from "@open-base/core/governance/resolution/domain/resolution-command"
import { MinutesSignatureEntity } from "@open-base/core/governance/resolution/domain/entities/minutes-signature.entity"
import type { MeetingRepository } from "@open-base/core/governance/resolution/infrastructure/repositories/meeting.repository"
import type { MinutesRepository } from "@open-base/core/governance/resolution/infrastructure/repositories/minutes.repository"
import type { MinutesSignatureRepository } from "@open-base/core/governance/resolution/infrastructure/repositories/minutes-signature.repository"

type Context = Readonly<{
  signatures: Pick<MinutesSignatureRepository, "load" | "save">
  minutes: Pick<MinutesRepository, "readLatest">
  meetings: Pick<MeetingRepository, "readRevision">
}>

/**
 * 議事録の署名の記録を一件足す。同じ冪等キーの再送は記録済みの署名を返し、内容が違えば拒否する。同じ識別子の記録は足さ
 * ない。議事録の最新の版が下書きで、その版が指す会議に出席した取締役か監査役の署名だけを記録する。署名も検証もせず、外で
 * 検証した結果を受け取ったまま残す。
 */
export async function recordMinutesSignature(
  c: Context,
  input: MinutesSignatureCommand,
  key: string,
  preparation: Readonly<{ now: Date }>,
) {
  const command = minutesSignatureCommandSchema.parse(input)
  const { replay, existing } = await c.signatures.load(command.id, key)
  if (replay)
    return JSON.stringify(replay.snapshot) === JSON.stringify(command)
      ? { id: command.id, revision: replay.revision }
      : "idempotency_key_reused"
  if (existing) return "resolution_signature_exists"
  const minutes = await c.minutes.readLatest(command.meeting_id)
  const meeting = minutes
    ? await c.meetings.readRevision(command.meeting_id, minutes.snapshot.meeting_revision)
    : null
  const signature = MinutesSignatureEntity.record(command, {
    minutes,
    meeting,
    now: preparation.now,
  })
  if (typeof signature === "string") return signature
  return c.signatures.save(signature, key)
}
