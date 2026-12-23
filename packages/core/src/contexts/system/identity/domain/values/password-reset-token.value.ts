import { generateOpaqueToken } from "@open-base/core/lib/crypto/generate-opaque-token"
import { toSha256Hex } from "@open-base/core/lib/crypto/to-sha256-hex"
import type { PasswordResetTokenHash } from "@open-base/core/system/identity/domain/values/password-reset-token-hash.value"
import { z } from "zod"

const hashSchema = z
  .string()
  .regex(/^[a-f0-9]{64}$/)
  .brand<"PasswordResetTokenHash">()

type Props = Readonly<{ value: string }>

/** 本人へメールで一度だけ届けるpassword reset token。保存にはhashだけを使う。 */
export class PasswordResetTokenValue {
  readonly value

  constructor(props: Props) {
    this.value = props.value
    Object.freeze(this)
  }

  static generate(): PasswordResetTokenValue {
    return new PasswordResetTokenValue({ value: generateOpaqueToken() })
  }

  /** portable Web Cryptoで一方向hash化する。 */
  async hash(): Promise<PasswordResetTokenHash | Error> {
    try {
      const parsed = hashSchema.safeParse(await toSha256Hex(this.value))

      return parsed.success ? parsed.data : new Error("failed to hash password reset token")
    } catch (caught) {
      return caught instanceof Error ? caught : new Error("failed to hash password reset token")
    }
  }
}
