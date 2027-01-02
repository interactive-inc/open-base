# 案件と商品の採算

工数を原価に直す標準の時間単価を所有し、ほかの業務が公開する照会を合わせて、案件と商品の利益を計算する。利益は保存しない。計算の決まりと理由は `.docs/decisions/050-profit-is-computed-not-guessed.md`、読む人のための説明は `.docs/features/accounting/project-profits.md` にある。

## 版と記録

- `labor_rate_revisions` に単価の版を追記する。対象の案件（会社に共通なら null）は最初の版から変えず、取り消した単価には版を足さない。
- 同じ対象と効く日の単価は、保存の前に `LaborRateRepository.isEffectiveDateTaken` で断るだけにする。同時に二つ登録されても、片方を取り消せば済む。

## 計算

- `interface/queries/read-project-profits` が案件のページを先に決め、受注、売上の計上、購買、経費、工数、仕訳の照会に識別子の一覧を一度に渡す。案件の数だけ問い合わせを繰り返さない。計算は `domain/services/project-profit.service` にあり、DBを読まない。
- `interface/queries/read-offering-profits` は、商品ごとに在庫の品目の評価を求める。問い合わせの数が品目の数に比例するので、入口が一度の件数を20に絞る。
- 見られる案件は `delivery/project` の照会が絞る。ここで案件の公開範囲を判断しない。

## 閲覧と監査

案件は `project_profit`、商品は `offering_profit`、単価は `labor_rate` を対象に、読んだ識別子と版だけを残す。額は残さない。

## 他のcontextへの公開

- `interface/queries/is-project-referenced-by-labor-rates` は、単価のどれかの版が案件を指すかを答える。案件を消す入口が使う。

## 検証

按分、単価の選び方、端数、答えない条件は `domain/services` の隣の単体試験、照会を合わせた結果、限定した案件、会社の日付の境目、監査は `apps/web/tests/accounting/profitability.d1.test.ts` で確かめる。
