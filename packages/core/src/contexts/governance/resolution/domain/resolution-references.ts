import {
  PROPOSER_REFERENCE_ID,
  type FrozenReferences,
  type MeetingCommand,
  type WrittenResolutionCommand,
} from "@open-base/core/governance/resolution/domain/resolution-command"

/** 版を固定する相手。取締役と監査役はCompanyの役職の任期、株主は株主名簿の記載。識別子は記録の中で指す名前。 */
export type ResolutionReferences = Readonly<{
  officers: ReadonlyArray<Readonly<{ attendee_id: string; office_assignment_id: string }>>
  shareholders: ReadonlyArray<Readonly<{ attendee_id: string; shareholder_id: string }>>
}>

/**
 * 合成側がCompanyと株主名簿の公開操作で、ある日の版を読んで固定する。読めない相手があれば理由を返し、読めたら固定した
 * 版と、保存と同じバッチに並べる文を返す。
 */
export type ResolutionFreeze = (
  references: ResolutionReferences,
  on: string,
) => Promise<
  | "resolution_office_assignment_not_found"
  | "shareholder_not_found"
  | Readonly<{ frozen: FrozenReferences; statements: readonly D1PreparedStatement[] }>
>

/** 会議の出席者から、版を固定する相手を取り出す。 */
export function meetingReferences(command: MeetingCommand): ResolutionReferences {
  return {
    officers: command.attendees.flatMap((attendee) =>
      attendee.kind === "director" || attendee.kind === "auditor"
        ? [{ attendee_id: attendee.id, office_assignment_id: attendee.office_assignment_id }]
        : [],
    ),
    shareholders: command.attendees.flatMap((attendee) =>
      attendee.kind === "shareholder"
        ? [{ attendee_id: attendee.id, shareholder_id: attendee.shareholder_id }]
        : [],
    ),
  }
}

/** 提案から、版を固定する相手を取り出す。提案した人は `PROPOSER_REFERENCE_ID` で指す。 */
export function writtenReferences(command: WrittenResolutionCommand): ResolutionReferences {
  return {
    officers: [
      ...command.targets.flatMap((target) =>
        target.kind === "director"
          ? [{ attendee_id: target.id, office_assignment_id: target.office_assignment_id }]
          : [],
      ),
      ...command.auditors.map((auditor) => ({
        attendee_id: auditor.id,
        office_assignment_id: auditor.office_assignment_id,
      })),
      ...(command.proposer.kind === "director"
        ? [
            {
              attendee_id: PROPOSER_REFERENCE_ID,
              office_assignment_id: command.proposer.office_assignment_id,
            },
          ]
        : []),
    ],
    shareholders: [
      ...command.targets.flatMap((target) =>
        target.kind === "shareholder"
          ? [{ attendee_id: target.id, shareholder_id: target.shareholder_id }]
          : [],
      ),
      ...(command.proposer.kind === "shareholder"
        ? [{ attendee_id: PROPOSER_REFERENCE_ID, shareholder_id: command.proposer.shareholder_id }]
        : []),
    ],
  }
}
