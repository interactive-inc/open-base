# 従業員の時点情報

従業員の期間情報を受け取り、指定日の在籍状態と所属の参照値に変換する。`to-employee-lifecycle-state.ts` で状態を組み立て、在籍状態と所属の解決は同じディレクトリの関数に分ける。

組織全体の整合性検査と判断資格の解決は `company/organization` が所有する。ここではDBやHTTPに接続しない。変更時はルートから `pnpm --dir apps/web exec vitest run packages/core/src/contexts/company/workforce/lib/workforce` で確認する。
