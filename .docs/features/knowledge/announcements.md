---
id: F605
name: 社内告知
slug: announcements
aliases:
  - お知らせ
  - 周知
  - 既読確認
layer: business
context: knowledge/announcement
status: 実装済
decision: 要相談
risk: 低
tier: 必須
nature: 出来事
keep: 事実
common: はい
truth: 基盤
universal: 3
use: 3
value: 2
replaceable: 4
leak: 2
audit: 1
upkeep: 1
source: 1
tables: 3
operations: 6
enablement: opt-in
feature_key: announcement
permissions:
  - announcement:read
  - announcement:acknowledge
  - announcement:write
  - employee:read
settings:
  - COMPANY_TIME_ZONE
laws:
  - 労働基準法
retention: 未定
reviewed: 2026-12-21
---

# 社内告知

会社から従業員へのお知らせを、対象者、掲載の期間、確認した人とともに記録する。

## 持つ理由

- 持つ理由: 全員に伝え、誰が確かめたかを残すために持つ。
- 使わない方がよい場合: 毎日会って話せる人数なら要らない。雑談の道具には使わない。

## できること

- 告知の題名、本文、対象、掲載の終了日、確認の要否を下書きの版として登録し、訂正する。対象は全員、組織の指定（20件まで）、従業員の指定（200人まで）から選ぶ。
- 下書きを掲載すると、掲載した日を開始日にし、その日の対象者を版に固定して、対象者のアカウントに題名だけを通知する。
- 掲載した後は題名、本文、終了日を訂正でき、取り下げられる。題名か本文を変えたときは、どれかの版を確認した人に変更を通知し、新しい本文の確認を求める。
- 確認が必要な告知では、対象者が自分の画面の版を確認したことを記録し、未確認の告知だけを一覧できる。
- 告知を管理する人は、対象者ごとの確認の日時と版、知らせた記録を読み、未確認でアカウントのある人に知らせる。理由は省け、書いたときは記録に残す。
- 告知を管理する人は、要らなくなった告知を、確認と知らせた記録ごと全ての版で消す。下書きも掲載中も取り下げた告知も消せる（[[decisions/013-low-value-records-are-loose|判断の記録]]）。
- APIは `/api/knowledge/announcements`、`/api/knowledge/announcements/:announcement`（削除）、`/api/knowledge/announcements/:announcement/acknowledgments`、`/api/knowledge/announcements/:announcement/reminders`。MCPは `list_announcements`、`save_announcement`、`delete_announcement`、`list_announcement_acknowledgments`、`acknowledge_announcement`、`remind_announcement_recipients`。

## 業務の規則

- 対象者は掲載した日の[[organization|組織と判断資格]]の在籍と主務の組織から決め、その一覧を版として固定する。後から異動した人の確認の要否は変えない。組織の指定は指定した組織に主務がある人だけを選び、下位の組織を含めない。
- 対象者を選べないとき、Companyから読めないとき、1000人を超えるときは掲載しない。読んだ後に会社の情報が変わったら保存を取り消す。
- 掲載した後の版で、対象、対象者、確認の要否、開始日を変えない。本文の変更は新しい版にし、確認済みの人に変更を知らせる。終了日だけの変更では確認をやり直させない。
- 取り下げた告知と終了日を過ぎた告知は変更しない。掲載中でない告知、最新でない版、対象者でない人の確認は受け付けない。
- 告知の版、確認、知らせた記録は追記で足し、データベースのtriggerも上書きを拒否する。版の理由は省ける。
- 告知の削除は読んだ最新の版を前提にし、確認と知らせた記録を同じバッチで消す。告知、確認、知らせた記録のログは残さない（[[decisions/015-work-records-leave-no-log|判断の記録]]）。届いた通知は受け取った人に残る。同じ再送の鍵の書き込みは一度だけ記録し、同じ人の同じ本文の版の確認は一つにする。
- 入社や異動の後は管理者が `list_announcements` で掲載済み告知のIDを探し、`list_announcement_acknowledgments`（確認一覧のGET）で `include_newcomers=true` を指定する。この指定に限り `employee:read` も必要。当日（`as_of`）に同じ条件で選ばれ、元の対象者にいない従業員を `newcomer_employee_ids` に返す。個人指定なら空になる。
- 別の告知で既に周知している人を除き、`save_announcement` で200人ずつ個人指定の告知を起案し掲載する。元の確認数は変えない。規程の場合は[[regulations|規程と労使協定]]でも対象版の周知（`record_regulation_event`）と本人の確認（`acknowledge_regulation`）を記録する。告知の確認では代用できない。
- 告知を管理する権限（`announcement:write`）が無い人は、自分が対象者の掲載中の告知だけを読む。対象の指定、対象者の一覧、作成者を返さない。

## 法令と保守

- [[労働基準法]]は、法令、就業規則、労使協定を周知させる（106条）。規程の周知の記録は[[regulations|規程と労使協定]]が持ち、この機能は案内と確認の記録を渡す。

## 対象と再通知の制限

組織を指定する告知で `position_titles` も指定すると、主務の組織と役職名の両方に一致する人だけを掲載時に選ぶ。異動後も対象者は固定し、役職名を操作権限の判定には使わない。

確認が必要な告知では、掲載までに `reminder_policy` の `max_count`（再通知の回数の上限）と `min_interval_minutes`（再通知の最小間隔）の少なくとも一方を指定できる。未設定では制限しない。上限ゼロでは再通知できない。掲載時の通知は数えず、題名か本文が変わったときだけ数え直す。終了日の変更では制限を維持する。制限を超えた要求や、同時に送ろうとした後続の要求には 429 を返す。

## 決めていないこと

- 組織の指定に下位の組織を含めるか、兼務の組織を含めるか。
- 掲載中に入社や異動をした人を対象者に加えるか。いまは掲載した日の一覧を固定する。
- 本文を変えたときに、以前の版の確認をどう扱うか。いまは新しい本文の確認を求め、以前の版の確認は記録に残す。
- 対象者の上限（1000人）と、対象者を選ぶために読む在籍者の上限（5000人）。
- 告知と確認の記録の保存期間。

## 対象外

- 予約時刻に掲載を実行する処理。導入先から掲載時に呼び出す。通知には題名だけを載せ、対象を確認してから本文を返す。理由は[[scope/scheduled-start|決まった時刻に動く処理]]。
- 資料や規程の複製と閲覧権の移譲。原本の版とその閲覧権は、それぞれの業務で管理する。理由は[[scope/other-feature|ほかの機能が持つもの]]。

- 社外への公表。理由は[[scope/output-and-integration|出力、連携、外への発信]]。
- 個人あての業務の通知。[[notifications-and-integrations|通知と外部連携]]で扱う。理由は[[scope/other-feature|ほかの機能が持つもの]]。
