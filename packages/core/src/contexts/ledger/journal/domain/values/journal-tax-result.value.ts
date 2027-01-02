import { ConflictError } from "@open-base/core/lib/errors"
import { z } from "zod"

type Ratio = { numerator: number; denominator: number }

/** 借方か貸方の課税の行をまとめて計算した結果。行の番号は仕訳の行の番号（0から）。 */
type Side = {
  consideration_minor: number
  tax_minor: number
  total_minor: number
  /** 税率ごとに一回だけ端数処理した組。 */
  groups: {
    kind: string
    reduced: boolean
    rate: Ratio | null
    rate_percent: number | null
    national_rate: Ratio | null
    consideration_minor: number
    tax_minor: number
    total_minor: number
    lines: number[]
  }[]
  /** 明細ごとに当てた税率と規則の版。 */
  lines: {
    index: number
    category: string
    taxed_on: string
    date_basis: string
    transitional: Record<string, string> | null
    rule_version: string
    rate: Ratio | null
    reduced: boolean
  }[]
  rule_versions: string[]
}

type Props = Readonly<{
  price_basis: "exclusive" | "inclusive"
  rounding: "floor" | "ceil" | "half_up"
  rounding_source: "entry" | "profile"
  profile: { id: string; revision: number } | null
  debit: Side | null
  credit: Side | null
}>

/**
 * 消費税の公開操作で計算し、仕訳の版に固定した税額。借方と貸方の課税の行を別に計算する。端数処理を省いた仕訳は、
 * 自社の登録情報の端数処理とその版を残す。
 */
export class JournalTaxResultValue {
  private static readonly date = z.iso
    .date()
    .refine((value) => value >= "1900-01-01", "date out of range")
  private static readonly amount = z
    .number()
    .int()
    .min(-Number.MAX_SAFE_INTEGER)
    .max(Number.MAX_SAFE_INTEGER)
  private static readonly token = z.string().regex(/^[a-z][a-z_]{0,39}$/)

  private static readonly ratio = z.strictObject({
    numerator: z.number().int().min(0),
    denominator: z.number().int().min(1),
  })

  private static readonly side = z.strictObject({
    consideration_minor: JournalTaxResultValue.amount,
    tax_minor: JournalTaxResultValue.amount,
    total_minor: JournalTaxResultValue.amount,
    groups: z.array(
      z.strictObject({
        kind: JournalTaxResultValue.token,
        reduced: z.boolean(),
        rate: JournalTaxResultValue.ratio.nullable(),
        rate_percent: z.number().nullable(),
        national_rate: JournalTaxResultValue.ratio.nullable(),
        consideration_minor: JournalTaxResultValue.amount,
        tax_minor: JournalTaxResultValue.amount,
        total_minor: JournalTaxResultValue.amount,
        lines: z.array(z.number().int().min(0)),
      }),
    ),
    lines: z.array(
      z.strictObject({
        index: z.number().int().min(0),
        category: JournalTaxResultValue.token,
        taxed_on: JournalTaxResultValue.date,
        date_basis: JournalTaxResultValue.token,
        transitional: z.record(JournalTaxResultValue.token, z.string().min(1).max(40)).nullable(),
        rule_version: JournalTaxResultValue.date,
        rate: JournalTaxResultValue.ratio.nullable(),
        reduced: z.boolean(),
      }),
    ),
    rule_versions: z.array(JournalTaxResultValue.date),
  })

  private static readonly schema = z.strictObject({
    price_basis: z.enum(["exclusive", "inclusive"]),
    rounding: z.enum(["floor", "ceil", "half_up"]),
    rounding_source: z.enum(["entry", "profile"]),
    profile: z.strictObject({ id: z.uuid(), revision: z.number().int().min(1) }).nullable(),
    debit: JournalTaxResultValue.side.nullable(),
    credit: JournalTaxResultValue.side.nullable(),
  })

  readonly price_basis
  readonly rounding
  readonly rounding_source
  readonly profile
  readonly debit
  readonly credit

  constructor(props: Props) {
    const fields = JournalTaxResultValue.schema.parse(props)

    this.price_basis = fields.price_basis
    this.rounding = fields.rounding
    this.rounding_source = fields.rounding_source
    this.profile = fields.profile
    this.debit = fields.debit
    this.credit = fields.credit
    Object.freeze(this)
  }

  /** ほかの業務が計算した結果を確かめて固定する。形が違えば仕訳に残せない。 */
  static from(input: unknown) {
    const parsed = JournalTaxResultValue.schema.safeParse(input)

    return parsed.success
      ? new JournalTaxResultValue(parsed.data)
      : new ConflictError("journal_tax_mismatch")
  }
}
