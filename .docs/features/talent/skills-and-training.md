---
id: F202
name: スキル・資格・研修
slug: skills-and-training
aliases:
  - 育成
  - 自己記録
  - 資格管理
layer: business
context: people/development
status: 実装済
decision: 決定
risk: 低
tier: 必須
nature: 台帳と出来事
keep: 事実
common: はい
truth: 基盤
universal: 3
use: 2
value: 2
replaceable: 3
leak: 2
audit: 1
upkeep: 1
source: 1
tables: 1
operations: 3
enablement: opt-in
feature_key: development
permissions:
  - development:read
  - development:write
settings:
  - COMPANY_TIME_ZONE
laws:
  - 労働安全衛生法
retention: 導入先が定める
reviewed: 2026-12-21
---

# スキル・資格・研修

本人が自分のスキル、資格、研修の記録を持つ。本人だけが読み書きでき、評価票や会社の判断資格は変えない。

## 持つ理由

- 持つ理由: 誰が何をできるかと、資格の期限を残すために持つ。
- 使わない方がよい場合: 資格が無いと就けない仕事の可否を、この記録だけで決めない。

## できること

- スキルを1〜5の自己評価で記録する。
- 資格を取得日、証明の参照先、有効期限とともに記録する。
- 研修を登録し、修了日と根拠を記録する。
- 記録を訂正・撤回し、版ごとの履歴を見る。理由は省ける。
- 要らなくなった記録を、撤回したものも含めて全ての版ごと消す（[[decisions/013-low-value-records-are-loose|判断の記録]]）。APIは `/api/talent/development` と `/api/talent/development/:development`（削除）、MCPは `list_skill_development_records`、`save_skill_development_record`、`delete_skill_development_record`。

## 業務の規則

- 資格の期限は取得日より後の日付か、期限なし。
- 研修の修了日は最後に受講中の版で登録した日以降、会社の当日まで。修了後に何度訂正しても同じ登録日と照合し、修了の証拠を求める。
- 記録の種類は後から変えられない。
- 削除は読んだ最新の版を前提にする。ログは残さない（[[decisions/015-work-records-leave-no-log|判断の記録]]）。本人のほかには、無い記録として返す。

## 法令と保守

- [[労働安全衛生法]]は、事業者に安全衛生教育を求め（59条）、特別教育の記録の3年保存を求める。この機能の記録は本人の自己記録で、事業者が保存する特別教育の記録にはあたらない。特別教育の記録は導入先が別に保存する。
- 人事情報なので、個人情報の安全管理措置の範囲で扱う。

## 対象外

- 資格の真偽の確認と、有効期限による業務権限の変更。理由は[[scope/outside-verification|真偽の確かめ]]、[[scope/automatic-decision|権限の変更]]。
