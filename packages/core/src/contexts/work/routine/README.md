# 業務実行

業務定義と実行履歴を所有する。実行者はSystemのagentを参照する。

業務定義と実行履歴は改善のための記録なので、消せる（[判断の記録](../../../../../../.docs/decisions/012-work-records-are-correctable.md)）。書き換えはtriggerが拒否し、定義の置き換えで実行履歴の指す定義を付け替えることだけを受け付ける。

- 業務定義は全revisionごと消す。実行履歴のある定義は、実行履歴ごと消すと明示したとき（`with_runs`）だけ消す。ログは残さない（`.docs/decisions/015-work-records-leave-no-log.md`）。読んだ最新revisionと実行履歴の件数を削除と同じバッチで確かめる。
- 実行履歴は報告者と識別子で一件ずつ消す。訂正の実行に参照される実行は消さず、先に訂正の実行を消す。
- 削除は業務定義の管理の権限（`routine:manage`）を持つ人だけが行い、機械の資格情報では行わない。

## 置き換え

同じ業務を二つの定義で記録してしまったときは、定義Aを定義Bに置き換える（`replaceDefinition`、`POST /api/work/routines/definitions/:slug/replacement`）。Aの実行履歴を全てBへ移し、Aを全revisionごと消す。

- AとBが同じ定義、Bが無い、Bの最新revisionが利用停止なら断る。Aが無ければ無いものとして答える。
- 読んだAとBの最新revisionを送ってもらい、両方の最新revisionとAの実行履歴の件数を、付け替えと削除と同じバッチで確かめる。間に版か実行が足されていれば何もしない。
- 移した実行は、Bの今の最新revisionを指す。実行の表の定義とrevisionは外部キーなので、Aのrevisionの番号のままBを指すと、Bにその番号の版が無いか、あっても実行した時の内容と違う版を指してしまう。実行が報告した内容（`snapshot_json` の `slug` と `definition_revision`）は変えないので、どの定義のどの版で実行したかは実行の記録に残る。一覧は、移した実行をBの業務として返し、各実行の `slug` と `definition_revision` は報告したAの値のままにする。同じ実行の再送は、報告した版を返す。
- 置き換えの権限は業務定義の管理（`routine:manage`）で、機械の資格情報では行わない。危険度は低。
- 実行の書き換えは、`0071_routine_definition_replace.sql` のtriggerが、指す定義とrevisionだけを変え、移す先が別の定義の利用中の最新revisionである場合に限って受け付ける。報告者、エージェント、識別子、報告した内容、受け取った時刻は変えられない。
- 移した実行の訂正は、Bの識別名で記録する。消したAの識別名は新しい定義として登録し直せる。
