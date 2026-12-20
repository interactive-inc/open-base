# 社外の組織

社外の法人と団体、その中の部署の木、組織と部署へのメモを所有する。自社が把握した情報で、社内の組織と判断資格（`company/organization`）とは別に持ち、共通の業務モデルを作らない。期間と循環の検査は `lib/period` の技術の部品を使う。

## 版と記録

- `organization_revisions` に組織の版を追記する。名称、別名、任意の法人番号、状態（`active`、`inactive`）を持つ。法人番号は `domain/values/corporate-number.value` が検査用数字で確かめ、別の組織の最新の版が持つ番号は読んで確かめてから、保存と同じバッチでも確かめる。
- `organization_department_revisions` に部署の版を追記する。組織（`organization_id`）は最初の版から変えない。期間（`periods`）は開始日を含み終了日を含まない半開区間で、隙間なく続き、最後の期間だけが終了日を省ける。期間ごとに名称と親の部署を持ち、改称と親の付け替えは新しい期間で表す。終わり方（`ending`）は廃止（`closed`）か統合（`merged`、`into_id`）で、最後の期間に終了日があるときだけ持つ。
- `organization_note_revisions` に組織か部署へのメモの版を追記する。対象は最初の版から変えず、取り下げ（`retracted`）たメモには版を足さない。

## 部署の木

`domain/policies/check-department-tree.policy` が組織のすべての部署を受け取り、親と統合先が同じ組織にあること、子の期間が親の期間に隙間なく覆われること（`periodsContainPeriod`）、統合先が統合した日に存在すること、どの日にも循環しないこと（`parentMapHasCycle`）を確かめる。親の対応は期間の開始日でだけ変わるので、すべての開始日で循環を確かめる。深さに上限は置かない。

`application/save-organization-department` は、組織の部署を一度に読み（上限は500）、保存する版に差し替えた木を確かめる。読んだ時点の組織の部署の版の数を `requireTreeUnchanged` で保存と同じバッチに並べ、別の要求が先に部署を変えていればバッチ全体を取り消す。

ある日の組織図は `departmentChartOn` が、その日に存在する部署をその日の名称と親で返す。

## 閲覧と監査

一覧と組織図は、返す前に閲覧した識別子と版を監査に残す。メモは `organization:note:read` を持つ人だけが読め、本文は監査に入れない。保存の監査も識別子と版だけを持つ。

## データベースの保護

版の連番、更新と削除の拒否、部署の組織の固定、部署の期間の形、親と統合先が同じ組織の部署であること、記録の無い組織への部署とメモ、メモの対象の固定と取り下げは、`0045_external_organizations_people.sql` のtriggerとCHECKでも確かめる。循環と期間の包含は木全体を読むドメインが確かめる。

## 他の所有者から指すこと

所属は `external/affiliation`、組織と部署の連絡先は `external/contact`、取引先の主体は `external/counterparty` が持ち、部署の期間と版は `interface/queries` の公開操作で渡す。組織の最新の版の法人番号は `interface/queries/read-organization-corporate-number` の `readOrganizationCorporateNumber` で読み、読んだ値が保存の時にも同じことを `requireOrganizationCorporateNumber` の文で確かめる。問い合わせの台帳にいない相手を法人番号の一致で組織に結び付けるときに合成側が使う。法人どうしの関係は採用していない提案で、持たない。

## 検証

命令の形、木の検査、組織図は `domain` の隣の単体試験、確かめる順序と並べる文は `application` の型付きの偽物で、権限、版の競合、冪等な再送、循環、期間の包含、別の組織の親、木の変化の検出、メモの監査とtriggerは `apps/web/src/routes/external.organizations.d1.test.ts` でローカルD1に対して確かめる。
