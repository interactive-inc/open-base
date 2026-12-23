import { z } from "zod"
import { resolutionFieldsRules } from "@open-base/core/governance/resolution/lib/resolution-fields-rules"
import { meetingContentRules } from "@open-base/core/governance/resolution/lib/meeting-content-rules"
import { writtenResolutionContentRules } from "@open-base/core/governance/resolution/lib/written-resolution-content-rules"

/** 閲覧と謄写の請求の状態。 */
export const resolutionInspectionStatusSchema = z.enum(["received", "complied", "refused"])

/**
 * 議事録の署名の記録。出席した取締役か監査役が、議事録の下書きの版に署名か記名押印か電子署名をしたことを、外で検証した
 * 結果とともに残す。この基盤は署名も検証もせず、添付の識別子、ハッシュ、検証の結果、検証した者と日時を受け取ったまま
 * 残す。追記だけで、同じ人の後の記録が前の記録に代わる。
 */
export const minutesSignatureInputSchema = z.strictObject({
  id: resolutionFieldsRules.id,
  expected_revision: z.literal(0),
  meeting_id: resolutionFieldsRules.id,
  minutes_revision: z.number().int().min(1).max(2147483647),
  attendee_id: resolutionFieldsRules.id,
  /** 署名の方法。署名、記名押印、電子署名。電磁的記録の議事録は電子署名（施行規則225条）、書面は署名か記名押印。 */
  method: z.enum(["signature", "name_and_seal", "electronic_signature"]),
  verification: z.strictObject({
    attachment_id: resolutionFieldsRules.id,
    sha256: resolutionFieldsRules.sha256,
    /** 外から受け取った検証の結果。 */
    outcome: z.enum(["verified", "failed"]),
    /** 検証した者。電子署名の検証の仕組みの名前か、確かめた人。 */
    verifier: resolutionFieldsRules.text(200),
    verified_at: resolutionFieldsRules.instant,
  }),
  note: resolutionFieldsRules.text(1000).nullable(),
})

/**
 * 決議の省略に関する定款の定めの版。取締役会の決議の省略（会社法370条）を定款で定めたかを、有効日と定款の条の参照とともに
 * 版で持つ。有効日は前の版より前にしない。定款の解釈はしない。
 */
export const resolutionArticlesInputSchema = z.strictObject({
  expected_revision: resolutionFieldsRules.revision,
  board_written_resolution: z.boolean(),
  effective_on: resolutionFieldsRules.date,
  /** 定款の条の参照。第何条など。 */
  article_reference: resolutionFieldsRules.text(300),
  document: resolutionFieldsRules.resolutionAttachmentSchema.nullable(),
  reason: resolutionFieldsRules.text(1000),
})

/**
 * 議事録か決議の省略の書面の閲覧と謄写の請求の版。請求の対象、請求者、種類、明らかにした理由、受け付けた日、裁判所の許可
 * の参照は最初の版から変えない。応じたか拒んだかを対応した日とともに記録し、拒んだときは理由を残す。拒むかどうかは人が
 * 判断し、この基盤は判定しない。
 */
export const resolutionInspectionInputSchema = z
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
      /** 閲覧と謄写の請求をした人の区分。株主、債権者、親会社社員、その他。 */
      type: z.enum(["shareholder", "creditor", "parent_company_member", "other"]),
      /** 請求者の氏名か名称。受け取ったまま残し、株主名簿の記載とは結び付けない。 */
      name: resolutionFieldsRules.asGiven(300),
    }),
    /** 請求の種類。閲覧（inspection）と謄写（copy）。 */
    kinds: resolutionFieldsRules.distinct(z.enum(["inspection", "copy"]), 1, 2),
    stated_reason: resolutionFieldsRules.text(3000),
    received_on: resolutionFieldsRules.date,
    /** 裁判所の許可を得た請求では、その許可の参照（会社法318条5項、371条3項から5項、394条2項と3項）。 */
    court_permission: resolutionFieldsRules.text(500).nullable(),
    /** 請求の状態。受け付けた、応じた、拒んだ。応じたか拒んだ請求には版を足さない。 */
    status: resolutionInspectionStatusSchema,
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

/**
 * 決議の省略への意思表示の記録。対象者ごとの同意か、監査役の異議を、届いた日時、書面か電磁的記録か、その書面の添付とともに
 * 残す。追記だけで、一人に一つ。最後の同意が届いた日時を決議の日時とし、一人でも同意していなければ決議にしない。
 */
export const writtenConsentInputSchema = z.strictObject({
  id: resolutionFieldsRules.id,
  expected_revision: z.literal(0),
  written_resolution_id: resolutionFieldsRules.id,
  /** 同意した提案の版。 */
  proposal_revision: z.number().int().min(1).max(2147483647),
  /** 対象者か監査役の識別子。 */
  target_id: resolutionFieldsRules.id,
  /** 意思表示の種類。対象者の同意と、監査役の異議。 */
  kind: z.enum(["consent", "objection"]),
  /** 意思表示が届いた日時。 */
  declared_at: resolutionFieldsRules.instant,
  form: z.enum(["paper", "electronic"]),
  document: resolutionFieldsRules.resolutionAttachmentSchema.nullable(),
  note: resolutionFieldsRules.text(1000).nullable(),
})

/**
 * 出席の方法。その場所、オンライン、電話、代理人、その他。代理人は株主だけが使う。施行規則72条3項1号と101条3項1号
 * の、その場所にいない出席者の出席の方法として議事録に残す。
 */
const methodSchema = z.enum(["in_person", "online", "phone", "proxy", "other"])

/**
 * 会議の出席者。取締役、監査役、会計参与はCompanyの役員等の任期を指し、株主は株主名簿の記載を指す。どちらも保存するときに
 * 会議の日の版を固定する。従業員でない社外取締役と社外監査役も任期で出席する。台帳にいない出席者（会計監査人、招いた人
 * など）は名前と立場を受け取ったまま残す。識別子は議長、議事録を作った人、署名、特別の利害関係を指すために使い、版を
 * またいで同じ人に同じ識別子を使う。
 */
const attendeeSchema = z
  .discriminatedUnion("kind", [
    z.strictObject({
      id: resolutionFieldsRules.id,
      kind: z.literal("director"),
      officer_id: resolutionFieldsRules.companyId,
      method: methodSchema,
    }),
    z.strictObject({
      id: resolutionFieldsRules.id,
      kind: z.literal("auditor"),
      officer_id: resolutionFieldsRules.companyId,
      method: methodSchema,
    }),
    z.strictObject({
      id: resolutionFieldsRules.id,
      kind: z.literal("accounting_advisor"),
      officer_id: resolutionFieldsRules.companyId,
      /** 会計参与が監査法人か税理士法人のとき、その職務を行うべき社員の氏名（会社法376条1項）。受け取ったまま残す。 */
      member_name: resolutionFieldsRules.asGiven(300).nullable(),
      method: methodSchema,
    }),
    z.strictObject({
      id: resolutionFieldsRules.id,
      kind: z.literal("shareholder"),
      shareholder_id: resolutionFieldsRules.id,
      method: methodSchema,
      /** 代理人の名前。代理人による出席のときだけ持つ。 */
      proxy_name: resolutionFieldsRules.asGiven(300).nullable(),
    }),
    z.strictObject({
      id: resolutionFieldsRules.id,
      kind: z.literal("other"),
      name: resolutionFieldsRules.asGiven(300),
      /** 会計監査人、招いた人などの立場。 */
      capacity: resolutionFieldsRules.text(200),
      method: methodSchema,
    }),
  ])
  .refine(
    (attendee) =>
      attendee.kind === "shareholder"
        ? (attendee.method === "proxy") === (attendee.proxy_name !== null)
        : attendee.method !== "proxy",
    "only a shareholder attends by proxy and a proxy has a name",
  )

const agendaItemSchema = z.strictObject({
  id: resolutionFieldsRules.id,
  number: z.number().int().min(1).max(999),
  title: resolutionFieldsRules.text(300),
  /** 議題の種類。決議を求める議案（resolution）と、報告だけの事項（report）。 */
  kind: z.enum(["resolution", "report"]),
  /** 議案を出した人。取締役会、株主など。受け取ったまま残す。 */
  proposer: resolutionFieldsRules.text(200).nullable(),
})

/**
 * 株主総会、取締役会か監査役会の版。会議体、日時、場所か方法、議長、出席者、議題を持つ。会議体は最初の版から変えない。
 * 出席する取締役、監査役、会計参与はCompanyの役員等の任期、株主は株主名簿の記載を指し、会議の日の版を保存するときに
 * 固定する。監査役会では任期を指す出席者を監査役に限る。
 * 議長は出席者の一人で、代表取締役かどうかは問わない。会議を開く手続きが適法か、定足数を満たすか、会計参与の出席が
 * 必要な会議かは判定しない。
 */
export const meetingInputSchema = z
  .strictObject({
    id: resolutionFieldsRules.id,
    expected_revision: resolutionFieldsRules.revision,
    body: z.enum(["shareholders", "board", "audit_board"]),
    title: resolutionFieldsRules.text(200),
    held_on: resolutionFieldsRules.date,
    /** 開会の時刻。会社の時刻で受け取る。 */
    opened_at: resolutionFieldsRules.time,
    /** 閉会の時刻。開催する前は持たない。 */
    closed_at: resolutionFieldsRules.time.nullable(),
    /** 開催した場所。オンラインだけで開くときは持たない。 */
    place: resolutionFieldsRules.text(300).nullable(),
    /** オンラインや電話で参加させる方法の説明。 */
    online_method: resolutionFieldsRules.text(300).nullable(),
    chair_attendee_id: resolutionFieldsRules.id.nullable(),
    /** 出席者は200人まで。 */
    attendees: z.array(attendeeSchema).max(200),
    agenda: z.array(agendaItemSchema).min(1).max(100),
    status: z.enum(["scheduled", "held", "cancelled"]),
    reason: resolutionFieldsRules.text(1000),
  })
  .superRefine(meetingContentRules.check)

/**
 * 議題ごとの決議の結果の版。記録の識別子は議題の識別子。可決、否決、取り下げ、報告を、任意の賛否の数とともに記録する。
 * 決議が有効か、定足数と賛成の数が足りるかは判定せず、決まったことだけを残す。
 */
export const meetingResolutionInputSchema = z
  .strictObject({
    /** 記録の識別子は議題の識別子。 */
    agenda_item_id: resolutionFieldsRules.id,
    meeting_id: resolutionFieldsRules.id,
    expected_revision: resolutionFieldsRules.revision,
    /** 議題ごとの結果。可決、否決、取り下げ、報告。 */
    result: z.enum(["adopted", "rejected", "withdrawn", "reported"]),
    /** 賛成、反対、棄権の数。任意で、数え方は判定しない。 */
    votes: z
      .strictObject({
        for: z.number().int().min(0).max(1_000_000_000_000),
        against: z.number().int().min(0).max(1_000_000_000_000),
        abstained: z.number().int().min(0).max(1_000_000_000_000),
      })
      .nullable(),
    /** 決議について特別の利害関係を持つ取締役の出席者の識別子（施行規則101条3項5号）。 */
    special_interest_attendee_ids: resolutionFieldsRules.distinct(resolutionFieldsRules.id, 0, 50),
    /** 議事の経過の要領。 */
    summary: resolutionFieldsRules.text(5000).nullable(),
    reason: resolutionFieldsRules.text(1000),
  })
  .refine(
    (value) => value.votes === null || value.result === "adopted" || value.result === "rejected",
    "votes only for an adopted or rejected item",
  )

/**
 * 議事録の版。記録の識別子は会議の識別子。下書きを重ねて、最後の下書きと同じ内容の確定の版を足す。確定した版は変えず、
 * 訂正は理由を付けた下書きから始める。取締役会の議事録は、出席した取締役と監査役の全員について、確定する下書きの版に
 * 検証の済んだ署名の記録がそろうまで確定できない。記載事項が法令に足りるかは判定しない。
 */
export const minutesInputSchema = z.strictObject({
  /** 記録の識別子は会議の識別子。 */
  meeting_id: resolutionFieldsRules.id,
  expected_revision: resolutionFieldsRules.revision,
  /** 議事録の状態。下書きと確定。確定した版は変えず、訂正は理由を付けた新しい版にする。 */
  status: z.enum(["draft", "confirmed"]),
  /** 議事録を作る形。書面と電磁的記録。 */
  form: z.enum(["paper", "electronic"]),
  /** 議事の経過の要領とその結果。 */
  proceedings: resolutionFieldsRules.text(20000),
  /** 法令の規定により述べられた意見か発言の概要。 */
  statements: resolutionFieldsRules.text(20000).nullable(),
  /**
   * 議事録の作成に係る職務を行った取締役の出席者の識別子（株主総会は施行規則72条3項6号）。監査役会の議事録の記載事項
   * （109条3項）には無いので、監査役会では持たない。
   */
  author_attendee_id: resolutionFieldsRules.id.nullable(),
  /** 招集の経緯など、その他に議事録に残す事項。 */
  notes: resolutionFieldsRules.text(5000).nullable(),
  /** 議事録の原本。Systemの添付の識別子とハッシュ。 */
  original: resolutionFieldsRules.resolutionAttachmentSchema.nullable(),
  /** 確定した版を訂正する理由。訂正の版とその下書きだけが持つ。 */
  correction_reason: resolutionFieldsRules.text(1000).nullable(),
})

const targetSchema = z.discriminatedUnion("kind", [
  z.strictObject({
    id: resolutionFieldsRules.id,
    kind: z.literal("director"),
    officer_id: resolutionFieldsRules.companyId,
  }),
  z.strictObject({
    id: resolutionFieldsRules.id,
    kind: z.literal("shareholder"),
    shareholder_id: resolutionFieldsRules.id,
  }),
])

/**
 * 決議の省略の提案の版。会議を開かずに、対象者の全員が書面か電磁的記録で同意したときに決議があったとみなす（会社法319条、
 * 370条）。提案の内容、提案した人、対象者を持ち、対象者と提案した人は提案した日の版を固定する。同意が一つでも記録された
 * 提案は取り下げのほかに版を足さない。取締役会の提案は、提案した日に有効な定款の定めを求める。
 */
export const writtenResolutionInputSchema = z
  .strictObject({
    id: resolutionFieldsRules.id,
    expected_revision: resolutionFieldsRules.revision,
    /** 決議を省略できる会議体（会社法319条、370条）。監査役会の決議は省略できないので含めない。 */
    body: z.enum(["shareholders", "board"]),
    proposed_on: resolutionFieldsRules.date,
    /** 提案した人。取締役はCompanyの取締役の任期、株主は株主名簿の記載を指す。 */
    proposer: z.discriminatedUnion("kind", [
      z.strictObject({ kind: z.literal("director"), officer_id: resolutionFieldsRules.companyId }),
      z.strictObject({ kind: z.literal("shareholder"), shareholder_id: resolutionFieldsRules.id }),
    ]),
    subject: resolutionFieldsRules.text(300),
    /** 提案の内容。 */
    content: resolutionFieldsRules.text(20000),
    /** 同意を求める対象者。取締役会では議決に加われる取締役、株主総会では議決権を持つ株主。1000人まで。 */
    targets: z.array(targetSchema).min(1).max(1000),
    /** 取締役会の提案について異議を述べうる監査役（会社法370条）。Companyの監査役の任期を指す。 */
    auditors: z
      .array(
        z.strictObject({
          id: resolutionFieldsRules.id,
          officer_id: resolutionFieldsRules.companyId,
        }),
      )
      .max(meetingContentRules.MAX_MEETING_OFFICERS),
    /** 決議の省略の提案の状態。提案中と取り下げ。 */
    status: z.enum(["proposed", "withdrawn"]),
    reason: resolutionFieldsRules.text(1000),
  })
  .superRefine(writtenResolutionContentRules.check)
