import { z } from "zod"
import { MeetingChangeValue } from "@open-base/core/governance/resolution/domain/values/meeting-change.value"

const idSchema = z.uuid().lowercase()

const revisionSchema = z.number().int().min(0).max(2147483646)

const dateSchema = z.iso.date().refine((value) => value >= "1900-01-01", "date out of range")

const timeSchema = z.string().regex(/^(?:[01][0-9]|2[0-3]):[0-5][0-9]$/u, "time")

/** Companyの役員等の任期の識別子。 */
const officerIdSchema = z.string().regex(/^\S{1,255}$/u)

/** 前後の空白を含めて受け取ったまま残す名前。空白だけの値は受け付けない。 */
const nameSchema = z
  .string()
  .min(1)
  .max(300)
  .refine((value) => value.trim().length > 0, "blank")

const text = (max: number) => z.string().trim().min(1).max(max)

/** 会議体。株主総会（shareholders）、取締役会（board）、監査役会（audit_board）。 */
const meetingBodySchema = z.enum(["shareholders", "board", "audit_board"])

/** 会議の状態。予定、開催した、取りやめた。取りやめた会議には版を足さない。 */
const meetingStatusSchema = z.enum(["scheduled", "held", "cancelled"])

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
      id: idSchema,
      kind: z.literal("director"),
      officer_id: officerIdSchema,
      method: methodSchema,
    }),
    z.strictObject({
      id: idSchema,
      kind: z.literal("auditor"),
      officer_id: officerIdSchema,
      method: methodSchema,
    }),
    z.strictObject({
      id: idSchema,
      kind: z.literal("accounting_advisor"),
      officer_id: officerIdSchema,
      /** 会計参与が監査法人か税理士法人のとき、その職務を行うべき社員の氏名（会社法376条1項）。受け取ったまま残す。 */
      member_name: nameSchema.nullable(),
      method: methodSchema,
    }),
    z.strictObject({
      id: idSchema,
      kind: z.literal("shareholder"),
      shareholder_id: idSchema,
      method: methodSchema,
      /** 代理人の名前。代理人による出席のときだけ持つ。 */
      proxy_name: nameSchema.nullable(),
    }),
    z.strictObject({
      id: idSchema,
      kind: z.literal("other"),
      name: nameSchema,
      /** 会計監査人、招いた人などの立場。 */
      capacity: text(200),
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
  id: idSchema,
  number: z.number().int().min(1).max(999),
  title: text(300),
  /** 議題の種類。決議を求める議案（resolution）と、報告だけの事項（report）。 */
  kind: z.enum(["resolution", "report"]),
  /** 議案を出した人。取締役会、株主など。受け取ったまま残す。 */
  proposer: text(200).nullable(),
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
    id: idSchema,
    expected_revision: revisionSchema,
    body: meetingBodySchema,
    title: text(200),
    held_on: dateSchema,
    /** 開会の時刻。会社の時刻で受け取る。 */
    opened_at: timeSchema,
    /** 閉会の時刻。開催する前は持たない。 */
    closed_at: timeSchema.nullable(),
    /** 開催した場所。オンラインだけで開くときは持たない。 */
    place: text(300).nullable(),
    /** オンラインや電話で参加させる方法の説明。 */
    online_method: text(300).nullable(),
    chair_attendee_id: idSchema.nullable(),
    /** 出席者は200人まで。 */
    attendees: z.array(attendeeSchema).max(200),
    agenda: z.array(agendaItemSchema).min(1).max(100),
    status: meetingStatusSchema,
    reason: text(1000),
  })
  .superRefine((value, context) => {
    for (const message of MeetingChangeValue.problemsOf(value)) {
      context.addIssue({ code: "custom", message })
    }
  })
