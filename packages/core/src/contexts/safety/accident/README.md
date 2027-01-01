# 労働災害と労働者死傷病報告

労働災害の記録の版と、労働者死傷病報告を出した日と参照の記録の版を所有する。被災した従業員はCompanyの従業員の識別子で指し、名簿にいるかは入口が読み、`RecordAccident` の `isEmployeeRegistered` に渡す。

## 入口

HTTPは `/api/safety/accidents`、MCPは `list_work_accidents`、`save_work_accident`、`list_work_accident_reports`、`save_work_accident_report` を使う。

## 記録

- `accident_revisions` は従業員、発生の日時、場所、状況、結果（死亡、休業、休業なし）、休業の日数、原本を持つ。傷病の名称と部位は原本にだけ持つ。従業員は変えず、取り消した記録には版を足さない。
- `accident_report_revisions` は報告の区分（遅滞なく、四半期）、指す災害、四半期、出した日、受け付けの参照、原本を持つ。報告そのものは作らず、出さない。災害と報告の原本は、記録する人が預けたSystemの添付として確かめ、版の追記と同じバッチで紐付ける。最初の版は取り消していない災害を指し、四半期の報告はその四半期の災害だけを指す。指す災害は保存の前に読んで確かめ、triggerも最初の版で取り消していないことを確かめる。
- `AccidentEntity.reportDue` が、記録した結果と休業の日数から出し方の目安と四半期の期限の日を、同じファイルに持つ規則の版で示す。労働災害に当たるか、休業の日数の数え方は判定しない。
- 読み書きはSystemの監査に識別子と版を残す。

## 検証

entityと期限の目安は `domain` の隣の単体試験、確かめる順序は `application` の型付きの偽物、冪等な再送、版の競合、triggerは `infrastructure/repositories/accident-report.repository.d1.test.ts` でローカルD1に対して確かめる。

## 対象外

- 労働災害に当たるかの判定、労災保険の請求、報告の作成と提出。
- 傷病の詳細の構造化した記録。
