---
id: F810
name: 案件と商品の採算
slug: project-profits
aliases:
  - 案件の利益
  - 商品の粗利
  - 原価の集計
  - 時間単価
layer: business
context: profitability/profitability
status: 実装済
decision: 決定
risk: 中
tier: 任意
nature: 計算
keep: 計算
common: はい
truth: 基盤
universal: 2
use: 3
value: 3
replaceable: 1
leak: 3
audit: 3
upkeep: 1
source: 1
tables: 1
operations: 4
enablement: opt-in
feature_key: profitability
permissions:
  - profitability:read
  - profitability:write
  - project:read
  - offering:read
settings:
  - COMPANY_TIME_ZONE
laws:
  - GDPR
  - 個人情報保護法
retention: 導入先が定める
reviewed: 2027-01-02
---

# 案件と商品の採算

どの案件とどの商品で儲かっているかを、受注、売上の計上、購買、経費、工数、在庫の記録から計算する。計算した利益は保存せず、元の記録が直れば次に読む利益も変わる。決まりと理由は[[decisions/050-profit-is-computed-not-guessed|判断の記録]]にある。

## 持つ理由

- 持つ理由: どの仕事と商品で利益が出たかを、記録した事実から求めるために持つ。利益は保存せず、材料の記録を正本にする。
- 使わない方がよい場合: 工数や購買を案件に結ばない会社では、費用が抜けて利益が高く見える。

## できること

- 案件ごとに、売上、購買、経費、工数の原価と、見込みと実績の利益を一度に読む。状態で絞れる。
- 商品・サービスごとに、期間に受けた数量と額、出庫した原価、粗利を読む。
- 工数を原価に直す標準の時間単価を、会社に共通か案件ごとに、効く日を付けて登録し、直し、取り消す。
- APIは `GET /api/accounting/profitability/projects`、`GET /api/accounting/profitability/offerings`、`GET`・`POST /api/accounting/profitability/labor-rates`。MCPは `list_project_profits`、`list_offering_profits`、`list_labor_rates`、`save_labor_rate`。

費用を案件に付けるには、[[purchasing|購買]]、[[expenses|経費]]、[[journals|仕訳]]の明細で `project_id` を指定する。

## 案件の計算

| 欄                      | 中身                                                                                             |
| ----------------------- | ------------------------------------------------------------------------------------------------ |
| `revenue`               | 受注した額 `contracted_minor`、売上の計上の総額 `scheduled_minor`、計上済みの額 `recorded_minor` |
| `costs.purchases`       | 依頼中、発注済み、検収して受け入れた分の額                                                       |
| `costs.expenses`        | 承認した額と下書きの額。税込                                                                     |
| `costs.labor`           | 工数の分と、単価を掛けた額。単価の無い分は `unrated_minutes`                                     |
| `forecast_profit_minor` | 受注した額（無ければ売上の計上の総額）− 発注済みの購買 − 承認した経費 − これまでの工数の原価     |
| `actual_profit_minor`   | 計上済みの売上 − 受け入れた購買 − 承認した経費 − 工数の原価                                      |
| `posted`                | 案件を指す行のうち、計上した仕訳の収益と費用。同じ取引を二度数えないように、ほかの欄とは足さない |

- 受注の明細の一部の数量だけを引き受けた案件には、受注の額と、明細を元にした計上の額を数量の比で分け、円未満を切り捨てる。
- 見込みは、これから掛かる工数とまだ頼んでいない購買を含まない。残りの工数は[[client-project|案件]]の `remaining_minutes` で確かめる。
- 工数の原価は、作業日に効く案件の単価を使い、無ければ会社に共通の単価を使う。円未満は案件の合計に一度だけ切り捨てる。
- 契約を元にした売上の計上は、案件をたどれないので数えない。

## 商品の計算

- 期間は `from` と `to` の日で、両端を含む。受注は会社の時間帯で最初の版を記録した日で数え、取り消した受注は除く。
- 原価は、期間に出庫した数量と原価から平均を求め、受注した数量を掛ける。出庫の原価は、在庫の品目が選んだ評価の方法で求める。
- 商品ごとに在庫の評価を読むので、一度に返すのは20件まで。

## 業務の規則

- 足りない事実があれば、利益を推測せずに `null` にし、`unavailable` に理由を並べる。`labor_rate_missing`（単価の無い工数）、`foreign_currency`（円でない記録）、`revenue_missing`（売上が無い）、`inventory_issue_missing`（出庫が無い。サービスもこれになる）と、在庫の評価を断った理由。
- 税抜の売上の計上から税込の経費を引くときは、`mixes_price_basis` を真にする。利益は経費の消費税の分だけ小さく見える。
- 共通費は配らない。案件も部門も付いていない費用は、どの案件にも入らない。
- 責任者と担当者に限定した案件の採算と単価は、その人にだけ返す。
- 単価は会社か案件の標準にし、従業員は指さない。単価が一人の給与と同じになる使い方をしない。一人だけの会社と案件では、単価から給与が分かることに注意する。
- 同じ案件か会社に共通で、同じ日から効く単価は一つだけ（`labor_rate_effective_date_taken`）。単価の対象は最初の版から変えない。単価を上げるときは新しい日から効く単価を足す。前の単価を直すと、過ぎた月の採算も変わる。
- どれかの版が指す案件は消さない。単価は消さず、取り消す。
- 読んだ案件、商品、単価の識別子と版を監査に残し、額は残さない。

## 権限と危険度

`profitability:read` を持つ人は、購買や経費を一件ずつ読む権限が無くても、合計を読める。経営する人と案件を管理する人に限る。案件の採算には `project:read`、商品の粗利には `offering` の機能と `offering:read` も要る。機能のキーは `profitability` で、前提の `project` が無効なら無効になる。

危険度は中。取引条件と人件費の目安を含む。法定の帳簿ではなく、計算を誤っても元の記録は変わらないので、高にはしない。

## 法令と保守

- [[個人情報保護法]]と[[GDPR]]では、一人しか工数を付けていない案件の工数と原価は、その人の情報になり得る。誰の工数かは返さないが、読める人を絞る。
- 管理のための計算で、法人税の原価計算や工事進行基準の判定には使わない。

## 対象外

- 共通費の配賦、原価差異の分析、部品表からの製造原価。理由は[[scope/overhead-allocation|配賦]]、[[scope/industry-specific|製造の原価と差異]]。
- 利益からの評価、報酬、値付けの自動の決定。理由は[[scope/automatic-decision|人の処遇と取引の自動の決定]]。
- 外貨の換算。理由は[[scope/unproven-need|使う場面がまだ示されていないもの]]。
