---
id: F105
name: 休業日の暦
slug: company-calendar
aliases:
  - 会社カレンダー
  - 休日カレンダー
  - 休業日
  - 営業日
layer: company
context: company/calendar
status: 実装済
decision: 決定
risk: 低
tier: 必須
nature: 台帳
keep: 事実
common: はい
truth: 基盤
universal: 4
use: 2
value: 2
replaceable: 2
leak: 1
audit: 1
upkeep: 1
source: 1
tables: 1
operations: 4
enablement: required
feature_key: null
permissions:
  - org:manage
settings: []
laws: []
retention: 導入先が定める
reviewed: 2026-12-26
---

# 休業日の暦

会社が毎週閉じる曜日と、それと違う日を、一年に一つの暦で持つ。期間の中で会社が開いている日（営業日）を、この暦から返す。

## 持つ理由

- 持つ理由: 会社が閉じる日を一か所で決めるために持つ。
- 使わない方がよい場合: 今はどの業務の計算もこの暦を読まない。期日が自動でずれると思って使わない。

## できること

- 一つの年の暦を登録し、版で直す。毎週閉じる曜日と、その年の中の日（閉じる日か開ける日かと、日の名前）を書く。
- 期間の営業日を、早い順の日付の並びで受け取る。並びの長さが日数に、ある日までの数がその日の何日目かになる。月の途中で、営業日の進みと[[sales-targets|営業目標]]の進みを比べるときに使う。
- 暦を全ての版ごと消す。

APIは `/api/company/calendars`（一覧と保存）、`/api/company/calendars/:calendar`（削除。`expected_revision` に読んだ最新の版）、`/api/company/calendars/business-days`（`from` と `to` の両方を含む期間の営業日）を使う。MCPは `list_company_calendars`、`save_company_calendar`、`delete_company_calendar`、`list_business_days` を使う。

## 業務の規則

- 日付で挙げた日を、閉じる曜日より先に見る。閉じる曜日に重なる祝日なども、名前を残すためにそのまま書ける。
- 国民の祝日は持たない。会社が休む祝日は、会社が日として入れる。
- 同じ年の暦は一つだけにする。同時に二つ登録しても、一つだけが残る。年は最初の版から変えないので、年を間違えた暦は消して登録し直す。
- 期間のどれかの年に暦が無ければ、`calendar_not_found` で断る。空の並びも、曜日だけから推測した日も返さない。
- 在籍する人（休職を含む）なら、権限が無くても読める。登録、訂正、削除には、組織を管理する権限（`org:manage`）が要る。会社の情報と部署を直す人が、会社が閉じる日も決めるとみなし、暦だけの権限は作らない。
- 暦は会社の台帳に入れない。直しても会社の版は進まず、ほかの会社の情報の変更とぶつからない。危険度の低い記録なので、保存、閲覧、削除のログは残さない（[[decisions/015-work-records-leave-no-log|判断の記録]]）。
- 営業日は、会社の時間帯で決める今日の日付とは別の言葉。今日の日付は、休業日にもその日の日付になる。

## 法令と保守

- 固有の法令の義務は無い。暦は会社が開いているかだけを表し、従業員の休日や、法令の期限を決める行政機関の休日を表さない。

## まだ持たないこと

- 休暇の日数、勤務の予定、支払いなどの期日の計算に、この暦を使うこと。いまは、どの業務も暦を読まない。理由は[[scope/calendar-use|会社の休業日を期日の計算に使うこと]]。
- 事業所ごとに違う休業日。いまは、会社に一つの暦だけを持つ。理由は[[scope/calendar-use|会社の休業日を期日の計算に使うこと]]。

## 対象外

- 国民の祝日の一覧と、その取り込み。理由は[[scope/output-and-integration|出力、連携、外への発信]]。
- 従業員ごとの休日と勤務。[[attendance-schedules|勤務予定と残業申請]]が持つ。理由は[[scope/other-feature|ほかの機能が持つもの]]。
