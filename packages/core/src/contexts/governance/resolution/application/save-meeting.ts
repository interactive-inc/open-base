import {
  meetingCommandSchema,
  type MeetingCommand,
} from "@open-base/core/governance/resolution/domain/resolution-command"
import {
  meetingReferences,
  type ResolutionFreeze,
} from "@open-base/core/governance/resolution/domain/resolution-references"
import {
  MeetingEntity,
  meetingCommandOf,
} from "@open-base/core/governance/resolution/domain/entities/meeting.entity"
import type { MeetingRepository } from "@open-base/core/governance/resolution/infrastructure/repositories/meeting.repository"

type Context = Readonly<{ meetings: Pick<MeetingRepository, "load" | "save"> }>

export type MeetingPreparation = Readonly<{ today: string; freeze: ResolutionFreeze }>

/**
 * 会議の版を一つ足す。同じ冪等キーの再送は保存済みの版を返し、内容が違えば拒否する。出席する取締役と監査役はCompanyの
 * 役職の任期、株主は株主名簿の記載を、会議の日の版で合成側が固定する。版の競合は保存の側で後の方を取り消す。
 */
export async function saveMeeting(
  c: Context,
  input: MeetingCommand,
  key: string,
  preparation: MeetingPreparation,
) {
  const command = meetingCommandSchema.parse(input)
  const { replay, latest } = await c.meetings.load(command.id, key)
  if (replay)
    return JSON.stringify(meetingCommandOf(replay.snapshot)) === JSON.stringify(command)
      ? { id: command.id, revision: replay.revision }
      : "idempotency_key_reused"
  const prepared = await preparation.freeze(meetingReferences(command), command.held_on)
  if (typeof prepared === "string") return prepared
  const meeting = MeetingEntity.change(latest, command, {
    today: preparation.today,
    frozen: prepared.frozen,
  })
  if (typeof meeting === "string") return meeting
  return c.meetings.save(meeting, key, prepared.statements)
}
