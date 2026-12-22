# 記録の保全

保全の要求と検索条件、鍵の版を検証し、保全済みの記録から公開項目を取り出します。保存と開示の認可は扱いません。

record-storage-key-fingerprint の `recordStorageKeyFingerprintsSchema` を直接利用できます。

検証には `pnpm --dir apps/web exec vitest run system/record/lib/preservation` を使います。
