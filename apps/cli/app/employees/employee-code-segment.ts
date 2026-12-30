import { UsageError } from "@/lib/errors"

/** hc は経路の変数をそのまま連結する。URL が取り除くドットだけの要素は使えない。 */
export function employeeCodeSegment(code: string): string {
  const value = code.trim()
  if (!value || value === "." || value === "..") {
    throw new UsageError("従業員コードが不正です")
  }
  return encodeURIComponent(value)
}
