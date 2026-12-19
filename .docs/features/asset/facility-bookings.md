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
enablement: opt-in
feature_key: booking
permissions:
  - equipment:read
  - booking:read
  - booking:write
settings: []
laws: []
retention: 導入先が定める
reviewed: 2026-12-19
---

# 施設予約

会議室などの施設の時間枠を予約する。施設が使えるかどうかは[[assets|備品と施設]]が、予約の重なりはこの機能が判定する。

## できること

- 施設、開始時刻、終了時刻、理由を指定して予約する。
- 開始前に限り、予約を取り消す。変更は取消してから予約し直す。

## 業務の規則

- 開始は未来、終了は開始より後。時刻はミリ秒まで持つ。
- 終了と次の開始が同じ時刻の予約は重ならないとみなす。
- 予約と施設の利用停止が同時に起きても、片方だけを確定する。

## 法令と保守

- 固有の法令の義務は無い。予約の理由に個人の事情を書く場合は、個人情報として扱う。

## 対象外

- 繰り返し予約と、社外の人の予約。
