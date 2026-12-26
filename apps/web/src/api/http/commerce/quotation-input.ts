import { z } from "zod"

const text = z.string().trim().min(1).max(200)
const revision = z.number().int().min(1).max(2147483647)
const money = z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER)
const line = z
  .strictObject({
    offering_id: z.uuid().lowercase(),
    offering_revision: revision,
    offering_name: text,
    plan_id: z.uuid().lowercase().optional(),
    quantity: z.number().int().positive(),
    /** 商品の料金から写した、値引きの前の単価。承認する人が、提示する単価と比べる。 */
    list_unit_minor: money.optional(),
    unit_minor: money,
    discount_minor: money,
  })
  .refine(
    (item) => item.list_unit_minor === undefined || item.plan_id !== undefined,
    "a list price needs a plan",
  )
  .refine(
    (item) =>
      Number.isSafeInteger(item.quantity * item.unit_minor) &&
      item.quantity * item.unit_minor >= item.discount_minor,
    "invalid line amount",
  )
export const quotationInputSchema = z
  .strictObject({
    id: z.uuid().lowercase(),
    expected_revision: z.number().int().min(0).max(2147483646),
    name: text,
    /** 会社が見積書に付ける番号。付けないなら省く。 */
    number: text.optional(),
    opportunity_id: z.uuid().lowercase(),
    customer_id: z.uuid().lowercase(),
    customer_revision: revision,
    customer_name: text,
    /** 宛先の、社外の人物。 */
    recipient_person_id: z.uuid().lowercase().optional(),
    currency: z.string().regex(/^[A-Z]{3}$/),
    /** 使った価格表。標準価格を使ったなら省く。 */
    price_list_id: z.uuid().lowercase().optional(),
    /** 見積書に書く日付。渡す日を先に書けるように、会社の今日より後も受ける。 */
    issued_on: z.iso.date().optional(),
    valid_through: z.iso.date(),
    /** 見積もった内容の契約の期間。月の数。 */
    term_months: z.number().int().min(1).optional(),
    lines: z.array(line).min(1),
    total_minor: money,
    /** 値引きの理由。承認する人が読む。 */
    discount_reason: z.string().trim().min(1).optional(),
    terms: z.string().trim().min(1),
    status: z.enum(["draft", "submitted", "withdrawn"]),
    reason: z.string().trim().min(1).max(1000),
  })
  .refine(
    (quote) =>
      quote.lines.reduce(
        (sum, item) => sum + (item.quantity * item.unit_minor - item.discount_minor),
        0,
      ) === quote.total_minor,
    "quotation total mismatch",
  )
  .refine(
    (quote) => quote.issued_on === undefined || quote.issued_on <= quote.valid_through,
    "issued after the end of validity",
  )
