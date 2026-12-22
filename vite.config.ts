import { defineConfig } from "vite-plus"

export default defineConfig({
  fmt: {
    semi: false,
    ignorePatterns: [".agents/**", ".claude/**"],
  },
  lint: {
    ignorePatterns: [".agents/**", ".claude/**"],
    options: {
      typeAware: true,
    },
    plugins: ["import", "typescript", "unicorn", "oxc"],
    jsPlugins: ["./oxlint/import-layout.js", "./oxlint/statement-layout.js"],
    rules: {
      curly: ["error", "all"],
      "statement-layout/blank-line-between-statements": "error",
      "import/first": "error",
      "import/newline-after-import": [
        "error",
        { count: 1, exactCount: true, considerComments: true },
      ],
      "import-layout/no-blank-line-between-imports": "error",
    },
  },
})
