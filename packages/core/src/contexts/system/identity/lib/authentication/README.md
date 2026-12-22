# 認証に使う値の検証

アカウント、外部識別子、トークンの項目を検証します。署名の確認とトークンの生成は隣の `auth` が担います。

identity-subject の `restoreIdentitySubject` を直接利用できます。

検証には `pnpm --dir apps/web exec vitest run system/identity/lib/authentication` を使います。
