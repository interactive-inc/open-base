import { z } from "zod"
import { resolutionFieldsRules } from "@open-base/core/governance/resolution/lib/resolution-fields-rules"

export type ResolutionInspectionStatus =
  (typeof ResolutionInspectionValue.RESOLUTION_INSPECTION_STATUSES)[number]

export type ResolutionInspectionCommand = Props

type Props = Readonly<{
  id: string
  expected_revision: number
  target:
    | { type: "minutes"; meeting_id: string }
    | { type: "written_resolution"; written_resolution_id: string }
  requester: { type: "other" | "shareholder" | "creditor" | "parent_company_member"; name: string }
  kinds: ("inspection" | "copy")[]
  stated_reason: string
  received_on: string
  court_permission: string | null
  status: "received" | "refused" | "complied"
  responded_on: string | null
  refusal_reason: string | null
  note: string | null
}>

export class ResolutionInspectionValue {
  readonly id
  readonly expected_revision
  readonly target
  readonly requester
  readonly kinds
  readonly stated_reason
  readonly received_on
  readonly court_permission
  readonly status
  readonly responded_on
  readonly refusal_reason
  readonly note

  constructor(props: Props) {
    const value = ResolutionInspectionValue.schema.parse(props)

    this.id = value.id
    this.expected_revision = value.expected_revision
    this.target = value.target
    this.requester = value.requester
    this.kinds = value.kinds
    this.stated_reason = value.stated_reason
    this.received_on = value.received_on
    this.court_permission = value.court_permission
    this.status = value.status
    this.responded_on = value.responded_on
    this.refusal_reason = value.refusal_reason
    this.note = value.note
    Object.freeze(this)
  }

  /** 閲覧と謄写の請求をした人の区分。株主、債権者、親会社社員、その他。 */
  static readonly RESOLUTION_REQUESTER_TYPES = [
    "shareholder",
    "creditor",
    "parent_company_member",
    "other",
  ] as const

  /** 請求の種類。閲覧（inspection）と謄写（copy）。 */
  static readonly RESOLUTION_INSPECTION_KINDS = ["inspection", "copy"] as const

  /** 請求の状態。受け付けた、応じた、拒んだ。応じたか拒んだ請求には版を足さない。 */
  static readonly RESOLUTION_INSPECTION_STATUSES = ["received", "complied", "refused"] as const

  /**
   * 議事録か決議の省略の書面の閲覧と謄写の請求の版。請求の対象、請求者、種類、明らかにした理由、受け付けた日、裁判所の許可
   * の参照は最初の版から変えない。応じたか拒んだかを対応した日とともに記録し、拒んだときは理由を残す。拒むかどうかは人が
   * 判断し、この基盤は判定しない。
   */
  static readonly schema = z
    .strictObject({
      id: resolutionFieldsRules.id,
      expected_revision: resolutionFieldsRules.revision,
      target: z.discriminatedUnion("type", [
        z.strictObject({ type: z.literal("minutes"), meeting_id: resolutionFieldsRules.id }),
        z.strictObject({
          type: z.literal("written_resolution"),
          written_resolution_id: resolutionFieldsRules.id,
        }),
      ]),
      requester: z.strictObject({
        type: z.enum(ResolutionInspectionValue.RESOLUTION_REQUESTER_TYPES),
        /** 請求者の氏名か名称。受け取ったまま残し、株主名簿の記載とは結び付けない。 */
        name: resolutionFieldsRules.asGiven(300),
      }),
      kinds: resolutionFieldsRules.distinct(
        z.enum(ResolutionInspectionValue.RESOLUTION_INSPECTION_KINDS),
        1,
        2,
      ),
      stated_reason: resolutionFieldsRules.text(3000),
      received_on: resolutionFieldsRules.date,
      /** 裁判所の許可を得た請求では、その許可の参照（会社法318条5項、371条3項から5項、394条2項と3項）。 */
      court_permission: resolutionFieldsRules.text(500).nullable(),
      status: z.enum(ResolutionInspectionValue.RESOLUTION_INSPECTION_STATUSES),
      responded_on: resolutionFieldsRules.date.nullable(),
      refusal_reason: resolutionFieldsRules.text(1000).nullable(),
      note: resolutionFieldsRules.text(1000).nullable(),
    })
    .refine(
      (value) => (value.status === "received") === (value.responded_on === null),
      "a response has the responded date and a received request does not",
    )
    .refine(
      (value) => (value.status === "refused") === (value.refusal_reason !== null),
      "a refusal has a reason and other states have none",
    )
}
