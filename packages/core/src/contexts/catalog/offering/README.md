# 商品・サービス

自社が提供する商品・サービスの名称、コード、種別、提供状態を所有する。他の業務contextから独立し、Systemの認可、Companyの在籍確認を使う。

- 商品・サービスは危険度の低い記録なので、版の理由を省け、全ての版ごと消せる（`.docs/decisions/013-low-value-records-are-loose.md`）。削除は読んだ最新の版を前提にする。保存、閲覧、削除のログは残さない（`.docs/decisions/015-work-records-leave-no-log.md`）。
- 在庫の品目、見積、受注、案件のどれかの版が商品を指していれば消さない。それぞれが公開する `interface/queries/require-offering-unreferenced-by-*` の文を、合成側（`apps/web/src/api/http/catalog/offering-deletion-guards.ts`）が削除と同じバッチに並べる（`offering_referenced`）。
