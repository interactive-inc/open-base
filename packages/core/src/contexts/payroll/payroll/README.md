# 給与の結果

外の仕組みが計算した給与の結果を、一人の一回の支払ごとに所有する。計算、交付、支払、届出は持たない。理由は `.docs/decisions/051-receive-payroll-results.md` にある。

## 版と記録

- `payroll_result_revisions` に版を追記する。従業員、種類、期間は最初の版から変えず、取消の版は額を変えない。取り消した結果には版を足さない。
- `PayrollResultChangeValue.isConsistent` が、合計と項目の一致と、給与に労働日数と時間があることを確かめる。入口の入力の形も同じ関数を使う。
- 同じ従業員、種類、期間、支給日の結果は、保存の前に `PayrollResultRepository.isPaymentTaken` で断る。
- 従業員が台帳にいるかは、最初の版だけ、入口がCompanyの名簿で読んで真偽を渡す。退職した人も含む。

## 閲覧と監査

全員を読む権限の無い人には、入口が `employee_id` にその人自身を渡す。保存、一覧、月ごとの合計を、対象 `payroll_result` の監査に識別子と版だけで残す。額、項目の名前、検索語を残さない。

## データベースの保護

版の連番と、更新と削除の拒否は、名前が `_payroll_results.sql` で終わるmigrationのtriggerでも確かめる。索引は従業員と支給日から引く。

## 検証

合計の照合は `domain/values` の隣の単体試験、記録、訂正、取消、重複、本人だけの閲覧、合計、監査は `apps/web/src/routes/accounting.payroll.d1.test.ts` で確かめる。
