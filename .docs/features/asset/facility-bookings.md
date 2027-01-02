---
id: F602
name: 施設予約
slug: facility-bookings
aliases:
  - 会議室予約
  - 予約
layer: business
context: asset/booking
status: 実装済
decision: 決定
risk: 低
tier: 任意
nature: 出来事
keep: 事実
common: はい
truth: 会社が選ぶ
universal: 2
use: 3
value: 2
replaceable: 4
leak: 2
audit: 1
upkeep: 1
source: 1
tables: 1
operations: 3
enablement: opt-in
feature_key: booking
permissions:
  - equipment:read
  - booking:read
  - booking:write
settings: []
laws: []
retention: 導入先が定める
reviewed: 2026-12-21
---

# 施設予約

会議室などの施設の時間枠を予約する。施設が使えるかどうかは[[assets|備品と施設]]が、予約の重なりはこの機能が判定する。

## 持つ理由

- 持つ理由: 部屋や機材の取り合いを防ぐために持つ。
- 使わない方がよい場合: 共有の施設が無い会社や、予定表の製品で予約が済む会社は入れない。

## できること

- 施設、開始時刻、終了時刻を指定して予約する。理由は省ける。書いたときは版に残す。
- 予約した本人は、始まった後も施設と時刻を版で直し、取り消し、取り消した予約を予約し直せる。予約は危険度の低い記録なので訂正すれば済む（[[decisions/013-low-value-records-are-loose|判断の記録]]）。
- 予約の変更の権限を持つ人は、誰の予約でも、取り消した予約、始まった予約、終わった予約を含めて全ての版ごと消せる。APIは `/api/asset/bookings` と `/api/asset/bookings/:booking`（削除）、MCPは `list_facility_bookings`、`save_facility_booking`、`delete_facility_booking`。

## 業務の規則

- 新しい予約の開始は未来。終了は開始より後。時刻はミリ秒まで持つ。
- 予約中の版を足すたびに、同じ施設の他の予約の最新の版が予約中のものと重ならないことを、データベースのtriggerが版の追記と同じ文で確かめる。
- 終了と次の開始が同じ時刻の予約は重ならないとみなす。
- 予約と施設の利用停止が同時に起きても、片方だけを確定する。施設を替える場合も、予約の保存時に移動先の状態を、停止の保存時に残る予約を点検する。移動できなければ元の予約を残す。
- 削除は読んだ最新の版を前提にする。ログは残さない（[[decisions/015-work-records-leave-no-log|判断の記録]]）。

## 法令と保守

- 固有の法令の義務は無い。予約の理由に個人の事情を書く場合は、個人情報として扱う。

## 対象外

- 繰り返し予約と、社外の人の予約。理由は[[scope/unproven-need|使う場面がまだ示されていないもの]]。
