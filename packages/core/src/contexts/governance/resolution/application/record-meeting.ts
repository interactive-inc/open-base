import { ApplicationError, ConflictError } from "@open-base/core/lib/errors"
import type { ResolutionOfficerAdapter } from "@open-base/core/governance/resolution/infrastructure/adapters/resolution-officer.adapter"
import type { MeetingRepository } from "@open-base/core/governance/resolution/infrastructure/repositories/meeting.repository"
import { sameJson } from "@open-base/core/lib/utils"
import { MeetingChangeValue } from "@open-base/core/governance/resolution/domain/values/meeting-change.value"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { FrozenReferencesValue } from "@open-base/core/governance/resolution/domain/values/frozen-references.value"
import { MeetingEntity } from "@open-base/core/governance/resolution/domain/entities/meeting.entity"

type Deps = Readonly<{
  officerAdapter: ResolutionOfficerAdapter
  meetingsRepository: MeetingRepository
}>

type Props = Readonly<{
  id: string
  expected_revision: number
  body: "shareholders" | "board" | "audit_board"
  title: string
  held_on: string
  opened_at: string
  closed_at: string | null
  place: string | null
  online_method: string | null
  chair_attendee_id: string | null
  attendees: (
    | {
        id: string
        kind: "director"
        officer_id: string
        method: "other" | "phone" | "in_person" | "online" | "proxy"
      }
    | {
        id: string
        kind: "auditor"
        officer_id: string
        method: "other" | "phone" | "in_person" | "online" | "proxy"
      }
    | {
        id: string
        kind: "accounting_advisor"
        officer_id: string
        member_name: string | null
        method: "other" | "phone" | "in_person" | "online" | "proxy"
      }
    | {
        id: string
        kind: "shareholder"
        shareholder_id: string
        method: "other" | "phone" | "in_person" | "online" | "proxy"
        proxy_name: string | null
      }
    | {
        id: string
        kind: "other"
        name: string
        capacity: string
        method: "other" | "phone" | "in_person" | "online" | "proxy"
      }
  )[]
  agenda: {
    id: string
    number: number
    title: string
    kind: "report" | "resolution"
    proposer: string | null
  }[]
  status: "cancelled" | "scheduled" | "held"
  reason: string
  key: string
  today: string
  /** 指した株主ごとの、会議の日に有効な記載の版。記載の無い株主は含めない。 */
  shareholderRevisions: ReadonlyMap<string, number>
}>

/**
 * 会議の版を一つ足す。同じ冪等キーの再送は保存済みの版を返し、内容が違えば拒否する。出席する取締役と監査役はCompanyの
 * 役職の任期、株主は株主名簿の記載を、会議の日の版で固定する。版の競合は保存の側で後の方を取り消す。
 */
export class RecordMeeting {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const command = new MeetingChangeValue({
      id: props.id,
      expected_revision: props.expected_revision,
      body: props.body,
      title: props.title,
      held_on: props.held_on,
      opened_at: props.opened_at,
      closed_at: props.closed_at,
      place: props.place,
      online_method: props.online_method,
      chair_attendee_id: props.chair_attendee_id,
      attendees: props.attendees,
      agenda: props.agenda,
      status: props.status,
      reason: props.reason,
    })

    const loaded = await this.deps.meetingsRepository.load(props.id, props.key)

    if (loaded.replay) {
      return sameJson(loaded.replay.version, command)
        ? { id: loaded.replay.id, revision: loaded.replay.revision }
        : new ConflictError("idempotency_key_reused")
    }

    const directory =
      command.body === "audit_board" && command.references.officers.length > 0
        ? await this.deps.officerAdapter.freezeAuditBoard(command.references, props.held_on)
        : await this.deps.officerAdapter.freeze(command.references, props.held_on)

    if (directory instanceof ApplicationError) {
      return directory
    }

    const shareholders = command.references.freezeShareholders(props.shareholderRevisions)

    if (shareholders instanceof ApplicationError) {
      return shareholders
    }

    const context = {
      today: props.today,
      frozen: new FrozenReferencesValue({
        ...(Array.isArray(directory) ? { officers: directory } : directory),
        shareholders,
      }),
    }

    const meeting = loaded.latest
      ? loaded.latest.change(command, context)
      : MeetingEntity.open(command, context)

    if (meeting instanceof ApplicationError) {
      return meeting
    }

    return this.deps.meetingsRepository.save(meeting, props.key)
  }
}
