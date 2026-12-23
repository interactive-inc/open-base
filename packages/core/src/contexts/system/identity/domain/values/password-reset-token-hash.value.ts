import type { z } from "zod"

/** 256-bit password reset tokenのSHA-256 digest。raw tokenは永続化しない。 */
export type PasswordResetTokenHash = string & z.core.$brand<"PasswordResetTokenHash">
