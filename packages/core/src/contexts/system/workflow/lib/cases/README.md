# 案件と承認の照合

案件、提案と実行許可の識別子を検証し、保存された状態を復元します。変更の確定や権限の付与は扱いません。

system-case の `createSystemCaseId` を直接利用できます。

検証には `pnpm --dir apps/web exec vitest run system/workflow/lib/cases` を使います。
