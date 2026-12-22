# 権限とリスクの語彙

権限キー、ロールの形式と危険度の区分を定義します。利用者ごとの認可判定は扱いません。

iam-role の `iamRoleKeySchema` を直接利用できます。

検証には `pnpm --dir apps/web exec vitest run system/authorization/lib/access` を使います。
