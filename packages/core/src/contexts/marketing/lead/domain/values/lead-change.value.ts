import { sameJson } from "@open-base/core/lib/utils"
import { z } from "zod"

type MarketingEvent = Readonly<{
  on: string
  evidence: {
    kind: "form" | "document" | "email" | "verbal" | "business_card" | "other"
    reference: string | null
  }
}>

/** 社外の法人の識別子。同じ営業の営業目標が持つ `organization_id` は社内の部署で、別のもの。 */
type ExternalOrganizationId = string

type Props = Readonly<{
  id: string
  expected_revision: number
  company_name: string | null
  company_name_kana?: string | null | undefined
  organization_id: ExternalOrganizationId | null
  person_name: string | null
  person_id: string | null
  department: string | null
  title: string | null
  phone: string | null
  mobile_phone: string | null
  fax: string | null
  email: string | null
  email_undeliverable_on?: string | null | undefined
  address: {
    postal_code: string | null
    region: string | null
    city: string | null
    lines: string[]
  } | null
  website: string | null
  industry: string | null
  employee_count: number | null
  source: string | null
  acquired_on: string | null
  status: "new" | "working" | "nurturing" | "excluded" | "converted"
  excluded_reason:
    | "duplicate"
    | "refused"
    | "unreachable"
    | "not_target"
    | "closed"
    | "other"
    | null
  duplicate_of_id: string | null
  call_refusal: { on: string; note: string | null } | null
  fax_refusal?: { on: string; note: string | null } | null | undefined
  marketing_email: { consent: MarketingEvent | null; refusal: MarketingEvent | null } | null
  owner_employee_id: string | null
  note: string | null
  converted_on?: string | null | undefined
  reason?: string | undefined
}>

/** リード一件の文字数の上限。一覧は100件をそのまま返すので、大きな一件が皆の一覧を開けなくすることを防ぐ。 */
const MAX_LENGTH = 20_000

const id = z.uuid().lowercase()
const date = z.iso.date().refine((value) => value >= "1900-01-01", "date out of range")
const text = z.string().trim().min(1)

/** 会社名の読み。省いた版にも引き継ぐので `MAX_LENGTH` に数えず、代わりに読みだけの長さを限る。 */
const kana = text.max(200)

/** 電話かFAXの番号。全角の数字と記号は半角にそろえ、書き方が違っても同じ番号として引けるようにする。 */
const number = z.string().normalize("NFKC").trim().min(1)

/** 電話かFAXを断られた日と、相手の言葉。 */
const refusal = z.strictObject({ on: date, note: text.nullable() })

/** 宣伝のメールの同意か拒否を最後に受けた日と、その根拠。 */
const marketingEvent = z.strictObject({
  on: date,
  evidence: z.strictObject({
    kind: z.enum(["form", "document", "email", "verbal", "business_card", "other"]),
    reference: text.nullable(),
  }),
})

/** 社外の法人の識別子。 */
const externalOrganizationId = id

const schema = z
  .strictObject({
    id,
    expected_revision: z.number().int().min(0).max(2147483646),
    company_name: text.nullable(),
    company_name_kana: kana.nullable().optional(),
    organization_id: externalOrganizationId.nullable(),
    person_name: text.nullable(),
    person_id: id.nullable(),
    department: text.nullable(),
    title: text.nullable(),
    phone: number.nullable(),
    mobile_phone: number.nullable(),
    fax: number.nullable(),
    email: z.email().max(254).nullable(),
    email_undeliverable_on: date.nullable().optional(),
    address: z
      .strictObject({
        postal_code: text.nullable(),
        region: text.nullable(),
        city: text.nullable(),
        lines: z.array(text),
      })
      .nullable(),
    /** 画面がリンクとして開くので、スクリプトを動かす URL を断り、http か https に限る。 */
    website: z.url({ protocol: /^https?$/ }).nullable(),
    industry: text.nullable(),
    employee_count: z.number().int().min(0).nullable(),
    source: text.nullable(),
    acquired_on: date.nullable(),
    status: z.enum(["new", "working", "nurturing", "excluded", "converted"]),
    excluded_reason: z
      .enum(["duplicate", "refused", "unreachable", "not_target", "closed", "other"])
      .nullable(),
    duplicate_of_id: id.nullable(),
    call_refusal: refusal.nullable(),
    fax_refusal: refusal.nullable().default(null),
    marketing_email: z
      .strictObject({ consent: marketingEvent.nullable(), refusal: marketingEvent.nullable() })
      .nullable(),
    owner_employee_id: z
      .string()
      .regex(/^\S{1,128}$/)
      .nullable(),
    note: text.nullable(),
    /** 取引を始めた日。利用者は送らず、取引開始が決めた日を、後の版が引き継ぐ。 */
    converted_on: date.nullable().optional(),
    /** 理由。省ける。書いたときは版に残す。 */
    reason: text.optional(),
  })
  .refine((lead) => LeadChangeValue.isConsistent(lead), "inconsistent lead")
  .refine((lead) => LeadChangeValue.isReadableInList(lead), "lead too long")

/**
 * リードの一つの版。会社名か氏名しか分からないことがある、まだ確かめていない相手を表す。確かめた組織と人物があれば
 * `organization_id` と `person_id` で指す。住所は都道府県か州（region）、市区町村（city）、その先（lines）に分ける。
 *
 * 状態は、まだ当たっていない（new）、対応している（working）、時期を待つ（nurturing）、当たらない（excluded）、取引を始めた
 * （converted）のどれか。取引を始めた日（converted_on）は、取引を始めたリードだけが持つ。
 *
 * 当たらない理由は、重複（duplicate）、断られた（refused）、つながらない（unreachable）、対象でない（not_target）、
 * 廃業（closed）、その他（other）で、重複のときは残した方のリードを `duplicate_of_id` で指す。断られたときは、電話かFAXか宣伝の
 * メールを断られた記録を必ず持つ。理由は状態を戻すと消えるので、断られたことは消せない記録の方に残す。
 *
 * 会社名の読み（company_name_kana）と、メールが届かなかった日（email_undeliverable_on）は、省けば前の版から引き継ぎ、null で
 * 外す。会社名を変えた版には読みを、メールアドレスを変えた版には届かなかった日を引き継がない。
 */
export class LeadChangeValue {
  readonly id
  readonly expected_revision
  readonly company_name
  readonly company_name_kana
  readonly organization_id
  readonly person_name
  readonly person_id
  readonly department
  readonly title
  readonly phone
  readonly mobile_phone
  readonly fax
  readonly email
  readonly email_undeliverable_on
  readonly address
  readonly website
  readonly industry
  readonly employee_count
  readonly source
  readonly acquired_on
  readonly status
  readonly excluded_reason
  readonly duplicate_of_id
  readonly call_refusal
  readonly fax_refusal
  readonly marketing_email
  readonly owner_employee_id
  readonly note
  readonly converted_on
  readonly reason

  constructor(props: Props) {
    const value = schema.parse(props)

    this.id = value.id
    this.expected_revision = value.expected_revision
    this.company_name = value.company_name
    this.company_name_kana = value.company_name_kana
    this.organization_id = value.organization_id
    this.person_name = value.person_name
    this.person_id = value.person_id
    this.department = value.department
    this.title = value.title
    this.phone = value.phone
    this.mobile_phone = value.mobile_phone
    this.fax = value.fax
    this.email = value.email
    this.email_undeliverable_on = value.email_undeliverable_on
    this.address = value.address
    this.website = value.website
    this.industry = value.industry
    this.employee_count = value.employee_count
    this.source = value.source
    this.acquired_on = value.acquired_on
    this.status = value.status
    this.excluded_reason = value.excluded_reason
    this.duplicate_of_id = value.duplicate_of_id
    this.call_refusal = value.call_refusal
    this.fax_refusal = value.fax_refusal
    this.marketing_email = value.marketing_email
    this.owner_employee_id = value.owner_employee_id
    this.note = value.note
    this.converted_on = value.converted_on
    this.reason = value.reason

    Object.freeze(this)
  }

  /** この版を足した後の版の番号。 */
  get revision() {
    return this.expected_revision + 1
  }

  /**
   * 連絡の手段を、一件ずつの連絡先として並べる。電話を断られた記録は、どの番号に掛けても断られたと分かるように電話番号の
   * 全てに付け、FAXを断られた記録はFAXの番号に、宣伝のメールの同意と拒否と届かなかった日はメールアドレスに付ける。数字の無い
   * 番号は、空欄の代わりの記号とみなして並べない。
   */
  get contacts() {
    const plain = {
      marketing_email: null,
      call_refusal: null,
      fax_refusal: null,
      undeliverable_on: null,
    }

    const refused = { ...plain, call_refusal: this.call_refusal }

    return [
      this.isDialable(this.phone) && {
        name: "phone",
        channel: { type: "phone" as const, number: this.phone },
        ...refused,
      },
      this.isDialable(this.mobile_phone) && {
        name: "mobile_phone",
        channel: { type: "phone" as const, number: this.mobile_phone },
        ...refused,
      },
      this.isDialable(this.fax) && {
        name: "fax",
        channel: { type: "fax" as const, number: this.fax },
        ...plain,
        fax_refusal: this.fax_refusal,
      },
      this.email !== null && {
        name: "email",
        channel: { type: "email" as const, address: this.email },
        ...plain,
        marketing_email: this.marketing_email,
        undeliverable_on: this.email_undeliverable_on ?? null,
      },
      this.address !== null && {
        name: "address",
        channel: { type: "address" as const, country: null, ...this.address },
        ...plain,
      },
    ].filter((contact) => contact !== false)
  }

  /** 項目が全て同じか。同じ依頼の再送を見分ける。 */
  equals(other: LeadChangeValue) {
    return sameJson(this, other)
  }

  /** 前の版と違う担当者を指すか。指す版だけで、担当者の在籍を確かめる。 */
  changesOwner(previous: LeadChangeValue | null) {
    return this.owner_employee_id !== null && this.owner_employee_id !== previous?.owner_employee_id
  }

  /** 前の版と違う組織を指すか。指す版だけで、組織が記録されていることを確かめる。 */
  changesOrganization(previous: LeadChangeValue | null) {
    return this.organization_id !== null && this.organization_id !== previous?.organization_id
  }

  /** 前の版と違う人物を指すか。指す版だけで、人物が記録されていることを確かめる。 */
  changesPerson(previous: LeadChangeValue | null) {
    return this.person_id !== null && this.person_id !== previous?.person_id
  }

  /**
   * 省いた会社名の読みとメールが届かなかった日と、利用者の送らない取引を始めた日を、前の版から引き継ぐ。会社名かメール
   * アドレスを変えた版には、前の会社名の読みと、前のアドレスに届かなかった日を引き継がない。取引を始める前の状態に戻した版は、
   * 取引を始めた日を持たない。
   */
  carriedFrom(previous: LeadChangeValue | null) {
    return this.with({
      company_name_kana:
        (this.company_name_kana === undefined && this.company_name === previous?.company_name
          ? previous.company_name_kana
          : this.company_name_kana) ?? null,
      email_undeliverable_on:
        (this.email_undeliverable_on === undefined &&
        this.email?.toLowerCase() === previous?.email?.toLowerCase()
          ? previous?.email_undeliverable_on
          : this.email_undeliverable_on) ?? null,
      converted_on: this.status === "converted" ? (previous?.converted_on ?? null) : null,
    })
  }

  /** この版の次に足す、取引を始めた版。指す組織と人物のほかは、この版のまま残す。 */
  converted(
    props: Readonly<{
      organization_id: ExternalOrganizationId | null
      person_id: string | null
      converted_on: string
    }>,
  ) {
    return this.with({
      expected_revision: this.revision,
      organization_id: props.organization_id,
      person_id: props.person_id,
      status: "converted",
      converted_on: props.converted_on,
      reason: undefined,
    })
  }

  /**
   * 名前があり、住所に場所が書いてあり、届かなかった日にはメールアドレスがあり、対象外の理由と残した方と断られた記録と取引を
   * 始めた日が状態とそろっているか。
   */
  static isConsistent(
    this: void,
    lead: {
      id: string
      company_name: string | null
      person_name: string | null
      email: string | null
      email_undeliverable_on?: string | null | undefined
      address: { region: string | null; city: string | null; lines: string[] } | null
      status: string
      excluded_reason: string | null
      duplicate_of_id: string | null
      call_refusal: object | null
      fax_refusal: object | null
      marketing_email: { refusal: object | null } | null
      converted_on?: string | null | undefined
    },
  ) {
    return (
      (lead.company_name !== null || lead.person_name !== null) &&
      (lead.address === null ||
        lead.address.region !== null ||
        lead.address.city !== null ||
        lead.address.lines.length > 0) &&
      (lead.status === "excluded") === (lead.excluded_reason !== null) &&
      (lead.excluded_reason === "duplicate") === (lead.duplicate_of_id !== null) &&
      lead.duplicate_of_id !== lead.id &&
      (lead.excluded_reason !== "refused" ||
        lead.call_refusal !== null ||
        lead.fax_refusal !== null ||
        Boolean(lead.marketing_email?.refusal)) &&
      (!lead.email_undeliverable_on || lead.email !== null) &&
      (!lead.converted_on || lead.status === "converted")
    )
  }

  /**
   * 一覧に並べて返せる長さか。項目ごとには限らず、全体の文字数で決める。前の版から引き継ぐ項目は数えず、受け付けたリードが
   * 保存で断られることを防ぐ。FAXを断られた記録は、あるときだけ数え、この項目を持たない前の版を今まで通り読む。
   */
  static isReadableInList(this: void, lead: { fax_refusal: object | null }) {
    const counted = {
      ...lead,
      company_name_kana: undefined,
      email_undeliverable_on: undefined,
      converted_on: undefined,
      fax_refusal: lead.fax_refusal ?? undefined,
    }

    return JSON.stringify(counted).length <= MAX_LENGTH
  }

  private isDialable(number: string | null): number is string {
    return number !== null && /\d/.test(number)
  }

  /** 渡した項目だけを替えた版。 */
  private with(changes: Partial<Props>) {
    return new LeadChangeValue({
      id: this.id,
      expected_revision: this.expected_revision,
      company_name: this.company_name,
      company_name_kana: this.company_name_kana,
      organization_id: this.organization_id,
      person_name: this.person_name,
      person_id: this.person_id,
      department: this.department,
      title: this.title,
      phone: this.phone,
      mobile_phone: this.mobile_phone,
      fax: this.fax,
      email: this.email,
      email_undeliverable_on: this.email_undeliverable_on,
      address: this.address,
      website: this.website,
      industry: this.industry,
      employee_count: this.employee_count,
      source: this.source,
      acquired_on: this.acquired_on,
      status: this.status,
      excluded_reason: this.excluded_reason,
      duplicate_of_id: this.duplicate_of_id,
      call_refusal: this.call_refusal,
      fax_refusal: this.fax_refusal,
      marketing_email: this.marketing_email,
      owner_employee_id: this.owner_employee_id,
      note: this.note,
      converted_on: this.converted_on,
      reason: this.reason,
      ...changes,
    })
  }
}
