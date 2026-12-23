import { z } from "zod"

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

/**
 * 議事録か決議の省略の書面の閲覧と謄写の請求の版。請求の対象、請求者、種類、明らかにした理由、受け付けた日、裁判所の許可
 * の参照は最初の版から変えない。応じたか拒んだかを対応した日とともに記録し、拒んだときは理由を残す。拒むかどうかは人が
 * 判断し、この基盤は判定しない。
 */
export class ResolutionInspectionValue {
  private static readonly dateSchema = z.iso
    .date()
    .refine((value) => value >= "1900-01-01", "date out of range")

  /** 前後の空白を含めて受け取ったまま残す名前。空白だけの値は受け付けない。 */
  private static readonly nameSchema = z
    .string()
    .min(1)
    .max(300)
    .refine((value) => value.trim().length > 0, "blank")

  private static readonly schema = z
    .strictObject({
      id: z.uuid().lowercase(),
      expected_revision: z.number().int().min(0).max(2147483646),
      target: z.discriminatedUnion("type", [
        z.strictObject({ type: z.literal("minutes"), meeting_id: z.uuid().lowercase() }),
        z.strictObject({
          type: z.literal("written_resolution"),
          written_resolution_id: z.uuid().lowercase(),
        }),
      ]),
      requester: z.strictObject({
        /** 閲覧と謄写の請求をした人の区分。株主、債権者、親会社社員、その他。 */
        type: z.enum(["shareholder", "creditor", "parent_company_member", "other"]),
        /** 請求者の氏名か名称。受け取ったまま残し、株主名簿の記載とは結び付けない。 */
        name: ResolutionInspectionValue.nameSchema,
      }),
      /** 請求の種類。閲覧（inspection）と謄写（copy）。 */
      kinds: z
        .array(z.enum(["inspection", "copy"]))
        .min(1)
        .max(2)
        .refine((values) => new Set(values).size === values.length, "duplicate"),
      stated_reason: z.string().trim().min(1).max(3000),
      received_on: ResolutionInspectionValue.dateSchema,
      /** 裁判所の許可を得た請求では、その許可の参照（会社法318条5項、371条3項から5項、394条2項と3項）。 */
      court_permission: z.string().trim().min(1).max(500).nullable(),
      /** 請求の状態。受け付けた、応じた、拒んだ。応じたか拒んだ請求には版を足さない。 */
      status: z.enum(["received", "complied", "refused"]),
      responded_on: ResolutionInspectionValue.dateSchema.nullable(),
      refusal_reason: z.string().trim().min(1).max(1000).nullable(),
      note: z.string().trim().min(1).max(1000).nullable(),
    })
    .refine(
      (value) => (value.status === "received") === (value.responded_on === null),
      "a response has the responded date and a received request does not",
    )
    .refine(
      (value) => (value.status === "refused") === (value.refusal_reason !== null),
      "a refusal has a reason and other states have none",
    )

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

  get revision() {
    return this.expected_revision + 1
  }

  /** 請求の対象、請求者、種類、明らかにした理由、受け付けた日、裁判所の許可の参照が同じか。最初の版から変えない。 */
  isSameRequest(other: ResolutionInspectionValue) {
    return JSON.stringify(this.request) === JSON.stringify(other.request)
  }

  private get request() {
    return [
      this.target,
      this.requester,
      this.kinds,
      this.stated_reason,
      this.received_on,
      this.court_permission,
    ]
  }
}
