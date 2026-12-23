import { z } from "zod"

export type PasswordResetTokenHash = z.infer<typeof passwordResetTokenHashSchema>

/** 256-bit password reset tokenのSHA-256 digest。raw tokenは永続化しない。 */
export const passwordResetTokenHashSchema = z
  .string()
  .regex(/^[a-f0-9]{64}$/)
  .brand<"PasswordResetTokenHash">()
