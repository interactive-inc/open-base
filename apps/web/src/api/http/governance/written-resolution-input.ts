import { z } from "zod"
import { WrittenResolutionValue } from "@open-base/core/governance/resolution/domain/values/written-resolution.value"

const idSchema = z.uuid().lowercase()

const revisionSchema = z.number().int().min(0).max(2147483646)

const dateSchema = z.iso.date().refine((value) => value >= "1900-01-01", "date out of range")

/** Companyの役員等の任期の識別子。 */
const officerIdSchema = z.string().regex(/^\S{1,255}$/u)

const text = (max: number) => z.string().trim().min(1).max(max)

const targetSchema = z.discriminatedUnion("kind", [
  z.strictObject({
    id: idSchema,
    kind: z.literal("director"),
    officer_id: officerIdSchema,
  }),
  z.strictObject({
    id: idSchema,
    kind: z.literal("shareholder"),
    shareholder_id: idSchema,
  }),
])

/**
 * 決議の省略の提案の版。会議を開かずに、対象者の全員が書面か電磁的記録で同意したときに決議があったとみなす（会社法319条、
 * 370条）。提案の内容、提案した人、対象者を持ち、対象者と提案した人は提案した日の版を固定する。同意が一つでも記録された
 * 提案は取り下げのほかに版を足さない。取締役会の提案は、提案した日に有効な定款の定めを求める。
 */
export const writtenResolutionInputSchema = z
  .strictObject({
    id: idSchema,
    expected_revision: revisionSchema,
    /** 決議を省略できる会議体（会社法319条、370条）。監査役会の決議は省略できないので含めない。 */
    body: z.enum(["shareholders", "board"]),
    proposed_on: dateSchema,
    /** 提案した人。取締役はCompanyの取締役の任期、株主は株主名簿の記載を指す。 */
    proposer: z.discriminatedUnion("kind", [
      z.strictObject({ kind: z.literal("director"), officer_id: officerIdSchema }),
      z.strictObject({ kind: z.literal("shareholder"), shareholder_id: idSchema }),
    ]),
    subject: text(300),
    /** 提案の内容。 */
    content: text(20000),
    /** 同意を求める対象者。取締役会では議決に加われる取締役、株主総会では議決権を持つ株主。1000人まで。 */
    targets: z.array(targetSchema).min(1).max(1000),
    /** 取締役会の提案について異議を述べうる監査役（会社法370条）。Companyの監査役の任期を指す。 */
    auditors: z
      .array(
        z.strictObject({
          id: idSchema,
          officer_id: officerIdSchema,
        }),
      )
      .max(100),
    /** 決議の省略の提案の状態。提案中と取り下げ。 */
    status: z.enum(["proposed", "withdrawn"]),
    reason: text(1000),
  })
  .superRefine((value, context) => {
    for (const message of WrittenResolutionValue.problemsOf(value)) {
      context.addIssue({ code: "custom", message })
    }
  })
