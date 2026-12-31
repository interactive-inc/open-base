const WINDOW_MS = 15 * 60 * 1000
const MAX_ATTEMPTS = 10
// 別の接続元からも使う本人と、同じ接続元を使う複数人がいるため上限を分ける。
const MAX_ATTEMPTS_PER_ACCOUNT = MAX_ATTEMPTS * 2
const MAX_ATTEMPTS_PER_IP = 50

/** 認証の試行を数える期間、記録できる文字列、記録の前後での上限判定。 */
export class LoginAttemptLimitService {
  /** この時刻より後の試行だけを数える。 */
  windowStart(now: number): Date {
    return new Date(now - WINDOW_MS)
  }

  /** SQLite の length が途中で止まる NUL を含む値は保存しない。 */
  accepts(value: string, field: "identifier" | "ip"): boolean {
    const maxLength = field === "identifier" ? 2048 : 255

    return value.length >= 1 && value.length <= maxLength && !value.includes("\u0000")
  }

  /** 記録する前なら、これから加える一件も上限に収まる必要がある。 */
  limited(total: number, phase: "before" | "after"): boolean {
    return phase === "before" ? total >= MAX_ATTEMPTS : total > MAX_ATTEMPTS
  }

  /** 同じバッチで今回の一件を含めて数えた結果。複数の上限を超えた場合は接続元を優先する。 */
  afterLogin(
    pairTotal: number,
    accountTotal: number,
    ipTotal: number,
  ): "network" | "account" | null {
    if (this.limited(pairTotal, "after") || ipTotal > MAX_ATTEMPTS_PER_IP) {
      return "network"
    }

    return accountTotal > MAX_ATTEMPTS_PER_ACCOUNT ? "account" : null
  }
}
