# 労働災害の報告期限

発生日、結果、休業日数から、報告時期の目安を返す。労働災害の認定は行わない。

入口は accidentReportDueOf、accidentQuarterOf。既存の版を変更せずに規則を追加し、施行日の前後をこのディレクトリの単体テストで確認する。

リポジトリのルートで `pnpm --dir apps/web exec vitest run safety/accident/lib/reporting` を実行する。
