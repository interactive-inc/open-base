import { z } from "zod"
import { shareholderFieldsRules } from "@open-base/core/governance/shareholder/lib/shareholder-fields-rules"

export type ShareholderInspectionStatus =
  (typeof ShareholderInspectionValue.SHAREHOLDER_INSPECTION_STATUSES)[number]

export type ShareholderInspectionCommand = Props

type Props = Readonly<{
  id: string
  expected_revision: number
  requester: { type: "other" | "shareholder" | "creditor"; name: string }
  kinds: ("inspection" | "copy")[]
  stated_reason: string
  received_on: string
  status: "received" | "refused" | "complied"
  responded_on: string | null
  refusal_reason:
    | "purpose_other_than_rights"
    | "obstruction_or_common_interest"
    | "selling_information"
    | "sold_information_within_two_years"
    | null
  note: string | null
}>

export class ShareholderInspectionValue {
  readonly id
  readonly expected_revision
  readonly requester
  readonly kinds
  readonly stated_reason
  readonly received_on
  readonly status
  readonly responded_on
  readonly refusal_reason
  readonly note

  constructor(props: Props) {
    const value = ShareholderInspectionValue.schema.parse(props)

    this.id = value.id
    this.expected_revision = value.expected_revision
    this.requester = value.requester
    this.kinds = value.kinds
    this.stated_reason = value.stated_reason
    this.received_on = value.received_on
    this.status = value.status
    this.responded_on = value.responded_on
    this.refusal_reason = value.refusal_reason
    this.note = value.note
    Object.freeze(this)
  }

  /** 閲覧と謄写の請求をした人の区分。株主、債権者、その他（親会社社員など）。 */
  static readonly SHAREHOLDER_REQUESTER_TYPES = ["shareholder", "creditor", "other"] as const

  /** 請求の種類。閲覧（inspection）と謄写（copy）。 */
  static readonly SHAREHOLDER_INSPECTION_KINDS = ["inspection", "copy"] as const

  /** 請求の状態。受け付けた、応じた、拒んだ。応じたか拒んだ請求には版を足さない。 */
  static readonly SHAREHOLDER_INSPECTION_STATUSES = ["received", "complied", "refused"] as const

  /**
   * 拒んだ事由。会社法125条3項の各号に限る。
   *
   * - `purpose_other_than_rights` は1号。権利の確保又は行使に関する調査以外の目的。
   * - `obstruction_or_common_interest` は2号。業務の遂行を妨げ、又は株主の共同の利益を害する目的。
   * - `selling_information` は3号。知り得た事実を利益を得て第三者に通報するため。
   * - `sold_information_within_two_years` は4号。過去2年以内に知り得た事実を利益を得て第三者に通報したことがある。
   */
  static readonly SHAREHOLDER_REFUSAL_REASONS = [
    "purpose_other_than_rights",
    "obstruction_or_common_interest",
    "selling_information",
    "sold_information_within_two_years",
  ] as const

  /**
   * 株主名簿の閲覧と謄写の請求の版。請求者の区分と名前、請求の種類、明らかにした理由、受け付けた日は最初の版から変え
   * ない。応じたか拒んだかは対応した日とともに記録し、拒んだときは125条3項の事由を一つ選ぶ。対応した人は記録した人の
   * アカウントで持つ。拒むかどうかは人が判断し、この基盤は判定しない。
   */
  static readonly schema = z
    .strictObject({
      id: shareholderFieldsRules.id,
      expected_revision: shareholderFieldsRules.revision,
      requester: z.strictObject({
        type: z.enum(ShareholderInspectionValue.SHAREHOLDER_REQUESTER_TYPES),
        /** 請求者の氏名か名称。受け取ったまま残し、株主の記載とは結び付けない。 */
        name: shareholderFieldsRules.asGiven(300),
      }),
      kinds: shareholderFieldsRules.distinct(
        z.enum(ShareholderInspectionValue.SHAREHOLDER_INSPECTION_KINDS),
        1,
        2,
      ),
      /** 請求者が明らかにした理由。 */
      stated_reason: shareholderFieldsRules.text(3000),
      received_on: shareholderFieldsRules.date,
      status: z.enum(ShareholderInspectionValue.SHAREHOLDER_INSPECTION_STATUSES),
      responded_on: shareholderFieldsRules.date.nullable(),
      refusal_reason: z.enum(ShareholderInspectionValue.SHAREHOLDER_REFUSAL_REASONS).nullable(),
      note: shareholderFieldsRules.text(1000).nullable(),
    })
    .refine(
      (value) => (value.status === "received") === (value.responded_on === null),
      "a response has the responded date and a received request does not",
    )
    .refine(
      (value) => (value.status === "refused") === (value.refusal_reason !== null),
      "a refusal has one reason and other states have none",
    )
}
