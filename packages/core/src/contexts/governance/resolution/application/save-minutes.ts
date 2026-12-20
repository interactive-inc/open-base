import {
  minutesCommandSchema,
  type MinutesCommand,
} from "@open-base/core/governance/resolution/domain/resolution-command"
import {
  MinutesEntity,
  minutesCommandOf,
} from "@open-base/core/governance/resolution/domain/entities/minutes.entity"
import type { MeetingRepository } from "@open-base/core/governance/resolution/infrastructure/repositories/meeting.repository"
import type { MeetingResolutionRepository } from "@open-base/core/governance/resolution/infrastructure/repositories/meeting-resolution.repository"
import type { MinutesRepository } from "@open-base/core/governance/resolution/infrastructure/repositories/minutes.repository"
import type { MinutesSignatureRepository } from "@open-base/core/governance/resolution/infrastructure/repositories/minutes-signature.repository"

type Context = Readonly<{
  minutes: Pick<MinutesRepository, "load" | "save">
  meetings: Pick<MeetingRepository, "readLatest">
  resolutions: Pick<MeetingResolutionRepository, "readLatestFor">
  signatures: Pick<MinutesSignatureRepository, "readFor">
}>

/**
 * 議事録の版を一つ足す。同じ冪等キーの再送は保存済みの版を返し、内容が違えば拒否する。会議の最新の版、議題ごとの決議の
 * 最新の版、署名の記録を読み、下書きか確定か訂正かを確かめる。確定は人の本人に限る。確定の条件はtriggerも保存の時に
 * 確かめる。
 */
export async function saveMinutes(
  c: Context,
  input: MinutesCommand,
  key: string,
  preparation: Readonly<{ decidedByHuman: boolean }>,
) {
  const command = minutesCommandSchema.parse(input)
  const { replay, latest } = await c.minutes.load(command.meeting_id, key)
  if (replay)
    return JSON.stringify(minutesCommandOf(replay.snapshot)) === JSON.stringify(command)
      ? { id: command.meeting_id, revision: replay.revision }
      : "idempotency_key_reused"
  const [meeting, resolutions, signatures] = await Promise.all([
    c.meetings.readLatest(command.meeting_id),
    c.resolutions.readLatestFor(command.meeting_id),
    command.status === "confirmed" ? c.signatures.readFor(command.meeting_id) : [],
  ])
  const minutes = MinutesEntity.change(latest, command, {
    meeting,
    resolutions: resolutions.map((resolution) => ({
      agenda_item_id: resolution.snapshot.agenda_item_id,
      revision: resolution.revision,
    })),
    signatures,
    decidedByHuman: preparation.decidedByHuman,
  })
  if (typeof minutes === "string") return minutes
  return c.minutes.save(minutes, key)
}
