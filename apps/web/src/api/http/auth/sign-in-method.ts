/** 人のサインインに使う方式。配備ごとに `SIGN_IN_METHOD` でいずれか一つを選ぶ。 */
export type SignInMethod = "password" | "passkey" | "oidc"

/**
 * `SIGN_IN_METHOD` を読む。未設定なら passkey にする。
 * 知らない値は設定の誤りとして null を返し、サインインを受け付けない。
 */
export function readSignInMethod(env: Readonly<Record<string, unknown>>): SignInMethod | null {
  const value = env.SIGN_IN_METHOD
  if (value === undefined || value === "") {
    return "passkey"
  }
  return value === "password" || value === "passkey" || value === "oidc" ? value : null
}
