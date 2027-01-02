---
name: 売上の計上から仕訳の下書きを作ること
slug: revenue-journal
kind: データ
status: 持つ
basis: 採用した判断
decided: 2027-01-02
keep: 計算
common: はい
truth: 基盤
stopped_by: 無い
universal: 2
use: 3
value: 3
replaceable: 2
leak: 2
risk: 高
audit: 4
upkeep: 1
source: 1
source_doc: decisions/049-put-projects-and-departments-on-lines
---

# 売上の計上から仕訳の下書きを作ること

## 理由

`REVENUE_JOURNAL_ACCOUNTS` を設定した導入先だけが、計上した月から仕訳の下書きを作る。記録した事実だけから一つに決まる。請求書の交付からの自動の下書きと同時には使えず、売上を二度数えない。2027年1月2日まで候補で、実装されたので持つに改めた。

## 見直す条件

一つの取引を、交付と計上の両方で仕訳にしたい会社が出たとき。

## 根拠

- [[decisions/049-put-projects-and-departments-on-lines]]
