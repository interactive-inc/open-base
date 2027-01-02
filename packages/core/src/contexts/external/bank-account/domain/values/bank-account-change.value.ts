import { sourceVerificationSchema } from "@open-base/core/lib/validation/source-verification.schema"
import { sameJson } from "@open-base/core/lib/utils"
import { z } from "zod"

type Props = Readonly<{
  id: string
  expected_revision: number
  counterparty_id: string
  bank_code: string | null
  bank_name: string
  branch_code: string | null
  branch_name: string | null
  type: "ordinary" | "checking" | "savings" | "other"
  number: string
  holder_name: string
  holder_name_kana?: string | null | undefined
  status: "active" | "closed"
  reason: string
  verification?: z.infer<typeof sourceVerificationSchema> | undefined
}>

const id = z.uuid().lowercase()

/** 一覧と帳票に一行で出すので、200字まで。 */
const text = z.string().trim().min(1).max(200)

const code = z.string().overwrite((value) => BankAccountChangeValue.plainCode(value))

const schema = z.strictObject({
  id,
  expected_revision: z.number().int().min(0).max(2147483646),
  counterparty_id: id,
  /** 国内の銀行の4桁の番号。国外は、BIC（8か11文字）か、その国の銀行の番号（6桁から12桁）。先頭の0が落ちた国内の番号は断る。 */
  bank_code: code.regex(/^(?:\d{4}|[A-Z0-9]{6,12})$/).nullable(),
  bank_name: text,
  /** 国内の支店の3桁の番号。 */
  branch_code: code.regex(/^\d{3}$/).nullable(),
  branch_name: text.nullable(),
  type: z.enum(["ordinary", "checking", "savings", "other"]),
  /** 口座番号か IBAN。IBAN の最も長い34文字まで。 */
  number: code.regex(/^[A-Z0-9]{1,34}$/),
  holder_name: text,
  holder_name_kana: text.nullable().optional(),
  status: z.enum(["active", "closed"]),
  /** 番号や名義を変えた理由。履歴に並べて読むので、1000字まで。 */
  reason: z.string().trim().min(1).max(1000),
  /** この版の内容を、何で、いつ確かめたか。 */
  verification: sourceVerificationSchema.optional(),
})

/**
 * 取引先の口座の一つの版。銀行、支店、種類、番号、名義とその読みを持つ。種類は、普通（ordinary）、当座（checking）、貯蓄（savings）、
 * その他（other）のどれかで、状態は、使用中（active）か、使わない（closed）のどちらか。国外の口座は、銀行の番号に BIC か
 * その国の銀行の番号を、口座の番号に IBAN か口座番号を入れ、支店の番号は空にする。名義の読み（holder_name_kana）は、省けば
 * 同じ名義の前の版から引き継ぎ、null で外す。
 */
export class BankAccountChangeValue {
  readonly id
  readonly expected_revision
  readonly counterparty_id
  readonly bank_code
  readonly bank_name
  readonly branch_code
  readonly branch_name
  readonly type
  readonly number
  readonly holder_name
  readonly holder_name_kana
  readonly status
  readonly reason
  readonly verification

  constructor(props: Props) {
    const value = schema.parse(props)

    this.id = value.id
    this.expected_revision = value.expected_revision
    this.counterparty_id = value.counterparty_id
    this.bank_code = value.bank_code
    this.bank_name = value.bank_name
    this.branch_code = value.branch_code
    this.branch_name = value.branch_name
    this.type = value.type
    this.number = value.number
    this.holder_name = value.holder_name
    this.holder_name_kana = value.holder_name_kana
    this.status = value.status
    this.reason = value.reason
    this.verification = value.verification
    Object.freeze(this)
  }

  /** この版を足した後の版の番号。 */
  get revision() {
    return this.expected_revision + 1
  }

  /** 項目が全て同じか。同じ依頼の再送を見分ける。 */
  equals(other: BankAccountChangeValue) {
    return sameJson(this, other)
  }

  /** 省いた名義の読みを、前の版から引き継ぐ。名義を変えた版には、前の名義の読みを引き継がない。 */
  carriedFrom(previous: BankAccountChangeValue | null) {
    return new BankAccountChangeValue({
      id: this.id,
      expected_revision: this.expected_revision,
      counterparty_id: this.counterparty_id,
      bank_code: this.bank_code,
      bank_name: this.bank_name,
      branch_code: this.branch_code,
      branch_name: this.branch_name,
      type: this.type,
      number: this.number,
      holder_name: this.holder_name,
      holder_name_kana:
        (this.holder_name_kana === undefined && this.holder_name === previous?.holder_name
          ? previous.holder_name_kana
          : this.holder_name_kana) ?? null,
      status: this.status,
      reason: this.reason,
      verification: this.verification,
    })
  }

  /**
   * 番号の書き方をそろえる。全角を半角に、小文字を大文字にし、区切りの空白とハイフン、ハイフンの代わりに打たれるマイナス、
   * 罫線、長音と、写したときに紛れる見えない文字を除く。書き方が違っても、同じ口座を二度登録したことに気づける。先頭の0は残る。
   */
  static plainCode(this: void, value: string) {
    return value
      .normalize("NFKC")
      .toUpperCase()
      .replaceAll(/[\s\p{Pd}\u2212\u2500\u30fc\p{Cf}]/gu, "")
  }
}
