---
name: 採算
slug: profitability
kind: 支援
contexts: profitability/profitability
status: 目標
---

# 採算

ほかの境界の事実から、案件と商品の利益を計算する。自分で持つのは時間の単価だけ。

- 決める人: 単価は採算を見る人。
- 一緒に守ること: 足りない事実があれば、利益を出さずに理由を返す。
- 外へ渡すもの: 利益と、計算できない理由。
- この境界の言葉: 単価、原価、利益。意味は[[glossary|用語集]]の「採算」にある。

## 機能

- [[project-profits|案件と商品の採算]]（任意）

## コード

集約は `profitability/profitability` の一つ。

- 直接使う境界: [[boundaries/billing|請求と売上]]、[[boundaries/catalog|商品]]、[[boundaries/delivery|案件]]、[[boundaries/expense|経費]]、[[boundaries/inventory|在庫]]、[[boundaries/ledger|帳簿]]、[[boundaries/procurement|購買と支払の依頼]]、[[boundaries/sales|営業]]。
- 直接使われる境界: 無い。

## 直すこと

- 八つの境界を直接読む。自分の事実が少ないので、計算だけの読み取りとして扱い、ほかから依存させない。
