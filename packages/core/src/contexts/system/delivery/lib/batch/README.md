# バッチの実行状態

バッチ実行状態を検証します。処理の実行と再試行は扱いません。

system-batch-job-status の `systemBatchJobStatusSchema` を直接利用できます。

検証には `pnpm --dir apps/web exec vitest run system/delivery/lib/batch` を使います。
