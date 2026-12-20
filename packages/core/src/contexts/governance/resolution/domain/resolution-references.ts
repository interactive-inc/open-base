import {
  isOfficerKind,
  PROPOSER_REFERENCE_ID,
  type FrozenReferences,
  type MeetingCommand,
  type OfficerKind,
  type WrittenResolutionCommand,
} from "@open-base/core/governance/resolution/domain/resolution-command"

/** 版を固定する役員等。識別子は記録の中で指す名前、区分は任期に求める区分。 */
export type OfficerReference = Readonly<{
  attendee_id: string
  officer_id: string
  kind: OfficerKind
}>

/** 版を固定する相手。取締役、監査役、会計参与はCompanyの役員等の任期、株主は株主名簿の記載。 */
export type ResolutionReferences = Readonly<{
  officers: ReadonlyArray<OfficerReference>
  shareholders: ReadonlyArray<Readonly<{ attendee_id: string; shareholder_id: string }>>
}>

/** 固定できなかった理由。その日に在任しない任期、区分の違う任期、名簿に無い株主。 */
export type ResolutionFreezeFailure =
  | "resolution_officer_not_found"
  | "resolution_officer_kind_mismatch"
  | "shareholder_not_found"

/**
 * 合成側がCompanyと株主名簿の公開操作で、ある日の版を読んで固定する。読めない相手があれば理由を返し、読めたら固定した
 * 版と、保存と同じバッチに並べる文を返す。
 */
export type ResolutionFreeze = (
  references: ResolutionReferences,
  on: string,
) => Promise<
  | ResolutionFreezeFailure
  | Readonly<{ frozen: FrozenReferences; statements: readonly D1PreparedStatement[] }>
>

/** 会議の出席者から、版を固定する相手を取り出す。 */
export function meetingReferences(command: MeetingCommand): ResolutionReferences {
  return {
    officers: command.attendees.flatMap((attendee) =>
      "officer_id" in attendee && isOfficerKind(attendee.kind)
        ? [{ attendee_id: attendee.id, officer_id: attendee.officer_id, kind: attendee.kind }]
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
          ? [{ attendee_id: target.id, officer_id: target.officer_id, kind: "director" as const }]
          : [],
      ),
      ...command.auditors.map((auditor) => ({
        attendee_id: auditor.id,
        officer_id: auditor.officer_id,
        kind: "auditor" as const,
      })),
      ...(command.proposer.kind === "director"
        ? [
            {
              attendee_id: PROPOSER_REFERENCE_ID,
              officer_id: command.proposer.officer_id,
              kind: "director" as const,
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

/**
 * 固定した版が、役員等と株主の相手とそれぞれ一つずつ対応し、役員等の任期の区分が求めた区分と同じか。合わなければ合成側の
 * 誤りとして扱う。
 */
export function frozenMatchesReferences(
  references: ResolutionReferences,
  frozen: FrozenReferences,
) {
  const same = (left: string[], right: string[]) =>
    JSON.stringify([...left].sort()) === JSON.stringify([...right].sort())
  return (
    same(
      references.officers.map((item) => `${item.attendee_id}:${item.officer_id}:${item.kind}`),
      frozen.officers.map((item) => `${item.attendee_id}:${item.officer_id}:${item.kind}`),
    ) &&
    same(
      references.shareholders.map((item) => `${item.attendee_id}:${item.shareholder_id}`),
      frozen.shareholders.map((item) => `${item.attendee_id}:${item.shareholder_id}`),
    )
  )
}
