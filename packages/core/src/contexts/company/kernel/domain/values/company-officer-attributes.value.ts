import { z } from "zod"

type OfficerKind =
  | "director"
  | "representative-director"
  | "auditor"
  | "accounting-advisor"
  | "executive-officer"
  | "representative-executive-officer"
  | "accounting-auditor"

type Props = Readonly<{
  /**
   * 会社法上の役員等の区分。取締役（director）、代表取締役（representative-director）、監査役（auditor）、
   * 会計参与（accounting-advisor）、執行役（executive-officer）、代表執行役（representative-executive-officer）、
   * 会計監査人（accounting-auditor）。代表取締役と代表執行役は、取締役か執行役の任期とは別の任期として記録する。
   */
  kind: OfficerKind
  holderType: "person" | "corporation"
  personId: string | null
  employeeId: string | null
  corporateName: string | null
  corporateNumber: string | null
  outside: boolean
  appointedOn: string
  appointmentResolutionId: string | null
  scheduledEndOn: string | null
  endedOn: string | null
  /** 退任の理由。任期満了、辞任、解任、死亡、その他。 */
  endReason: "term-expired" | "resigned" | "dismissed" | "deceased" | "other" | null
  endResolutionId: string | null
  /** 任期の内容を登記で確かめた日。省いた版は、確かめていない。 */
  registryCheckedOn?: string | undefined
}>

/**
 * 役員等の任期の属性。就任した人はCompanyの人物（`personId`）で指し、従業員を兼ねるときだけ `employeeId` を添える。
 * 会計参与と会計監査人は法人も就けるため、その名称と任意の法人番号を受け取ったまま持つ。社外の旨は会社が届け出た
 * 属性として持ち、要件を満たすかは判定しない。決議の識別子は他のcontextを読まない不透明な参照として持つ。
 */
export class CompanyOfficerAttributesValue {
  /** 社外の旨を記録できる区分。会社法2条15号の社外取締役と16号の社外監査役だけに定めがある。 */
  private static readonly OUTSIDE_KINDS: ReadonlyArray<OfficerKind> = ["director", "auditor"]

  /** 法人が就ける区分。会計参与は監査法人か税理士法人（333条1項）、会計監査人は監査法人（337条1項）がなれる。 */
  private static readonly CORPORATE_KINDS: ReadonlyArray<OfficerKind> = [
    "accounting-advisor",
    "accounting-auditor",
  ]

  private static readonly identifier = z.string().regex(/^\S{1,255}$/)
  private static readonly date = z.string().date()

  private static readonly schema = z
    .object({
      kind: z.enum([
        "director",
        "representative-director",
        "auditor",
        "accounting-advisor",
        "executive-officer",
        "representative-executive-officer",
        "accounting-auditor",
      ]),
      holderType: z.enum(["person", "corporation"]),
      personId: CompanyOfficerAttributesValue.identifier.nullable(),
      employeeId: CompanyOfficerAttributesValue.identifier.nullable(),
      corporateName: z.string().trim().min(1).max(300).nullable(),
      corporateNumber: z
        .string()
        .regex(/^\d{13}$/)
        .nullable(),
      outside: z.boolean(),
      appointedOn: CompanyOfficerAttributesValue.date,
      appointmentResolutionId: CompanyOfficerAttributesValue.identifier.nullable(),
      scheduledEndOn: CompanyOfficerAttributesValue.date.nullable(),
      endedOn: CompanyOfficerAttributesValue.date.nullable(),
      endReason: z.enum(["term-expired", "resigned", "dismissed", "deceased", "other"]).nullable(),
      endResolutionId: CompanyOfficerAttributesValue.identifier.nullable(),
      registryCheckedOn: CompanyOfficerAttributesValue.date.optional(),
    })
    .strict()

  readonly kind
  readonly holderType
  readonly personId
  readonly employeeId
  readonly corporateName
  readonly corporateNumber
  readonly outside
  readonly appointedOn
  readonly appointmentResolutionId
  readonly scheduledEndOn
  readonly endedOn
  readonly endReason
  readonly endResolutionId
  readonly registryCheckedOn

  private constructor(props: Props) {
    this.kind = props.kind
    this.holderType = props.holderType
    this.personId = props.personId
    this.employeeId = props.employeeId
    this.corporateName = props.corporateName
    this.corporateNumber = props.corporateNumber
    this.outside = props.outside
    this.appointedOn = props.appointedOn
    this.appointmentResolutionId = props.appointmentResolutionId
    this.scheduledEndOn = props.scheduledEndOn
    this.endedOn = props.endedOn
    this.endReason = props.endReason
    this.endResolutionId = props.endResolutionId
    this.registryCheckedOn = props.registryCheckedOn
    Object.freeze(this)
  }

  /** 会社の資源に記録した属性を読む。項目が足りないか、項目の組み合わせが成り立たなければ null を返す。 */
  static read(attributes: unknown): CompanyOfficerAttributesValue | null {
    const parsed = CompanyOfficerAttributesValue.schema.safeParse(attributes)

    if (!parsed.success) {
      return null
    }

    const value = new CompanyOfficerAttributesValue(parsed.data)

    return value.hasValidHolder &&
      (!value.outside || CompanyOfficerAttributesValue.OUTSIDE_KINDS.includes(value.kind)) &&
      value.hasValidEnd &&
      (value.scheduledEndOn === null || value.appointedOn <= value.scheduledEndOn)
      ? value
      : null
  }

  /** 人物は識別子だけで、法人は名称と任意の法人番号だけで指しているか。 */
  private get hasValidHolder(): boolean {
    if (this.holderType === "person") {
      return this.personId !== null && this.corporateName === null && this.corporateNumber === null
    }

    return (
      CompanyOfficerAttributesValue.CORPORATE_KINDS.includes(this.kind) &&
      this.personId === null &&
      this.employeeId === null &&
      this.corporateName !== null
    )
  }

  /** 退任の日と理由が揃い、退任していない任期に退任の決議が無く、選任より前に退任していないか。 */
  private get hasValidEnd(): boolean {
    if (this.endedOn === null) {
      return this.endReason === null && this.endResolutionId === null
    }

    return this.endReason !== null && this.appointedOn <= this.endedOn
  }
}
