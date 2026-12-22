# 会社台帳の権限

会社、組織、従業員、役員の権限キーは `company-permission-key.ts` の `COMPANY_PERMISSION_KEYS` から参照する。Company 内で対応する権限の値が必要なときは `company-permission.ts` の `CompanyPermission` を使う。主体への付与、判断資格の確認、DB操作は扱わない。

`pnpm --dir apps/web exec vitest run company-permission-key.test.ts` で重複と両者の対応を検証する。
