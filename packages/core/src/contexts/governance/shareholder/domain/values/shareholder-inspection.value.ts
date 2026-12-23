import { z } from "zod"
import { sameJson } from "@open-base/core/lib/utils"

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

/**
 * 株主名簿の閲覧と謄写の請求の版。請求者の区分と名前、請求の種類、明らかにした理由、受け付けた日は最初の版から変え
 * ない。応じたか拒んだかは対応した日とともに記録し、拒んだときは125条3項の事由を一つ選ぶ。対応した人は記録した人の
 * アカウントで持つ。拒むかどうかは人が判断し、この基盤は判定しない。
 */
export class ShareholderInspectionValue {
  private static readonly schema = z
    .strictObject({
      id: z.uuid().lowercase(),
      expected_revision: z.number().int().min(0).max(2147483646),
      requester: z.strictObject({
        /** 閲覧と謄写の請求をした人の区分。株主、債権者、その他（親会社社員など）。 */
        type: z.enum(["shareholder", "creditor", "other"]),
        /** 請求者の氏名か名称。受け取ったまま残し、株主の記載とは結び付けない。 */
        name: z
          .string()
          .min(1)
          .max(300)
          .refine((value) => value.trim().length > 0, "blank"),
      }),
      /** 請求の種類。閲覧（inspection）と謄写（copy）。 */
      kinds: z
        .array(z.enum(["inspection", "copy"]))
        .min(1)
        .max(2)
        .refine((values) => new Set(values).size === values.length, "duplicate"),
      /** 請求者が明らかにした理由。 */
      stated_reason: z.string().trim().min(1).max(3000),
      received_on: z.iso.date().refine((value) => value >= "1900-01-01", "date out of range"),
      /** 請求の状態。受け付けた、応じた、拒んだ。応じたか拒んだ請求には版を足さない。 */
      status: z.enum(["received", "complied", "refused"]),
      responded_on: z.iso
        .date()
        .refine((value) => value >= "1900-01-01", "date out of range")
        .nullable(),
      /**
       * 拒んだ事由。会社法125条3項の各号に限る。
       *
       * - `purpose_other_than_rights` は1号。権利の確保又は行使に関する調査以外の目的。
       * - `obstruction_or_common_interest` は2号。業務の遂行を妨げ、又は株主の共同の利益を害する目的。
       * - `selling_information` は3号。知り得た事実を利益を得て第三者に通報するため。
       * - `sold_information_within_two_years` は4号。過去2年以内に知り得た事実を利益を得て第三者に通報したことがある。
       */
      refusal_reason: z
        .enum([
          "purpose_other_than_rights",
          "obstruction_or_common_interest",
          "selling_information",
          "sold_information_within_two_years",
        ])
        .nullable(),
      note: z.string().trim().min(1).max(1000).nullable(),
    })
    .refine(
      (value) => (value.status === "received") === (value.responded_on === null),
      "a response has the responded date and a received request does not",
    )
    .refine(
      (value) => (value.status === "refused") === (value.refusal_reason !== null),
      "a refusal has one reason and other states have none",
    )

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

  /** この版を足した後の版の番号。 */
  get revision() {
    return this.expected_revision + 1
  }

  /** 請求者、種類、明らかにした理由、受け付けた日が同じか。最初の版から変えられない。 */
  hasSameRequest(other: ShareholderInspectionValue) {
    return (
      sameJson(this.requester, other.requester) &&
      sameJson(this.kinds, other.kinds) &&
      this.stated_reason === other.stated_reason &&
      this.received_on === other.received_on
    )
  }
}
