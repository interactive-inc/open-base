import {
  meetingResolutionCommandSchema,
  type MeetingResolutionCommand,
} from "@open-base/core/governance/resolution/domain/resolution-command"
import {
  MeetingResolutionEntity,
  meetingResolutionCommandOf,
} from "@open-base/core/governance/resolution/domain/entities/meeting-resolution.entity"
import type { MeetingRepository } from "@open-base/core/governance/resolution/infrastructure/repositories/meeting.repository"
import type { MeetingResolutionRepository } from "@open-base/core/governance/resolution/infrastructure/repositories/meeting-resolution.repository"
import type { MinutesRepository } from "@open-base/core/governance/resolution/infrastructure/repositories/minutes.repository"

type Context = Readonly<{
  meetings: Pick<MeetingRepository, "readLatest">
  resolutions: Pick<MeetingResolutionRepository, "load" | "save">
  minutes: Pick<MinutesRepository, "readLatest">
}>

/**
 * 議題ごとの決議の結果の版を一つ足す。同じ冪等キーの再送は保存済みの版を返し、内容が違えば拒否する。開催した会議の最新の
 * 版を読んで議題と結果の種類を確かめ、議事録が確定している間は記録しない。記録は人の本人に限る。会議の版と議事録の状態は
 * triggerも保存の時に確かめる。
 */
export async function recordMeetingResolution(
  c: Context,
  input: MeetingResolutionCommand,
  key: string,
  preparation: Readonly<{ decidedByHuman: boolean }>,
) {
  const command = meetingResolutionCommandSchema.parse(input)
  const { replay, latest } = await c.resolutions.load(command.agenda_item_id, key)
  if (replay)
    return JSON.stringify(meetingResolutionCommandOf(replay.snapshot)) === JSON.stringify(command)
      ? { id: command.agenda_item_id, revision: replay.revision }
      : "idempotency_key_reused"
  const [meeting, minutes] = await Promise.all([
    c.meetings.readLatest(command.meeting_id),
    c.minutes.readLatest(command.meeting_id),
  ])
  const resolution = MeetingResolutionEntity.change(latest, command, {
    meeting,
    minutesConfirmed: minutes?.snapshot.status === "confirmed",
    decidedByHuman: preparation.decidedByHuman,
  })
  if (typeof resolution === "string") return resolution
  return c.resolutions.save(resolution, key)
}
