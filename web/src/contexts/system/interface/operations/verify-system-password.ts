import { verifyPassword } from "@system/lib/auth/verify-password"
import { decoySystemPasswordHash } from "@system/lib/auth/decoy-system-password-hash"

/** 未知・停止中の資格でも照合の負荷を払い、資格が無い場合は必ず拒否する。 */
export async function verifySystemPassword(
  password: string,
  stored: string | null,
  pepper: string,
) {
  const verified = await verifyPassword(password, stored ?? decoySystemPasswordHash, pepper)
  return stored !== null && verified
}
