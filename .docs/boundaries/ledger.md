---
name: 帳簿
slug: ledger
kind: 中核
contexts: accounting/journal, accounting/budget, accounting/fixed-asset
status: 目標
---

# 帳簿

会計の帳簿、期間の締め、予算、固定資産を持つ。

- 決める人: 経理の担当者と、計上と締めを承認する人。
- 一緒に守ること: 借方と貸方が一致する。締めた期間には計上しない。
- 外へ渡すもの: 計上した仕訳、試算表、予算との差。
- この境界の言葉: 科目、仕訳、締め、予算、償却。意味は[[glossary|用語集]]の「帳簿」にある。

## 誰が何を確定するか

- 仕訳と帳簿。経理の担当者が勘定科目を版で定義し、仕訳を下書きして、本人以外の承認を受けた版を計上する。月と年度の締めと解除も承認を受けて確定し、計上した仕訳は取消の仕訳と新しい仕訳で訂正する。請求、経費、固定資産からは元の記録の識別子と版を付けた下書きだけを受け、元の記録は書き換えない。税額は消費税の公開操作で計算した結果を版に固定し、取引先は識別子と版を参照として持つ。

## 機能

- [[budgets|予算と実績]]（必須）
- [[fixed-assets|固定資産と償却]]（必須）
- [[journals|仕訳と帳簿]]（必須）

## 今のコード

集約は `accounting/journal`、`accounting/budget`、`accounting/fixed-asset` に分かれている。

- 直接使う境界: [[boundaries/tax|消費税]]、[[boundaries/approval|承認]]、[[boundaries/attachment|添付]]。
- 直接使われる境界: [[boundaries/billing|請求と売上]]、[[boundaries/expense|経費]]、[[boundaries/procurement|購買と支払の依頼]]、[[boundaries/profitability|採算]]。
