import {
  committeeMeetingSchema,
  type CommitteeMeeting,
} from "@open-base/core/safety/committee/domain/committee-command"
import { CommitteeMeetingEntity } from "@open-base/core/safety/committee/domain/entities/committee-meeting.entity"
import type { CommitteeRepository } from "@open-base/core/safety/committee/infrastructure/repositories/committee.repository"
import type { CommitteeMeetingRepository } from "@open-base/core/safety/committee/infrastructure/repositories/committee-meeting.repository"

type Context = Readonly<{
  committees: Pick<CommitteeRepository, "readState" | "requireRevision">
  meetings: Pick<CommitteeMeetingRepository, "load" | "requireRevision" | "save">
}>

/**
 * 委員会の開催の記録の版を一つ足す。同じ冪等キーの再送は保存済みの版を返し、内容が違えば拒否する。出席した人は読んだ
 * 委員会の版の委員に限り、読んだ委員会の版と開催の記録の版が保存の時にも最新であることを同じバッチで確かめる。
 */
export async function saveCommitteeMeeting(
  c: Context,
  input: CommitteeMeeting,
  key: string,
  context: Readonly<{ today: string }>,
) {
  const command = committeeMeetingSchema.parse(input)
  const { replay, state } = await c.meetings.load(command.id, key)
  if (replay)
    return JSON.stringify(replay.snapshot) === JSON.stringify(command)
      ? { id: command.id, revision: replay.revision }
      : "idempotency_key_reused"
  if ((state?.revision ?? 0) !== command.expected_revision) return "catalog_write_conflict"
  const committee = await c.committees.readState(command.committee_id)
  const meeting = CommitteeMeetingEntity.change(state?.meeting ?? null, command, {
    today: context.today,
    committee: committee?.committee ?? null,
  })
  if (typeof meeting === "string") return meeting
  const references: D1PreparedStatement[] = []
  if (committee)
    references.push(c.committees.requireRevision(command.committee_id, committee.revision))
  if (state) references.push(c.meetings.requireRevision(command.id, state.revision))
  return c.meetings.save(meeting, key, references)
}
