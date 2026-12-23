import { z } from "zod"

const id = z.uuid().lowercase()

const revision = z.number().int().min(0).max(2147483646)

const date = z.iso.date().refine((value) => value >= "1900-01-01", "date out of range")

const text = (max: number) => z.string().trim().min(1).max(max)

/** 前後の空白を含めて受け取ったまま残す文字列。空白だけの値は受け付けない。 */
const asGiven = (max: number) =>
  z
    .string()
    .min(1)
    .max(max)
    .refine((value) => value.trim().length > 0, "blank")

/** 重なりの無い一覧。 */
const distinct = <T extends z.ZodType>(item: T, min: number, max: number) =>
  z
    .array(item)
    .min(min)
    .max(max)
    .refine(
      (values) => new Set(values.map((value) => JSON.stringify(value))).size === values.length,
      "duplicate",
    )

/** 閲覧と謄写の請求の状態。 */
const shareholderInspectionStatusSchema = z.enum(["received", "complied", "refused"])

/**
 * 株主名簿の閲覧と謄写の請求の版。請求者の区分と名前、請求の種類、明らかにした理由、受け付けた日は最初の版から変え
 * ない。応じたか拒んだかは対応した日とともに記録し、拒んだときは125条3項の事由を一つ選ぶ。対応した人は記録した人の
 * アカウントで持つ。拒むかどうかは人が判断し、この基盤は判定しない。
 */
export const shareholderInspectionInputSchema = z
  .strictObject({
    id,
    expected_revision: revision,
    requester: z.strictObject({
      /** 閲覧と謄写の請求をした人の区分。株主、債権者、その他（親会社社員など）。 */
      type: z.enum(["shareholder", "creditor", "other"]),
      /** 請求者の氏名か名称。受け取ったまま残し、株主の記載とは結び付けない。 */
      name: asGiven(300),
    }),
    /** 請求の種類。閲覧（inspection）と謄写（copy）。 */
    kinds: distinct(z.enum(["inspection", "copy"]), 1, 2),
    /** 請求者が明らかにした理由。 */
    stated_reason: text(3000),
    received_on: date,
    /** 請求の状態。受け付けた、応じた、拒んだ。応じたか拒んだ請求には版を足さない。 */
    status: shareholderInspectionStatusSchema,
    responded_on: date.nullable(),
    /**
     * 拒んだ事由。会社法125条3項の各号に限る。
     *
     * - `purpose_other_than_rights` は1号。権利の確保又は行使に関する調査以外の目的。
     * - `obstruction_or_common_interest` は2号。業務の遂行を妨げ、又は株主の共同の利益を害する目的。
     * - `selling_information` は3号。知り得た事実を利益を得て第三者に通報するため。
     * - `sold_information_within_two_years` は4号。過去2年以内に知り得た事実を利益を得て第三者に通報したことがある。
     */
    refusal_reason: z
      .enum([
        "purpose_other_than_rights",
        "obstruction_or_common_interest",
        "selling_information",
        "sold_information_within_two_years",
      ])
      .nullable(),
    note: text(1000).nullable(),
  })
  .refine(
    (value) => (value.status === "received") === (value.responded_on === null),
    "a response has the responded date and a received request does not",
  )
  .refine(
    (value) => (value.status === "refused") === (value.refusal_reason !== null),
    "a refusal has one reason and other states have none",
  )
