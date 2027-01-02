---
name: 出力、連携、外への発信
slug: output-and-integration
kind: 方針
status: 持たない
basis: 保守者の決定
decided: 2027-01-02
keep: 合わない
common: はい
truth: 外
stopped_by: 残すか
source_doc: decisions/044-product-independent-interfaces
---

# 出力、連携、外への発信

## 理由

基盤は、データベースとそれを支えるシステムに集中する。画面、帳票、印刷、製品ごとの変換、外の仕組みへの照会と送信、読み取り、メールと電話は、相手に合わせて変わるので導入先が持つ。

元になるデータと計算は基盤に残す。同じ値を二つの出力が別々に計算しないようにするため。今ある入口の扱いは[[decisions/052-scope-by-value-and-scores|052]]に書く。

## 見直す条件

無い。元のデータや計算が足りないときは、その部分を候補にする。

## 根拠

- [[decisions/044-product-independent-interfaces]]
