import { z } from "zod"

type Props = Readonly<{
  audit_board_size?: number | undefined
  officers: {
    attendee_id: string
    officer_id: string
    officer_revision: number
    kind: "director" | "auditor" | "accounting_advisor"
    holder_type: "person" | "corporation"
    person_id: string | null
    employee_id: string | null
    outside: boolean
    starts_on: string
    ended_on: string | null
    representative: { officer_id: string; officer_revision: number } | null
    organization_revision: number
  }[]
  shareholders: { attendee_id: string; shareholder_id: string; shareholder_revision: number }[]
}>

/**
 * 出席者か対象者ごとに、会議の日か提案した日の版を固定したもの。取締役、監査役、会計参与はCompanyの役員等の任期、株主は
 * 株主名簿の記載の版を持ち、後から台帳が変わっても、その日に誰として出席したかを残す。
 */
export class FrozenReferencesValue {
  private static readonly companyIdSchema = z.string().regex(/^\S{1,255}$/u)

  /**
   * 固定した役員等の任期の版。区分と社外の旨も固定する。就任した人が従業員を兼ねるときだけ従業員の識別子を持つ。取締役は、
   * 同じ人がその日に代表取締役の任期も持つときにその版を持つ。
   */
  private static readonly officerSchema = z
    .strictObject({
      attendee_id: z.uuid().lowercase(),
      officer_id: FrozenReferencesValue.companyIdSchema,
      officer_revision: z.number().int().min(1),
      kind: z.enum(["director", "auditor", "accounting_advisor"]),
      holder_type: z.enum(["person", "corporation"]),
      person_id: FrozenReferencesValue.companyIdSchema.nullable(),
      employee_id: FrozenReferencesValue.companyIdSchema.nullable(),
      outside: z.boolean(),
      /** 任期の始まりと、退任の日。退任の日もその任期に含む。Companyの台帳の写しなので、年の範囲は絞らない。 */
      starts_on: z.iso.date(),
      ended_on: z.iso.date().nullable(),
      representative: z
        .strictObject({
          officer_id: FrozenReferencesValue.companyIdSchema,
          officer_revision: z.number().int().min(1),
        })
        .nullable(),
      /** 読んだCompanyの会社の版。 */
      organization_revision: z.number().int().min(0),
    })
    .refine(
      (officer) => (officer.holder_type === "person") === (officer.person_id !== null),
      "a person term has a person and a corporation term has none",
    )
    .refine(
      (officer) => officer.employee_id === null || officer.holder_type === "person",
      "only a person is an employee",
    )
    .refine(
      (officer) => !officer.outside || officer.kind !== "accounting_advisor",
      "only a director or an auditor is outside",
    )
    .refine(
      (officer) => officer.representative === null || officer.kind === "director",
      "only a director is a representative",
    )

  /** 提案した人は対象者を兼ねても別に固定するので、上限は指せる役員等の100件と株主の1000件より一件ずつ多い。 */
  private static readonly schema = z.strictObject({
    officers: z.array(FrozenReferencesValue.officerSchema).max(101),
    audit_board_size: z.number().int().positive().optional(),
    shareholders: z
      .array(
        z.strictObject({
          attendee_id: z.uuid().lowercase(),
          shareholder_id: z.uuid().lowercase(),
          shareholder_revision: z.number().int().min(1),
        }),
      )
      .max(1001),
  })

  readonly audit_board_size
  readonly officers
  readonly shareholders

  constructor(props: Props) {
    const value = FrozenReferencesValue.schema.parse(props)

    this.audit_board_size = value.audit_board_size
    this.officers = value.officers
    this.shareholders = value.shareholders
    Object.freeze(this)
  }

  /**
   * 固定した任期の中で、同じ人を二度指すか。再任の日には前の任期と後の任期が同じ日に並ぶので、任期が違っても同じ人物は
   * 一人として数える。法人の任期は任期の識別子で数える。`except` に渡した識別子は数えない。
   */
  hasDuplicateHolder(except: readonly string[] = []) {
    const holders = this.officers
      .filter((officer) => !except.includes(officer.attendee_id))
      .map((officer) =>
        officer.person_id === null
          ? `officer:${officer.officer_id}`
          : `person:${officer.person_id}`,
      )

    return new Set(holders).size !== holders.length
  }
}
