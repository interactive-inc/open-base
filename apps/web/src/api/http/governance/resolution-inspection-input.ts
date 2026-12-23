import { z } from "zod"

const idSchema = z.uuid().lowercase()

const revisionSchema = z.number().int().min(0).max(2147483646)

const dateSchema = z.iso.date().refine((value) => value >= "1900-01-01", "date out of range")

/** 前後の空白を含めて受け取ったまま残す名前。空白だけの値は受け付けない。 */
const nameSchema = z
  .string()
  .min(1)
  .max(300)
  .refine((value) => value.trim().length > 0, "blank")

const text = (max: number) => z.string().trim().min(1).max(max)

/** 閲覧と謄写の請求の状態。 */
const resolutionInspectionStatusSchema = z.enum(["received", "complied", "refused"])

/**
 * 議事録か決議の省略の書面の閲覧と謄写の請求の版。請求の対象、請求者、種類、明らかにした理由、受け付けた日、裁判所の許可
 * の参照は最初の版から変えない。応じたか拒んだかを対応した日とともに記録し、拒んだときは理由を残す。拒むかどうかは人が
 * 判断し、この基盤は判定しない。
 */
export const resolutionInspectionInputSchema = z
  .strictObject({
    id: idSchema,
    expected_revision: revisionSchema,
    target: z.discriminatedUnion("type", [
      z.strictObject({ type: z.literal("minutes"), meeting_id: idSchema }),
      z.strictObject({
        type: z.literal("written_resolution"),
        written_resolution_id: idSchema,
      }),
    ]),
    requester: z.strictObject({
      /** 閲覧と謄写の請求をした人の区分。株主、債権者、親会社社員、その他。 */
      type: z.enum(["shareholder", "creditor", "parent_company_member", "other"]),
      /** 請求者の氏名か名称。受け取ったまま残し、株主名簿の記載とは結び付けない。 */
      name: nameSchema,
    }),
    /** 請求の種類。閲覧（inspection）と謄写（copy）。 */
    kinds: z
      .array(z.enum(["inspection", "copy"]))
      .min(1)
      .max(2)
      .refine((values) => new Set(values).size === values.length, "duplicate"),
    stated_reason: text(3000),
    received_on: dateSchema,
    /** 裁判所の許可を得た請求では、その許可の参照（会社法318条5項、371条3項から5項、394条2項と3項）。 */
    court_permission: text(500).nullable(),
    /** 請求の状態。受け付けた、応じた、拒んだ。応じたか拒んだ請求には版を足さない。 */
    status: resolutionInspectionStatusSchema,
    responded_on: dateSchema.nullable(),
    refusal_reason: text(1000).nullable(),
    note: text(1000).nullable(),
  })
  .refine(
    (value) => (value.status === "received") === (value.responded_on === null),
    "a response has the responded date and a received request does not",
  )
  .refine(
    (value) => (value.status === "refused") === (value.refusal_reason !== null),
    "a refusal has a reason and other states have none",
  )
