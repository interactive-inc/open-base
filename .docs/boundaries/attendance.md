---
name: 勤怠
slug: attendance
kind: 中核
contexts: attendance/leave, attendance/schedule, attendance/shift
status: 目標
---

# 勤怠

働いた時間、働く予定、休みを、互いに書き換えずに持つ。

- 決める人: 本人。訂正と締めは勤怠の担当者。
- 一緒に守ること: 締めた勤務は、承認を受けた訂正でだけ変わる。休みの残りは、付与と取得から求める。
- 外へ渡すもの: 月ごとの時間、休みの残り。
- この境界の言葉: 打刻、予定、残業、休暇。意味は[[glossary|用語集]]の「勤怠」にある。

## 誰が何を確定するか

- [[features/attendance/leave|休暇]]。組織と休暇を管理する人が別の従業員に対する付与量、期限、繰越の上限と規程の版を記録する。本人が取得と消化元を記録し、訂正や取消を反映した実績から残高を求める。勤務の実績や予定は変更しない。

## 機能

- [[attendance-schedules|勤務予定と残業申請]]（必須）
- [[attendance-shifts|出退勤]]（必須）
- [[leave|休暇の届出と取得]]（必須）

## 今のコード

集約は `attendance/leave`、`attendance/schedule`、`attendance/shift` に分かれている。

- 直接使う境界: [[boundaries/approval|承認]]。
- 直接使われる境界: 無い。
