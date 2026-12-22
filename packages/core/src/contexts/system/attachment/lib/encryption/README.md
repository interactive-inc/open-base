# 添付の暗号化

添付ごとの鍵を使って内容を暗号化し、復号と鍵の再包装を行います。オブジェクトの保存や消去は扱いません。

encrypt-attachment の `encryptAttachment` を直接利用できます。

検証には `pnpm --dir apps/web exec vitest run system/attachment/lib/encryption` を使います。
