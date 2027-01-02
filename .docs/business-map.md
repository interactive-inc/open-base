# 会社の機能とデータの地図

会社に何があるかを、基盤の機能一覧からではなく、外の分類から並べる。機能一覧から作ると、無いものが見えないため。各行を基盤が持つかは[[scope/index|範囲の判断]]に書く。

## 何と照合したか

- 仕事の面。厚生労働省の[職業能力評価基準の事務系職種](https://www.mhlw.go.jp/stf/newpage_10327.html)の9職種19職務。業種を問わない仕事の分類として公表され、業種ごとの56の分類とは分かれている。能力ユニットの一覧（全体構成の表）まで読み、全ての職務を下の表に載せた。
- 書類の面。国税庁の[帳簿書類等の保存期間](https://www.nta.go.jp/taxes/shiraberu/taxanswer/hojin/5930.htm)と、民間がまとめた[法定保存文書の一覧](https://business.ntt-east.co.jp/column/service/coworkstorage/syorui_hokankikan.html)。後者は抜けを探すためだけに使い、保存の期間の根拠にはしない。期間は[[references/laws/index|法令と保守]]に従う。

2027年1月2日に読んだ。

## 完全と言える範囲と、言えない範囲

- 19職務は全て載せた。職務の中の能力ユニットは、データを生むものだけを拾った。
- 業種だけの法定の帳簿、許認可ごとの帳簿、条例、海外の法令とは照合していない。業種の帳簿は[[scope/industry-specific|業種の専門領域]]として外す。
- 国際的な業務分類（APQC PCF）は、解説で13の大分類を見ただけで、原本の下の階層とは照合していない。
- 実際の会社の書類棚とは照合していない。導入先で地図に無いものが見つかったら、まずこの文書に行を足す。

## 性質の見分け方

[[decisions/053-three-natures-of-data|データの三つの性質]]は提案中で、ここでは仮に使う。

- システム。会社の中身を知らなくても動くもの。権限、承認、履歴。
- 台帳。存在し続け、ほかの記録から指されるもの。人、組織、取引先。
- 出来事。いつ起きたかがある記録。申請、購買、仕訳。

## 仕事の面

| 職務                           | データ                       | 性質         | 基盤の持ち主か判断                                                                             |
| ------------------------------ | ---------------------------- | ------------ | ---------------------------------------------------------------------------------------------- |
| 経営戦略                       | 目標、指標、実績             | 台帳と出来事 | [[company-goals]]                                                                              |
| 経営戦略                       | 事業の計画の文書             | 台帳         | [[features/knowledge/knowledge\|知識管理]]                                                     |
| 人事・人材開発                 | 従業員、雇用、組織、役職     | 台帳         | [[workforce]]、[[organization]]                                                                |
| 人事・人材開発                 | 入社、異動、退職の決定       | 出来事       | [[personnel]]                                                                                  |
| 人事・人材開発                 | 求人、応募、選考             | 出来事       | [[features/talent/recruitment\|採用]]                                                          |
| 人事・人材開発                 | 賃金の結果                   | 出来事       | [[payroll-results]]。計算は[[scope/payroll-calculation]]                                       |
| 人事・人材開発                 | 技能、資格、研修             | 台帳と出来事 | [[skills-and-training]]                                                                        |
| 人事・人材開発                 | 評価、面談                   | 出来事       | [[performance-review]]、[[meetings]]                                                           |
| 労務管理                       | 勤務、残業、休暇             | 出来事       | [[attendance-shifts]]、[[attendance-schedules]]、[[leave]]                                     |
| 労務管理                       | 労使の協定                   | 台帳         | [[regulations]]                                                                                |
| 労務管理                       | 健康診断、委員会、労働災害   | 出来事       | [[occupational-health]]                                                                        |
| 労務管理                       | 社会保険と労働保険の手続き   | 出来事       | [[scope/filing]]、[[scope/national-id]]                                                        |
| 労務管理                       | 福利厚生の制度と利用         | 台帳と出来事 | 制度は[[regulations]]。利用は[[scope/unproven-need]]                                           |
| 企業法務                       | 契約と期限                   | 台帳と出来事 | [[contracts]]                                                                                  |
| 企業法務                       | 署名の経過                   | 出来事       | [[signatures]]                                                                                 |
| 企業法務                       | 知的財産、許認可             | 台帳         | [[scope/permits-and-insurance]]（抜け）                                                        |
| 企業法務                       | 与信と債権の回収             | 出来事       | [[credit-limits]]、[[invoicing]]                                                               |
| 企業法務                       | 紛争と訴訟                   | 出来事       | 専用の置き場は無い。文書は[[files]]、やり取りは[[inquiries]]。[[scope/unproven-need]]          |
| 総務                           | 株主と株式                   | 台帳と出来事 | [[shareholder-register]]                                                                       |
| 総務                           | 株主総会と取締役会、役員     | 出来事、台帳 | [[corporate-meetings]]、[[officers]]                                                           |
| 総務                           | 規程と文書                   | 台帳         | [[regulations]]、[[features/knowledge/knowledge\|知識管理]]、[[files]]                         |
| 総務                           | 備品、施設、車、ソフトウェア | 台帳         | [[assets]]、[[facility-bookings]]、[[vehicles]]、[[licenses]]                                  |
| 総務                           | 損害保険、印章、鍵           | 台帳         | 保険は[[scope/permits-and-insurance]]（抜け）。印章と鍵は[[assets]]                            |
| 総務                           | 防災と事業の継続             | 台帳         | 手順は[[features/knowledge/knowledge\|知識管理]]。緊急の連絡先は[[scope/unproven-need]]        |
| 総務                           | 事故、通報、個人情報の請求   | 出来事       | [[incidents]]、[[features/compliance/whistleblowing\|通報と相談の窓口]]、[[privacy-requests]]  |
| 広報                           | 社内への告知                 | 出来事       | [[announcements]]                                                                              |
| 広報                           | 社外への公表                 | 出来事       | [[scope/output-and-integration]]                                                               |
| 経理                           | 仕訳、総勘定元帳、試算表     | 出来事       | [[journals]]                                                                                   |
| 経理                           | 請求と入金                   | 出来事       | [[invoicing]]、[[billing-plans]]                                                               |
| 経理                           | 経費、支払の依頼             | 出来事       | [[expenses]]、[[payment-requests]]                                                             |
| 経理                           | 固定資産                     | 台帳と出来事 | [[fixed-assets]]                                                                               |
| 経理                           | 消費税の区分と登録番号       | 台帳         | [[consumption-tax]]                                                                            |
| 経理                           | 申告と決算の提出             | 出来事       | [[scope/filing]]                                                                               |
| 資金財務                       | 自社の口座、残高、入出金     | 台帳と出来事 | [[scope/own-accounts]]                                                                         |
| 資金財務                       | 借入と返済の予定             | 台帳と出来事 | 契約は[[contracts]]。返済の予定は[[scope/own-accounts]]                                        |
| 資金財務                       | 有価証券の運用               | 台帳と出来事 | [[scope/unproven-need]]                                                                        |
| 経営管理分析                   | 予算と実績                   | 台帳と出来事 | [[budgets]]                                                                                    |
| 経営管理分析                   | 案件と商品の採算             | 計算         | [[project-profits]]                                                                            |
| 情報システム                   | 利用者、権限、監査           | システム     | [[identity]]、[[roles-and-permissions]]、[[features/system/audit\|監査と証跡]]                 |
| 情報システム                   | AIの担当者と端末             | 台帳         | [[scope/agent-registry]]（候補）                                                               |
| 営業                           | 取引先、社外の人と組織       | 台帳         | [[customers]]、[[external-people]]、[[external-organizations]]                                 |
| 営業                           | 商談、見積、受注             | 出来事       | [[sales-pipeline]]、[[quotations]]、[[orders]]                                                 |
| 営業                           | 対応の履歴、問い合わせ       | 出来事       | [[activities]]、[[inquiries]]                                                                  |
| マーケティング                 | 商品と価格                   | 台帳         | [[offerings]]                                                                                  |
| マーケティング                 | 見込みの相手、声掛けの企画   | 台帳と出来事 | [[leads]]、[[campaigns]]                                                                       |
| 広告                           | 広告の出稿と費用             | 出来事       | 費用は[[purchasing]]。出稿は[[scope/output-and-integration]]                                   |
| 生産管理プランニング           | 工程、品質、原価の計画       | 台帳と出来事 | [[scope/industry-specific]]                                                                    |
| 生産管理オペレーション         | 資材と在庫                   | 台帳と出来事 | [[purchasing]]、[[features/commerce/inventory\|在庫]]。製造の作業は[[scope/industry-specific]] |
| ロジスティクス管理             | 在庫の置き場と数             | 台帳と出来事 | [[features/commerce/inventory\|在庫]]                                                          |
| ロジスティクス・オペレーション | 配送と倉庫の作業             | 出来事       | [[scope/industry-specific]]                                                                    |
| 国際（グローバル）経営管理     | 海外の拠点と外貨             | 台帳と出来事 | [[scope/unproven-need]]                                                                        |
| 貿易                           | 輸出入の書類                 | 出来事       | [[scope/industry-specific]]                                                                    |

## 書類の面

法令か商慣習で残す書類のうち、仕事の面だけでは見落としやすいものを並べる。

| 書類                                                     | 基盤の持ち主か判断                                                   |
| -------------------------------------------------------- | -------------------------------------------------------------------- |
| 総勘定元帳、仕訳帳、売掛金と買掛金の元帳、売上帳と仕入帳 | [[journals]]、[[invoicing]]、[[purchasing]]                          |
| 現金出納帳                                               | [[journals]]。自社の現金の残高は[[scope/own-accounts]]               |
| 固定資産台帳                                             | [[fixed-assets]]                                                     |
| 棚卸表                                                   | [[features/commerce/inventory\|在庫]]                                |
| 貸借対照表、損益計算書                                   | 元になる試算表は[[journals]]。提出の形は[[scope/filing]]             |
| 注文書、契約書、領収書、見積書                           | [[purchasing]]、[[contracts]]、[[expenses]]、[[quotations]]          |
| 定款、株主名簿、議事録                                   | [[regulations]]、[[shareholder-register]]、[[corporate-meetings]]    |
| 労働者名簿、賃金台帳、出勤簿、年次有給休暇管理簿         | [[workforce]]、[[payroll-results]]、[[attendance-shifts]]、[[leave]] |
| 雇入れ、解雇、退職の書類                                 | [[personnel]]                                                        |
| 身元保証書と誓約書                                       | [[files]]。期限の管理は無い。[[scope/unproven-need]]                 |
| 健康診断個人票、面接指導とストレスチェックの結果         | [[occupational-health]]                                              |
| 派遣先管理台帳、障害者と確かめた書類                     | 台帳の形は無い。[[scope/unproven-need]]                              |
| 源泉徴収票、扶養控除等の申告書、社会保険の届の控え       | [[scope/payroll-calculation]]、[[scope/filing]]                      |
| 許可書、認可書、特許と商標の登録証、補助金の申請書       | [[scope/permits-and-insurance]]（抜け）                              |
| 登記の書類、訴訟の書類                                   | [[files]]                                                            |
| 産業廃棄物の管理票、有害な作業の測定の記録               | [[scope/industry-specific]]                                          |

## 見つけた抜け

- 許認可、保険、知的財産、補助金の権利と期限。どの機能も持っていない。[[scope/permits-and-insurance|候補]]にした。
- 自社の口座と資金の見通し。[[scope/own-accounts|持つと決めた]]。
- 派遣先管理台帳、障害者の確認書類、身元保証、緊急の連絡先。該当する会社だけに要るか、使う場面が確かめられていない。使う会社が出たら候補にする。
