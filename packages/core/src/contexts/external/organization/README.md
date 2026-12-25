# 社外の組織

社外の法人と団体、その中の部署の木、組織どうしの関係、組織と部署へのメモを所有する。自社が把握した情報で、社内の組織と判断資格（`company/organization`）とは別に持ち、共通の業務モデルを作らない。期間の検査は `lib/half-open-period`、循環の検査は `lib/utils` の技術の部品を使う。

## 版と記録

- `organization_revisions` に組織の版を追記する。名称、読み（`name_kana`）、別名、外部リンク（`links`）、任意の法人番号、状態（`active`、`inactive`）、自社が調べた相手の仕事と規模（`website`、`region`、`industry`、`employee_count`、`capital_yen`、`established_year`、`representative_name`、`annual_revenue_yen`、`fiscal_year_end_month`）を持つ。法人番号は `OrganizationChangeValue` が検査用数字で確かめ、別の組織の最新の版が持つ番号は、保存の前に読んで断る。同時の保存で同じ番号が残れば、どちらかの版を直す。
- 相手の仕事と規模は後から足した項目で、どれも省ける。省いた版は `OrganizationChangeValue.carriedFrom` が前の版の値を引き継ぎ、`null` で外す。外部リンクと同じく、項目を知らない利用側の保存と、登録（`absorb`）で消えない。誰も入れていなければ版のJSONに現れず、一覧（`OrganizationRepository.list`）が `null` で返す。名称の読みも同じ扱いで、名称を変えた版だけは、前の名称の読みを引き継がない。人について持つ項目は、登記で公開される代表者の名前だけにし、ほかに足さない。
- `organization_department_revisions` に部署の版を追記する。組織（`organization_id`）は最初の版から変えない。期間（`periods`）は開始日を含み終了日を含まない半開区間で、隙間なく続き、最後の期間だけが終了日を省ける。期間ごとに名称と親の部署を持ち、改称と親の付け替えは新しい期間で表す。終わり方（`ending`）は廃止（`closed`）か統合（`merged`、`into_id`）で、最後の期間に終了日があるときだけ持つ。
- `organization_relation_revisions` に組織どうしの関係の版を追記する。`from_organization_id` の組織が、`to_organization_id` の団体の会員（`member_of`）、別の法人である `to_organization_id` の親会社（`parent_of`）、同じ法人である `to_organization_id` の支店（`branch_of`）のどれかであることを表す。期間は開始日を含み終了日を含まず、分からない開始日と、続いている関係の終了日は `null` にする。二つの組織と種類は最初の版から変えない（`organization_relation_subject_fixed`）。同じ向きの同じ組と種類の、別の関係の最新の版とは、期間を重ねない（`organization_relation_overlap`）。親も支店の指す先も一つに限らず、循環も断らない。
- `organization_note_revisions` に組織か部署へのメモの版を追記する。対象は最初の版から変えず、取り下げ（`retracted`）たメモには版を足さない。
- `organization_heads` に組織ごとの最新の版を一行で持つ。`0070_catalog_heads.sql` のtriggerが、版を足すと最新の版の次だけを受け付けて一つ進め、組織を消すと消す。最新の版は戻らない。一覧、版の読み込み、最新の版の確かめ、削除、法人番号の重なりの確かめ、`ReadOrganizationCorporateNumber` は、版の最大を求めずにこの表と結ぶ（`.docs/decisions/014-catalog-heads.md`）。

## 検索と営業先の絞り込み

組織の一覧は記録の識別子の順に返し、続きは `offset` で最後の記録まで読む。どの条件で絞っても、並びと続きの印は変わらない。

- 名称と読みと別名の一部、法人番号の全体、都道府県か州、業種、従業員数と売上高の幅、決算の月は、版の本文を持たない索引 `organization_search` だけで比べ、当たった版を先に集めてから一覧と突き合わせる。一部の一致は索引を引いて探せないので、索引は一度、端から読む。`RevisionStore.read` の検索語の条件は本文を読むので渡さず、Repositoryが条件を組む。項目を増やすときも、項目ごとの索引を足さずに、この索引に項目を足す。
- 索引は `INDEXED BY` で名指しする。名指ししないと、D1は本文のある表の方を読む。索引の無いデータベースでは検索が失敗するので、コードより先にmigrationを当てる。
- 索引の式と条件の式は同じ形で書く。項目の場所を束縛した値で渡すと、索引が使われない。
- 取引先でない組織と、進行中のリードが無い組織は、`list` の `excluding` に渡した副問い合わせで除く。副問い合わせは、除く組織の識別子を `id` の列で選ぶ。組織はほかの業務を知らないので、入口のrouteが、取引先の `CounterpartyOrganizationIdsSql` とリードの `OpenLeadOrganizationIdsSql` を渡す。組織を一件読むごとに相手の索引を引くので、頁の分だけ見つかれば止まる。
- 副問い合わせと比べる組織の識別子には `+` を付け、列の型を外す。付けないと、SQLiteは相手の式の索引を使わず、組織ごとに相手の全件を読む。

## 外部リンクと登録

外部リンクは別のシステムで同じ組織を指す種類と ID の組で、`lib/validation/external-link.value` が表す。版の `links` に持ち、省いた版は前の版の外部リンクを引き継ぐ。`links` を持たない以前の版は外部リンクが無い版として読む。

- `organization_links` は最新の版の外部リンクの写しで、種類と ID が主キー。`0063_external_links.sql` のtriggerが、版を足すたびに入れ替え、別の組織が持つ外部リンクを持つ版を拒み、最新でない版の外部リンクを置くことと消すことを拒む。保存の前には `findByLinks` で読んで `organization_link_taken` を返し、競合はtriggerが止める。`0070_catalog_heads.sql` から、入れ替えは最新の版を進める同じtriggerが進めた後に行い、最新かどうかは `organization_heads` と比べる。`0077_external_link_kinds.sql` が表を作り直し、点と下線で区切った100文字までの種類を許す。
- 一覧は `link_kind` と `link_id` を渡すと、最新の版がその外部リンクを持つ組織だけを返す。
- `application/register-organization` は外部リンクで組織を探し、無ければ作る。照合は `findByLinks` の完全一致だけで、名称、別名、法人番号では照合しない。一つの組織が見つかれば `OrganizationEntity.absorb` が足りない外部リンクと、渡した名称を含む別名を足した次の版を作り、足すものが無ければ版を足さない。二つ以上なら識別子を持つ `OrganizationAmbiguousError`（`organization_ambiguous`）を返し、何も書かない。組織を統合しない方針との関係は `.docs/decisions/011-external-links.md`。
- `RegisterOrganization` の `matchLinks` に、照合だけに使う外部リンクを渡せる。種類の付け方を変えた後（`crm` を `crm.region` に分けたときなど）も、前の種類で登録した組織を見つけるために、`links` に新しい種類、`matchLinks` に前の種類を渡す。`matchLinks` で見つけた組織にも `links` だけを足し、`matchLinks` は組織に足さず、受付の要約にも入れない。`links` と合わせて別々の組織に当たれば、同じく `organization_ambiguous` を返す。HTTPとMCPの入口には出さず、Coreを直接呼ぶ側だけが使う。
- `organization_registration_receipts` に、依頼の要約（正規化した依頼の SHA-256）と結果を冪等キーごとに残す。版を足す登録は受付を版と同じバッチに並べ、版を足さない登録は、照合した版が最新のままであることを受付のRepositoryが同じバッチで確かめて受付だけを残す。読んでから書くまでに別の要求が書けば、3回まで読み直す。冪等キーは一つの依頼にだけ使う。版を足す `application/record-organization` も受付を読み、版を足さなかった登録に使った冪等キーを `idempotency_key_reused` で断る。保存の前に読んで断るだけなので、同じ冪等キーの登録と版を足す要求が同時に届くと、両方が通ることがある（`.docs/decisions/016-check-with-if-before-save.md`）。どちらの再送も、それぞれの前の結果を返す。

## 部署の木

`domain/services/check-department-tree.service` が組織のすべての部署を受け取り、親と統合先が同じ組織にあること、子の期間が親の期間に隙間なく覆われること（`HalfOpenPeriod.isCoveredBy`）、統合先が統合した日に存在すること、どの日にも循環しないこと（`parentMapHasCycle`）を確かめる。親の対応は期間の開始日でだけ変わるので、すべての開始日で循環を確かめる。深さに上限は置かない。

`application/record-organization-department` は、組織の部署を一度に読み（上限は500）、保存する版に差し替えた木を確かめる。読んだ時点の組織の部署の版の数をRepositoryの `save` に渡し、別の要求が先に部署を変えていれば同じバッチで取り消す。別々の部署の同時の変更は、版の番号だけでは循環を防げない。

ある日の組織図は `departmentChartOn` が、その日に存在する部署をその日の名称と親で返す。

## 閲覧と監査

組織、部署、組織どうしの関係は、多くが公開された情報の危険度の低い記録なので、保存、閲覧、削除のどれも監査に残さない（`.docs/decisions/015-work-records-leave-no-log.md`）。メモは人について書かれることがあるので残す。メモは `organization:note:read` を持つ人だけが読め、返す前に閲覧した識別子と版を監査に残し、本文は監査に入れない。保存と削除の監査も識別子と版だけを持つ。

## データベースの保護

版の連番、更新の拒否、部署の組織の固定、部署の期間の形、親と統合先が同じ組織の部署であること、記録の無い組織への部署とメモ、メモの対象の固定と取り下げは、`0045_external_organizations_people.sql` のtriggerとCHECKでも確かめる。組織の版の連番は `0070_catalog_heads.sql` から `organization_heads` と比べる。循環と期間の包含は木全体を読むドメインが確かめる。

組織どうしの関係の、版の連番、更新の拒否、二つの組織が記録されていること、期間の重なりは、名前が `organization_relations` で終わるmigrationのtriggerでも確かめる。重なりは保存の前に読んで断り、同時に届いた二つの最初の版は、後の方をtriggerが断る。

## 削除

組織、部署、メモ、組織どうしの関係は危険度の低い記録として、理由を省いて直せ、全ての版ごと消せる（`application/delete-organization`、`delete-organization-department`、`delete-organization-note`、`delete-organization-relation`）。`0069_loosen_commerce_external_records.sql`が、部署かメモが指す組織と、別の部署の親か統合先、メモが指す部署の削除をtriggerで拒否し、消した版の外部リンクの写しと登録の受付を版と一緒に消すtriggerを足した。組織どうしの関係のどれかの版が指す組織も、triggerが拒否する。部署とメモは経路の組織のものだけを消す。所属、連絡先、取引先、取引前の確認、リード、問い合わせ、個人データの請求、株主、活動からの参照と、ファイルが付いているかは、入口のroute（`apps/web/src/routes/external.organizations.$organization.ts` と `external.organizations.$organization.departments.$department.ts`）が各所有者の `interface/queries/is-*-referenced-by-*` で読み、真偽をユースケースに渡す（`organization_referenced`、`department_referenced`）。

## 他の所有者から指すこと

所属は `external/affiliation`、組織と部署の連絡先は `external/contact`、取引先の主体は `external/counterparty` が持ち、部署の期間は `interface/queries/read-department-periods` で渡す。組織の最新の版の法人番号は `interface/queries/read-organization-corporate-number` の `ReadOrganizationCorporateNumber` で読む。問い合わせの台帳にいない相手を法人番号の一致で組織に結び付けるときに `support/inquiry` が使う。

`interface/queries/read-similar-organizations` は、渡した名称か法人番号と同じかもしれない組織の識別子を全て返す。最新の版の法人番号か、名称か別名の全体が一致する組織で、名称は空白と英字の大文字と小文字の違いを無視する。索引 `organization_search` を一度だけ端から読む。どれが同じ相手かは決めず、使う側が人に選ばせる。リードの取引開始が、新しい組織を作る前に使う。

## 検証

命令の形、木の検査、組織図は `domain` の隣の単体試験、確かめる順序と並べる文は `application` の型付きの偽物で、権限、版の競合、冪等な再送、循環、期間の包含、別の組織の親、木の変化の検出、メモの監査とtriggerは `apps/web/src/routes/external.organizations.d1.test.ts` でローカルD1に対して確かめる。相手の仕事と規模の引き継ぎも同じ試験で確かめる。外部リンクの引き継ぎ、一意、登録の作成、吸収、版を足さない受付、別々の組織、再送、権限とtriggerは `apps/web/src/routes/external.organizations.registrations.d1.test.ts` で確かめる。最新の版の表の埋め方と、進め方、戻らないこと、削除で消えることは `apps/web/src/api/http/catalog-heads-migration.d1.test.ts` で確かめる。

検索と絞り込みの当たり方、並び、使う索引は `infrastructure/repositories/organization.repository.d1.test.ts`、似た組織の当たり方と索引は `interface/queries/read-similar-organizations.d1.test.ts`、取引先とリードによる絞り込みの権限、当たり方、続きの読み方、使う索引は `apps/web/src/routes/external.organizations.d1.test.ts` で確かめる。組織どうしの関係は、日と向きの絞り込み、期間の重なり、使う索引を `infrastructure/repositories/organization-relation.repository.d1.test.ts` で、権限、再送、同時の訂正と登録、削除を `apps/web/src/routes/external.organizations.relations.d1.test.ts` で確かめる。行のあるDBへの移行は `apps/web/src/api/http/external` の `organization-relations-migration.d1.test.ts` と `organization-search-migration.d1.test.ts` で確かめる。
