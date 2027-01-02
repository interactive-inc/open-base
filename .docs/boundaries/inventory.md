---
name: 在庫
slug: inventory
kind: 支援
contexts: commerce/inventory
status: 目標
---

# 在庫

販売用の品目の数を、置き場とロットごとに持つ。

- 決める人: 在庫の担当者。
- 一緒に守ること: 引き当てた数と出荷の合計が、残りを超えない。
- 外へ渡すもの: 今の数、期間に出た数と原価。
- この境界の言葉: 品目、置き場、入出庫、棚卸。意味は[[glossary|用語集]]の「在庫」にある。

## 機能

- [[features/commerce/inventory|在庫]]（任意）

購買とは互いに識別子だけを指すが、記録どうしの輪ではない。品目は購買を知らず、購買の明細が品目を指し、入庫がその購買を指す。品目の単位、負の在庫、評価の方法は在庫の担当者が決めるので、品目は商品へ移さない。

## 今のコード

集約は `commerce/inventory` に分かれている。

- 直接使う境界: [[boundaries/attachment|添付]]。
- 直接使われる境界: [[boundaries/profitability|採算]]。
