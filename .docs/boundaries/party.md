---
name: 社外の相手
slug: party
kind: 中核
contexts: external/organization, external/person, external/affiliation, external/contact, external/counterparty, external/bank-account, external/credit-limit, external/screening
status: 目標
---

# 社外の相手

社外の会社と人、その関係、取引先としての役割、振込先、与信の限度を持つ。

- 決める人: 台帳の編集者。口座は払う担当者、与信は承認した人。
- 一緒に守ること: 一つの会社か人を、二つの取引先から指さない。使われている相手は消さない。
- 外へ渡すもの: 相手の識別子と版、ある日に取引先として有効か。
- この境界の言葉: 社外の組織と人、取引先、振込先、与信。意味は[[glossary|用語集]]の「社外の相手」にある。

## 誰が何を確定するか

- 取引先。台帳の編集者が名称と役割の有効期間を登録する。他の業務には取引先の識別子と有効な版を渡す。
- 取引先の口座。払う仕事の担当者が、取引先の振込先の番号と名義を、変えた理由とともに記録する。取引先の識別子だけを指し、取引先を読めるだけの人には、口座があることも渡さない。
- 与信の限度額。売る仕事の担当者が額と根拠を申請し、申請した人と異なる人の承認を受けた決定だけを、その日の限度額として渡す。取引先の識別子と、承認する人が読んだ名前と版を参照として持つ。相手に売ってよいかは決めない。
- 取引前の確認。相手を確かめる担当者が、確かめた日、結果、方法、いつまで有効かを記録する。頼む人には、結果を渡さない。社外の組織か人物の識別子だけを指し、取引を進める側には、ある日に確認が済んでいるかの真偽だけを渡す。取引してよいかは決めない。

## 機能

- [[bank-accounts|取引先の口座]]（必須）
- [[contacts|社外の連絡先]]（必須）
- [[credit-limits|与信の限度額]]（任意）
- [[customers|取引先]]（必須）
- [[external-affiliations|社外の所属]]（必須）
- [[external-organizations|社外の組織]]（必須）
- [[external-people|社外の人物]]（必須）
- [[screenings|取引前の確認]]（必須）

## 今のコード

集約は `external/organization`、`external/person`、`external/affiliation`、`external/contact`、`external/counterparty`、`external/bank-account`、`external/credit-limit`、`external/screening` に分かれている。

- 直接使う境界: [[boundaries/approval|承認]]。
- 直接使われる境界: [[boundaries/procurement|購買と支払の依頼]]、[[boundaries/sales|営業]]。
