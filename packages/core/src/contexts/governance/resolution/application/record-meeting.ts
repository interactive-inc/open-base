import { ApplicationError, ConflictError } from "@open-base/core/lib/errors"
import type { ResolutionOfficerAdapter } from "@open-base/core/governance/resolution/infrastructure/adapters/resolution-officer.adapter"
import type { MeetingRepository } from "@open-base/core/governance/resolution/infrastructure/repositories/meeting.repository"
import { omitKeys, sameJson } from "@open-base/core/lib/utils"
import type { Context } from "@open-base/core/lib/database/execution-context"
import type { ReadShareholderRevisionsOn } from "@open-base/core/governance/shareholder/interface/queries/read-shareholder-revisions-on"
import { ResolutionReferencesService } from "@open-base/core/governance/resolution/domain/services/resolution-references.service"
import { MeetingEntity } from "@open-base/core/governance/resolution/domain/entities/meeting.entity"

const resolutionReferencesService = new ResolutionReferencesService()

type Deps = Readonly<{
  officerAdapter: ResolutionOfficerAdapter
  readShareholderRevisionsOn: ReadShareholderRevisionsOn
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
    const command = omitKeys(props, ["key", "today"])
    const loaded = await this.deps.meetingsRepository.load(props.id, props.key)
    const replay = loaded.replay
    const latest = loaded.latest

    if (replay) {
      return sameJson(MeetingEntity.commandOf(replay.snapshot), command)
        ? { id: props.id, revision: replay.revision }
        : new ConflictError("idempotency_key_reused")
    }

    const references = resolutionReferencesService.meetingReferences(command)
    const officers = await this.deps.officerAdapter.freeze(references.officers, props.held_on)

    if (officers instanceof ApplicationError) {
      return officers
    }

    const shareholders = resolutionReferencesService.freezeShareholders(
      references.shareholders,
      await this.deps.readShareholderRevisionsOn.execute({
        ids: references.shareholders.map((holder) => holder.shareholder_id),
        on: props.held_on,
      }),
    )

    if (shareholders instanceof ApplicationError) {
      return shareholders
    }

    const meeting = MeetingEntity.change(latest, command, {
      today: props.today,
      frozen: { officers, shareholders },
    })

    if (meeting instanceof ApplicationError) {
      return meeting
    }

    return this.deps.meetingsRepository.save(meeting, props.key)
  }
}
