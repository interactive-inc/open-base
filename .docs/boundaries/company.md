---
name: 人と組織
slug: company
kind: 中核
contexts: company/kernel, company/revision, company/audit, company/employment, company/workforce, company/profile, company/organization, company/procedure, company/personnel, company/officer, company/calendar, company/change
status: 目標
---

# 人と組織

自社の人、雇用、所属、役職、責任、発令、会社が休む日を、有効な期間とともに持つ。

- 決める人: 人事の担当者と、組織を管理する人。
- 一緒に守ること: 異動の発令と、雇用、所属、上長の関係は、一つの会社の版で同時に確定する。主務は重ならない。
- 外へ渡すもの: ある日に誰が在籍し、どこに属し、何を判断してよいか。
- この境界の言葉: 従業員、雇用、所属、発令、会社の版。意味は[[glossary|用語集]]の「人と組織」にある。

## 誰が何を確定するか

- 休業日の暦。組織を管理する人が、会社が閉じる曜日と日を一年ごとに決める。他の業務には、期間の中で会社が開いている日だけを渡し、暦の無い年は断る。

## 機能

- [[company-calendar|休業日の暦]]（必須）
- [[officers|役員等の任期]]（必須）
- [[organization|組織と判断資格]]（必須）
- [[personnel|人事発令]]（必須）
- [[workforce|会社と従業員台帳]]（必須）
- [[approvals|申請と承認]]（必須）
- [[features/system/audit|監査と証跡]]（必須）

## 今のコード

集約は `company/kernel`、`company/revision`、`company/audit`、`company/employment`、`company/workforce`、`company/profile`、`company/organization`、`company/procedure`、`company/personnel`、`company/officer`、`company/calendar`、`company/change` に分かれている。

- 直接使う境界: [[boundaries/access|認証と権限]]、[[boundaries/approval|承認]]、[[boundaries/audit|監査]]、[[boundaries/attachment|添付]]。
- 直接使われる境界: [[boundaries/collection|現場の台帳]]、[[boundaries/governance|株主と決議]]、[[boundaries/incident|事故対応]]、[[boundaries/knowledge|文書と告知]]、[[boundaries/regulation|規程]]、[[boundaries/review|評価]]、[[boundaries/whistleblowing|通報]]。
