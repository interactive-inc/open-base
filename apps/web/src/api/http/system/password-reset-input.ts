import { z } from "zod"

/** 受け取ったtokenで新しいパスワードに変える依頼。 */
export const passwordResetInputSchema = z.object({
  token: z.string().regex(/^[a-f0-9]{64}$/),
  new_password: z.string().min(12).max(200),
})
