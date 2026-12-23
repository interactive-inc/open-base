type Props = Readonly<{ value: string }>
export class LoginRateLimitKeyValue {
  readonly value: string
  private constructor(props: Props) {
    this.value = props.value

    Object.freeze(this)
  }

  static login(ip: string | null, normalizedIdentifier: string): LoginRateLimitKeyValue {
    return new LoginRateLimitKeyValue({
      value: `${LoginRateLimitKeyValue.ipPart(ip)}|${normalizedIdentifier}`,
    })
  }

  /**
   * 認証済みの利用者が自分のパスワードを再入力する操作 (再認証・パスワード変更) の試行キー。
   * 盗まれたセッションからの総当たりを Account 単位で止めるため IP を含めない。名前空間を分けて
   * ログインの識別子 (メール・社員番号) と同じ行を数えないようにする。
   */
  static passwordReauthentication(accountId: string): LoginRateLimitKeyValue {
    return new LoginRateLimitKeyValue({ value: `password-reauthentication|${accountId}` })
  }

  toString(): string {
    return this.value
  }

  private static ipPart(ip: string | null): string {
    return ip !== null && ip.length > 0 ? ip : "anonymous"
  }
}
