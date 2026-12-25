import { sameJson } from "@open-base/core/lib/utils"
import { z } from "zod"

type Props = Readonly<{
  id: string
  expected_revision: number
  owner:
    | { type: "person"; person_id: string }
    | { type: "affiliation"; affiliation_id: string }
    | { type: "organization"; organization_id: string }
    | { type: "department"; organization_id: string; department_id: string }
  channel:
    | { type: "email"; address: string }
    | { type: "phone"; number: string }
    | { type: "fax"; number: string }
    | {
        type: "address"
        country: string | null
        postal_code: string | null
        region?: string | null | undefined
        city?: string | null | undefined
        lines: string[]
      }
  purpose: "general" | "work" | "billing" | "shipping"
  valid_from: string | null
  valid_until: string | null
  marketing_email: {
    consent: {
      on: string
      evidence: {
        kind: "other" | "business_card" | "document" | "email" | "form" | "verbal"
        reference: string | null
      }
    } | null
    refusal: {
      on: string
      evidence: {
        kind: "other" | "business_card" | "document" | "email" | "form" | "verbal"
        reference: string | null
      }
    } | null
  } | null
  call_refusal?: { on: string; note: string | null } | null | undefined
  fax_refusal?: { on: string; note: string | null } | null | undefined
  undeliverable_on?: string | null | undefined
  status: "voided" | "active"
  reason?: string | undefined
}>

const id = z.uuid().lowercase()
const date = z.iso.date().refine((value) => value >= "1900-01-01", "date out of range")

/** 電話かFAXの番号。内線の番号までは入る50文字に限り、番号の欄に文章を入れる誤りを断る。 */
const number = z
  .string()
  .overwrite((value) => ContactChangeValue.plainNumber(value))
  .min(1)
  .max(50)

/** 電話かFAXを断られた日と、相手の言葉。 */
const refusal = z.strictObject({ on: date, note: z.string().trim().min(1).nullable() })

/** 宣伝のメールの同意か拒否を最後に受けた日と、その根拠。 */
const marketingEvent = z.strictObject({
  on: date,
  evidence: z.strictObject({
    kind: z.enum(["form", "document", "email", "verbal", "business_card", "other"]),
    reference: z.string().trim().min(1).max(200).nullable(),
  }),
})

const schema = z
  .strictObject({
    id,
    expected_revision: z.number().int().min(0).max(2147483646),
    owner: z.discriminatedUnion("type", [
      z.strictObject({ type: z.literal("person"), person_id: id }),
      z.strictObject({ type: z.literal("affiliation"), affiliation_id: id }),
      z.strictObject({ type: z.literal("organization"), organization_id: id }),
      z.strictObject({ type: z.literal("department"), organization_id: id, department_id: id }),
    ]),
    channel: z.discriminatedUnion("type", [
      z.strictObject({ type: z.literal("email"), address: z.email().max(254) }),
      z.strictObject({ type: z.literal("phone"), number }),
      z.strictObject({ type: z.literal("fax"), number }),
      z.strictObject({
        type: z.literal("address"),
        country: z
          .string()
          .regex(/^[A-Z]{2}$/)
          .nullable(),
        postal_code: z.string().trim().min(1).max(20).nullable(),
        region: z.string().trim().min(1).nullable().default(null),
        city: z.string().trim().min(1).nullable().default(null),
        lines: z.array(z.string().trim().min(1).max(200)),
      }),
    ]),
    purpose: z.enum(["general", "work", "billing", "shipping"]),
    valid_from: date.nullable(),
    valid_until: date.nullable(),
    marketing_email: z
      .strictObject({ consent: marketingEvent.nullable(), refusal: marketingEvent.nullable() })
      .nullable(),
    call_refusal: refusal.nullable().default(null),
    fax_refusal: refusal.nullable().default(null),
    undeliverable_on: date.nullable().optional(),
    status: z.enum(["active", "voided"]),
    /** 理由。省ける。書いたときは版に残す。 */
    reason: z.string().trim().min(1).max(3000).optional(),
  })
  .refine((contact) => ContactChangeValue.isConsistent(contact), "inconsistent contact")

/**
 * 連絡先の一件。持ち主、手段、用途、有効期間（開始日を含み終了日を含まない。null は確かめていない端）、宣伝のメールの
 * 同意と拒否、電話とFAXを断られた記録、メールが届かなかった日を持つ。用途は代表や一般の窓口（general）、業務の連絡（work）、
 * 請求と支払（billing）、送付（shipping）。住所は都道府県か州（region）、市区町村（city）、その先（lines）に分け、分からない所は空にする。
 * 同意の後に拒否を受けたら拒否を、拒否の後に改めて同意を受けたら同意を新しい日で記録する。電話を断られた番号には、
 * 断られた日と理由（call_refusal）を、FAXを断られた番号には `fax_refusal` を記録する。一度記録した同意と拒否は消さず、日を
 * 前に戻さない。メールが届かなかった日（undeliverable_on）は、省けば同じアドレスの前の版から引き継ぎ、また届くようになれば
 * null で外す。アドレスを直した版には引き継がない。同じアドレスや番号の一致で人物を統合しない。誤って記録した連絡先は取消
 * （voided）にし、版を足さない。
 */
export class ContactChangeValue {
  readonly id
  readonly expected_revision
  readonly owner
  readonly channel
  readonly purpose
  readonly valid_from
  readonly valid_until
  readonly marketing_email
  readonly call_refusal
  readonly fax_refusal
  readonly undeliverable_on
  readonly status
  readonly reason

  constructor(props: Props) {
    const value = schema.parse(props)

    this.id = value.id
    this.expected_revision = value.expected_revision
    this.owner = value.owner
    this.channel = value.channel
    this.purpose = value.purpose
    this.valid_from = value.valid_from
    this.valid_until = value.valid_until
    this.marketing_email = value.marketing_email
    this.call_refusal = value.call_refusal
    this.fax_refusal = value.fax_refusal
    this.undeliverable_on = value.undeliverable_on
    this.status = value.status
    this.reason = value.reason

    Object.freeze(this)
  }

  /** この版を足した後の版の番号。 */
  get revision() {
    return this.expected_revision + 1
  }

  /** 項目が全て同じか。同じ依頼の再送を見分ける。 */
  equals(other: ContactChangeValue) {
    return sameJson(this, other)
  }

  /** 省いた、メールが届かなかった日に、前の版の日を引き継ぐ。アドレスを直した版には引き継がない。 */
  carriedFrom(previous: ContactChangeValue | null) {
    const isSameDestination =
      previous !== null &&
      ContactChangeValue.destinationOf(this.channel) ===
        ContactChangeValue.destinationOf(previous.channel)

    return this.with({
      undeliverable_on:
        this.undeliverable_on === undefined && isSameDestination
          ? previous.undeliverable_on
          : (this.undeliverable_on ?? null),
    })
  }

  /**
   * 登録で受けた宣伝のメールの同意と拒否、電話とFAXを断られた記録、メールが届かなかった日のうち、この版より新しいものを足した
   * 次の版。ほかの項目は変えない。足すものが無ければ null を返す。
   */
  absorb(
    registration: Pick<
      ContactChangeValue,
      "marketing_email" | "call_refusal" | "fax_refusal" | "undeliverable_on"
    >,
  ): ContactChangeValue | null {
    const consent = this.later(this.marketing_email?.consent, registration.marketing_email?.consent)
    const refusal = this.later(this.marketing_email?.refusal, registration.marketing_email?.refusal)
    const callRefusal = this.later(this.call_refusal, registration.call_refusal)
    const faxRefusal = this.later(this.fax_refusal, registration.fax_refusal)

    const isBouncedSince = (registration.undeliverable_on ?? "") > (this.undeliverable_on ?? "")

    if (
      consent === (this.marketing_email?.consent ?? null) &&
      refusal === (this.marketing_email?.refusal ?? null) &&
      callRefusal === this.call_refusal &&
      faxRefusal === this.fax_refusal &&
      !isBouncedSince
    ) {
      return null
    }

    return this.with({
      expected_revision: this.revision,
      marketing_email: consent || refusal ? { consent, refusal } : null,
      call_refusal: callRefusal,
      fax_refusal: faxRefusal,
      undeliverable_on: isBouncedSince ? registration.undeliverable_on : this.undeliverable_on,
      reason: undefined,
    })
  }

  /**
   * 手段と宛先が同じ連絡先を見分ける文字列。メールアドレスは大文字と小文字を、番号は `ContactRepository` の完全一致と同じ
   * 記号を区別しない。住所は、全ての項目が同じものだけを同じとみなす。
   */
  static destinationOf(this: void, channel: Props["channel"]) {
    switch (channel.type) {
      case "email":
        return `${channel.type}:${channel.address.toLowerCase()}`
      case "phone":
      case "fax":
        return `${channel.type}:${ContactChangeValue.plainNumber(channel.number).replace(/[ \-()+./ー]/gu, "")}`
      case "address":
        return `${channel.type}:${JSON.stringify([
          channel.country,
          channel.postal_code?.trim() ?? null,
          channel.region?.trim() ?? null,
          channel.city?.trim() ?? null,
          ...channel.lines.map((line) => line.trim()),
        ])}`
    }
  }

  /**
   * 番号の書き方をそろえ、書き方が違っても同じ番号として引けるようにする。全角の数字と記号を半角に、ハイフンの代わりに
   * 使われるダッシュ、マイナス、罫線をハイフンにし、画面から写したときに紛れる見えない文字を除く。
   */
  static plainNumber(this: void, number: string) {
    return number
      .normalize("NFKC")
      .replace(/[\u2010-\u2015\u2212\u2500]/gu, "-")
      .replace(/\p{Cf}/gu, "")
      .trim()
  }

  /**
   * 有効期間の形、住所に場所が書いてあること、宣伝のメールの同意と届かなかった日をメールアドレスだけが、電話を断られた記録を
   * 電話番号だけが、FAXを断られた記録をFAXの番号だけが持つことを確かめる。
   */
  static isConsistent(
    this: void,
    contact: {
      channel:
        | { type: "email" | "phone" | "fax" }
        | { type: "address"; region: string | null; city: string | null; lines: string[] }
      valid_from: string | null
      valid_until: string | null
      marketing_email: object | null
      call_refusal: object | null
      fax_refusal: object | null
      undeliverable_on?: string | null | undefined
    },
  ) {
    return (
      (contact.valid_from === null ||
        contact.valid_until === null ||
        contact.valid_from < contact.valid_until) &&
      (contact.channel.type !== "address" ||
        contact.channel.region !== null ||
        contact.channel.city !== null ||
        contact.channel.lines.length > 0) &&
      (contact.marketing_email === null || contact.channel.type === "email") &&
      (contact.call_refusal === null || contact.channel.type === "phone") &&
      (contact.fax_refusal === null || contact.channel.type === "fax") &&
      (!contact.undeliverable_on || contact.channel.type === "email")
    )
  }

  /** 日付のある二つの記録の新しい方。同じ日なら、持っている方を残す。 */
  private later<Dated extends Readonly<{ on: string }>>(
    held: Dated | null | undefined,
    received: Dated | null | undefined,
  ): Dated | null {
    return received && (!held || received.on > held.on) ? received : (held ?? null)
  }

  /** 渡した項目だけを替えた版。 */
  private with(changes: Partial<Props>) {
    return new ContactChangeValue({
      id: this.id,
      expected_revision: this.expected_revision,
      owner: this.owner,
      channel: this.channel,
      purpose: this.purpose,
      valid_from: this.valid_from,
      valid_until: this.valid_until,
      marketing_email: this.marketing_email,
      call_refusal: this.call_refusal,
      fax_refusal: this.fax_refusal,
      undeliverable_on: this.undeliverable_on,
      status: this.status,
      reason: this.reason,
      ...changes,
    })
  }
}
