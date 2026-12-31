---
term: JP PINT
aliases:
  - Peppol
  - 電子インボイス
category: 会計・税
authority: デジタル庁
source: https://www.digital.go.jp/en/policies/electronic_invoice
applies: 任意。法令の義務ではない
retention: 電子帳簿保存法に従う
features:
  - invoicing
  - purchasing
  - expenses
  - journals
next_change: 未定
reviewed: 2026-12-19
---

# JP PINT

国際標準の Peppol で適格請求書をやりとりするための日本の仕様。デジタル庁が管理する。法令の義務ではないが、電子取引データの重加算税の加重の除外と、個人の青色申告特別控除75万円の要件に関わる。

## 義務

- Peppol で送受信した JP PINT のデータは、電磁的記録で提供した適格請求書にあたる（消費税法57条の4第5項）。
- 電子取引データとして原本のまま保存する。[[電子帳簿保存法]]

## 規模と例外

- 現在の版は Standard Invoice JP PINT 1.2.0、JP BIS Self-Billing Invoice 1.2.0、JP BIS Invoice for Non-tax Registered Businesses 1.2.0。

## 改正の予定

- 義務化の予定は見つからなかった。

## 基盤と導入先の分担

- 基盤は認可を通した請求書の記録を返し、仕訳に証憑を結ぶ。形式の変換、取り込み、接続と送受信は[[decisions/044-product-independent-interfaces|導入先が担当する]]。
- 導入先は、アクセスポイントの事業者と契約し、Peppol ID を取得する。

## 懸念と未確認

- 送信の失敗、重複、順序の逆転、一部の失敗があっても、受領日と保存の要件を守れるかを確かめる必要がある。

## 出典

- 電子帳簿保存法一問一答 電子取引関係 問76から79 https://www.nta.go.jp/law/joho-zeikaishaku/sonota/jirei/pdf/0026007-006_05.pdf
