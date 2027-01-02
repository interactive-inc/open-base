---
name: 文書と告知
slug: knowledge
kind: 支援
contexts: knowledge/document, knowledge/file, knowledge/announcement
status: 目標
---

# 文書と告知

会社の文書、記録に付けるファイル、従業員への告知を持つ。

- 決める人: 文書の責任者、付け先を直せる人、告知を出す人。
- 一緒に守ること: 付け先を読めない人には、ファイルも見せない。告知の相手は、掲載の日に固定する。
- 外へ渡すもの: 読んでよい版の本文。
- この境界の言葉: 資料、ファイル、告知。意味は[[glossary|用語集]]の「文書と告知」にある。

## 誰が何を確定するか

- [[features/knowledge/files|ファイル]]。付け先の全てを直せる人が本体、分類、閲覧の条件を版で決める。読み手には今の付け先の権限と最新の閲覧条件を満たす版だけを渡す。契約の原本、経費や仕訳の証憑は各業務が管理し、この検索に含めない。

## 機能

- [[announcements|社内告知]]（必須）
- [[files|記録に付けるファイル]]（必須）
- [[features/knowledge/knowledge|知識管理]]（必須）

## 今のコード

集約は `knowledge/document`、`knowledge/file`、`knowledge/announcement` に分かれている。

- 直接使う境界: [[boundaries/company|人と組織]]、[[boundaries/delivery|案件]]、[[boundaries/attachment|添付]]、[[boundaries/messaging|通知]]。
- 直接使われる境界: 無い。

## 直すこと

- 必須のファイルが、任意の案件をimportしている。付け先を読めるかは、入口が答えを渡す形に替える。
