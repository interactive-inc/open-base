---
name: 購買と支払の依頼
slug: procurement
kind: 中核
contexts: procurement/purchase, procurement/payment-request
status: 目標
---

# 購買と支払の依頼

買う依頼から、発注、受領、検収と、届いた請求を払ってよいかまでを持つ。

- 決める人: 依頼する人、承認する人、発注の担当者。
- 一緒に守ること: 発注した版は変わらない。契約の枠を超える発注は承認を省けない。
- 外へ渡すもの: 発注、受け入れた数、払うと決めた額と期日。
- この境界の言葉: 発注、受領、検収、支払の依頼。意味は[[glossary|用語集]]の「購買と支払の依頼」にある。

## 誰が何を確定するか

- 購買。依頼した人が依頼の内容を記録して承認に回し、発注の担当者が、承認を受けたか、導入先の決まりで承認を省ける依頼の版を、明示事項とともに発注として固定する。受領、検査、協議、支払いを済ませた事実を版として足す。取引先と契約の識別子と版は参照として持ち、承認の結果はSystemの判断を使う。承認を省く時は契約の総額または周期の額と、未取消の発注累計を保存時にも照らす。支払依頼には同じ発注の支払実績だけを渡す。
- 支払依頼。在籍する従業員が、届いた請求書の相手、額、期日、口座を証憑とともに出し、出した人と異なる人の承認を受けた版を承認済みにする。承認した依頼は、別の承認を受けて取り消し、新しい依頼で直す。取引先と口座は識別子と版、購買は識別子を参照として持ち、どれも書き換えない。口座の番号は承認の本文にだけ載せる。払った事実は持たず、[[features/commerce/purchasing|購買]]の支払の記録か[[features/accounting/journals|仕訳と帳簿]]に残す。

## 機能

- [[payment-requests|支払依頼]]（必須）
- [[purchasing|購買と外注]]（必須）

## コード

集約は `procurement/purchase`、`procurement/payment-request`。

- 直接使う境界: [[boundaries/contract|契約]]、[[boundaries/ledger|帳簿]]、[[boundaries/party|社外の相手]]、[[boundaries/approval|承認]]、[[boundaries/attachment|添付]]。
- 直接使われる境界: [[boundaries/profitability|採算]]。
