/** 人のサインインに使う方式。配備ごとに `SIGN_IN_METHOD` でいずれか一つを選ぶ。 */
export type SignInMethod = "password" | "passkey" | "oidc"
