import { z } from "zod"

const id = z.uuid().lowercase()

const revision = z.number().int().min(0).max(2147483646)

const text = (max: number) => z.string().trim().min(1).max(max)

/** 二つ目からの版の理由。最初の版では null。 */
const reason = text(1000).nullable()

/** 原本の添付。傷病の名称と部位は原本にだけ書く。 */
const document = z
  .strictObject({ attachment_id: id, sha256: z.string().regex(/^[0-9a-f]{64}$/u) })
  .nullable()

/** 労働災害の記録の一つの版。 */
export const accidentInputSchema = z
  .strictObject({
    id,
    expected_revision: revision,
    employee_id: z.string().regex(/^\S{1,128}$/),
    occurred_at: z.iso.datetime({ offset: true }),
    place: text(500),
    circumstances: text(5000),
    outcome: z.enum(["death", "absence", "no_absence"]),
    /** 休業の日数。休業のときだけ書き、決まっていなければ null。 */
    absence_days: z.number().int().min(1).max(36500).nullable(),
    document,
    /** 版を記録する会社の今日。 */
    recorded_on: z.iso.date(),
    status: z.enum(["recorded", "voided"]),
    reason,
  })
  .refine((value) => value.outcome === "absence" || value.absence_days === null, {
    message: "absence days only for absence",
    path: ["absence_days"],
  })
