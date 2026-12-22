import { hashPassword } from "@open-base/core/system/identity/lib/auth/hash-password"

/** 配備のpepperでパスワードをハッシュにする。計算の失敗は値で返す。 */
export class SystemPasswordHasher {
  readonly hash: (password: string) => Promise<string | Error>

  constructor(pepper: string) {
    this.hash = (password) =>
      hashPassword(password, pepper).catch((caught: unknown) =>
        caught instanceof Error ? caught : new Error("failed to hash System password"),
      )

    Object.freeze(this)
  }
}
