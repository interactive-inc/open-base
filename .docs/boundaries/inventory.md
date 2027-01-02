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

## 今のコード

集約は `commerce/inventory` に分かれている。

- 直接使う境界: [[boundaries/attachment|添付]]。
- 直接使われる境界: [[boundaries/profitability|採算]]。

## 直すこと

- 入庫が購買を指し、購買の明細が品目を指すので、参照が輪になっている。品目を商品へ移せば外せる。
