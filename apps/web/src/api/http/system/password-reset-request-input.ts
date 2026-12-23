import { z } from "zod"

/** パスワード再設定メールの依頼。メールアドレスは前後の空白を除き、小文字にそろえてから確かめる。 */
export const passwordResetRequestInputSchema = z.object({
  email: z
    .preprocess(
      (value) => (typeof value === "string" ? value.trim().toLowerCase() : value),
      z.email(),
    )
    .pipe(
      z
        .string()
        .min(1)
        .max(255)
        .regex(/^[\x20-\x7e]+$/),
    ),
})
