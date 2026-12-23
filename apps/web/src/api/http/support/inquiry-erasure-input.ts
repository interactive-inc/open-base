import { z } from "zod"

const id = z.uuid().lowercase()

/** 問い合わせの内容の消去。理由は自由記述にせず、区分で渡す。 */
export const inquiryErasureInputSchema = z.strictObject({
  inquiry_id: id,
  basis: z.enum(["retention_expired", "individual_number"]),
})
