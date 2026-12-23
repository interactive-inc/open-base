import { identitySubjectSchema } from "@open-base/core/system/identity/lib/identity-subject"
import { z } from "zod"

/** パスワード再設定メールの依頼。メールアドレスは前後の空白を除き、小文字にそろえてから確かめる。 */
export const passwordResetRequestInputSchema = z.object({
  email: z
    .preprocess(
      (value) => (typeof value === "string" ? value.trim().toLowerCase() : value),
      z.email(),
    )
    .pipe(identitySubjectSchema),
})

/** 受け取ったtokenで新しいパスワードに変える依頼。 */
export const passwordResetInputSchema = z.object({
  token: z.string().regex(/^[a-f0-9]{64}$/),
  new_password: z.string().min(12).max(200),
})
