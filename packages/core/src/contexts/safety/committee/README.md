# 安全委員会と衛生委員会

安全委員会、衛生委員会、安全衛生委員会の構成の版と、開催ごとの議事と周知の記録の版を所有する。委員はCompanyの従業員の識別子で指し、全員が今日在籍しているかは入口が読み、`RecordCommittee` の `areEmployeesActive` に渡す。

## 入口

HTTPは `/api/safety/committees`、MCPは `list_safety_committees`、`save_safety_committee`、`list_safety_committee_meetings`、`save_safety_committee_meeting` を使う。

## 記録

- `committee_revisions` は委員会の種類、名前、事業場、委員と区分、推薦に基づく指名かを持つ。種類は変えず、議長は一人で、解散した委員会には版を足さない。構成が法令に足りるかは判定しない。
- `committee_meeting_revisions` は開催の日、出席した委員、委員会の意見と講じた措置の内容、その他の重要な議事、議事録の原本、議事の概要の周知を持つ。原本は、記録する人が預けたSystemの添付として確かめ、版の追記と同じバッチで紐付ける。最初の版は解散していない委員会を指し、出席者は読んだ委員会の版の委員に限る。委員会は保存の前に読んで確かめ、triggerも最初の版で解散していないことを確かめる。
- 議事の記録に個人の健康の情報を書かない。必要な議題は健康の記録の担当者が扱う。
- 保存の期間は `CommitteeMeetingEntity.retainUntil` が、同じファイルに持つ規則の版で求める。消去の操作はまだ持たない。
- 読み書きはSystemの監査に識別子と版を残す。

## 検証

entityは `domain` の隣の単体試験、確かめる順序は `application` の型付きの偽物、版の競合とtriggerは `infrastructure/repositories/committee-meeting.repository.d1.test.ts` でローカルD1に対して確かめる。

## 対象外

- 委員会を設けるべき業種と規模の判定、委員の構成と推薦の割合の判定、毎月の開催の催促。
