# 商品・サービス

自社が提供する商品・サービスの名称、コード、種別、提供状態、プランごとの価格と、価格表を所有する。他の業務contextから独立し、Systemの認可、Companyの在籍確認を使う。

- 商品・サービスは危険度の低い記録なので、版の理由を省け、全ての版ごと消せる（`.docs/decisions/013-low-value-records-are-loose.md`）。削除は読んだ最新の版を前提にする。保存、閲覧、削除のログは残さない（`.docs/decisions/015-work-records-leave-no-log.md`）。
- 在庫の品目、見積、受注、案件のどれかの版が商品を指していれば消さない。入口（`apps/web/src/routes/catalog.offerings.$offering.ts`）が、それぞれの公開する `interface/queries/is-offering-referenced-by-*` で読み、どれかが指していれば `isReferenced` を真にして渡す（`offering_referenced`）。
- 価格表は名前と使用中かどうかだけを持ち、金額はプランの価格が `price_list_id` で指して持つ（`.docs/decisions/037-price-lists-hold-only-a-name.md`）。商品と同じ低い記録として扱う。商品のどれかの版が指す価格表の削除はtriggerが拒否し、見積が指すかは入口（`apps/web/src/routes/catalog.price-lists.$priceList.ts`）が読んで渡す（`price_list_referenced`）。
- 見積には、価格表が使用中か（`interface/queries/is-price-list-active`）と、明細に写した単価が今日の価格と同じか（`interface/queries/are-list-prices-correct`）を答える。
