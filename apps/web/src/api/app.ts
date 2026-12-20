// このファイルは `pnpm run gen:app` が生成する。手で編集しない。
// ルートを足すときはsrc/routesへ置き、生成器を再実行する。
// middleware・エラーハンドラは手書きの api/app-base.ts が持つ。

import { hc } from "hono/client"
import { createAppBase, createRouteApp } from "@/api/app-base"
import * as route1 from "@/routes/accounting.budgets"
import * as route0 from "@/routes/accounting.budgets.$budget.variance"
import * as route2 from "@/routes/accounting.expenses"
import * as route5 from "@/routes/accounting.invoices"
import * as route3 from "@/routes/accounting.invoices.payments"
import * as route4 from "@/routes/accounting.invoices.receivables"
import * as route6 from "@/routes/accounting.journals.accounts"
import * as route7 from "@/routes/accounting.journals.entries"
import * as route8 from "@/routes/accounting.journals.ledgers"
import * as route9 from "@/routes/accounting.journals.periods"
import * as route10 from "@/routes/accounting.journals.trial-balances"
import * as route11 from "@/routes/accounting.taxes.calculations"
import * as route12 from "@/routes/accounting.taxes.deductions"
import * as route13 from "@/routes/accounting.taxes.profiles"
import * as route14 from "@/routes/accounting.taxes.rules"
import * as route19 from "@/routes/app.collections"
import * as route15 from "@/routes/app.collections.exceptions"
import * as route16 from "@/routes/app.collections.grants"
import * as route17 from "@/routes/app.collections.inspect"
import * as route18 from "@/routes/app.collections.search"
import * as route20 from "@/routes/asset.bookings"
import * as route21 from "@/routes/asset.equipment"
import * as route23 from "@/routes/asset.licenses"
import * as route22 from "@/routes/asset.licenses.assignments"
import * as route24 from "@/routes/attendance.leave"
import * as route25 from "@/routes/attendance.schedules"
import * as route26 from "@/routes/attendance.shifts"
import * as route27 from "@/routes/catalog.offerings"
import * as route28 from "@/routes/commerce.activities"
import * as route29 from "@/routes/commerce.contracts"
import * as route30 from "@/routes/commerce.opportunities"
import * as route31 from "@/routes/commerce.orders"
import * as route32 from "@/routes/commerce.purchases"
import * as route33 from "@/routes/commerce.quotations"
import * as route37 from "@/routes/commerce.targets"
import * as route34 from "@/routes/commerce.targets.$target.outlook"
import * as route35 from "@/routes/commerce.targets.probabilities"
import * as route36 from "@/routes/commerce.targets.snapshots"
import * as route38 from "@/routes/company.account-directory"
import * as route39 from "@/routes/company.account-employee-links"
import * as route48 from "@/routes/company.application-requests"
import * as route44 from "@/routes/company.application-requests.$applicationRequest"
import * as route40 from "@/routes/company.application-requests.$applicationRequest.approve"
import * as route41 from "@/routes/company.application-requests.$applicationRequest.reassign-workflow-step"
import * as route42 from "@/routes/company.application-requests.$applicationRequest.reject"
import * as route43 from "@/routes/company.application-requests.$applicationRequest.resubmit"
import * as route45 from "@/routes/company.application-requests.admin"
import * as route46 from "@/routes/company.application-requests.inbox"
import * as route47 from "@/routes/company.application-requests.me"
import * as route49 from "@/routes/company.application-requests.workflow-repairs"
import * as route52 from "@/routes/company.application-templates"
import * as route50 from "@/routes/company.application-templates.$code"
import * as route51 from "@/routes/company.application-templates.$code.workflow"
import * as route54 from "@/routes/company.approval-delegations"
import * as route53 from "@/routes/company.approval-delegations.$approvalDelegation"
import * as route55 from "@/routes/company.assignment-resource-adoptions"
import * as route56 from "@/routes/company.audit-event-exports"
import * as route58 from "@/routes/company.audit-events"
import * as route57 from "@/routes/company.audit-events.$eventId"
import * as route59 from "@/routes/company.authority-resolutions"
import * as route60 from "@/routes/company.bootstrap"
import * as route61 from "@/routes/company.capabilities"
import * as route62 from "@/routes/company.changes"
import * as route63 from "@/routes/company.current-profile"
import * as route65 from "@/routes/company.dashboard"
import * as route64 from "@/routes/company.dashboard.management"
import * as route66 from "@/routes/company.definition-resource-adoptions.$commandId"
import * as route67 from "@/routes/company.definitions"
import * as route69 from "@/routes/company.employee-directory"
import * as route68 from "@/routes/company.employee-directory.$code"
import * as route70 from "@/routes/company.employee-lifecycle.$code.events"
import * as route71 from "@/routes/company.employee-lifecycle.$code.state"
import * as route72 from "@/routes/company.employee-registrations"
import * as route73 from "@/routes/company.employee-resource-adoption-batches"
import * as route74 from "@/routes/company.employee-resource-adoptions"
import * as route75 from "@/routes/company.employees"
import * as route76 from "@/routes/company.employment-start-corrections"
import * as route77 from "@/routes/company.employments"
import * as route78 from "@/routes/company.external-identity-imports"
import * as route79 from "@/routes/company.features"
import * as route80 from "@/routes/company.grade-assignment-history"
import * as route81 from "@/routes/company.grade-award-archives.$commandId"
import * as route82 from "@/routes/company.grade-award-archives.by-employee.$employeeId"
import * as route83 from "@/routes/company.inbox.counts"
import * as route84 from "@/routes/company.legacy-personnel-action-records"
import * as route85 from "@/routes/company.my-direct-reports"
import * as route86 from "@/routes/company.my-organization-units"
import * as route87 from "@/routes/company.my-profile"
import * as route88 from "@/routes/company.notifications"
import * as route89 from "@/routes/company.organization-changes"
import * as route90 from "@/routes/company.organization-profile"
import * as route91 from "@/routes/company.organization-resource-adoptions"
import * as route92 from "@/routes/company.organization-snapshots"
import * as route93 from "@/routes/company.organization-tree"
import * as route96 from "@/routes/company.organization-units"
import * as route95 from "@/routes/company.organization-units.$code"
import * as route94 from "@/routes/company.organization-units.$code.members"
import * as route97 from "@/routes/company.people"
import * as route99 from "@/routes/company.personal-data-erasure-requests"
import * as route98 from "@/routes/company.personal-data-erasure-requests.$personalDataErasureRequest.execute"
import * as route100 from "@/routes/company.personnel-action-events"
import * as route101 from "@/routes/company.personnel-action-executions"
import * as route102 from "@/routes/company.personnel-action-requests"
import * as route103 from "@/routes/company.personnel-actions"
import * as route104 from "@/routes/company.personnel-annotations"
import * as route105 from "@/routes/company.profile"
import * as route106 from "@/routes/company.reporting-lines.$employeeCode"
import * as route107 from "@/routes/company.resource-history.$type.$resource"
import * as route108 from "@/routes/company.responsibility-resource-adoptions"
import * as route110 from "@/routes/company.workforce-connection-completions"
import * as route113 from "@/routes/goal.objectives"
import * as route111 from "@/routes/goal.objectives.indicators"
import * as route112 from "@/routes/goal.objectives.measurements"
import * as route117 from "@/routes/governance.regulations"
import * as route114 from "@/routes/governance.regulations.$regulation.acknowledgments"
import * as route115 from "@/routes/governance.regulations.$regulation.events"
import * as route116 from "@/routes/governance.regulations.effective"
import * as route120 from "@/routes/knowledge.announcements"
import * as route118 from "@/routes/knowledge.announcements.$announcement.acknowledgments"
import * as route119 from "@/routes/knowledge.announcements.$announcement.reminders"
import * as route121 from "@/routes/knowledge.documents"
import * as route122 from "@/routes/party.contacts"
import * as route123 from "@/routes/party.counterparties"
import * as route131 from "@/routes/system.accounts"
import * as route130 from "@/routes/system.accounts.$accountId"
import * as route125 from "@/routes/system.accounts.$accountId.identities"
import * as route124 from "@/routes/system.accounts.$accountId.identities.$identityId"
import * as route126 from "@/routes/system.accounts.$accountId.passkey-enrollments"
import * as route127 from "@/routes/system.accounts.$accountId.password-credentials"
import * as route129 from "@/routes/system.accounts.$accountId.role-bindings"
import * as route128 from "@/routes/system.accounts.$accountId.role-bindings.$bindingId"
import * as route136 from "@/routes/system.attachments"
import * as route134 from "@/routes/system.attachments.$attachmentId"
import * as route133 from "@/routes/system.attachments.$attachmentId.preservations"
import * as route132 from "@/routes/system.attachments.$attachmentId.preservations.$preservationId.release"
import * as route135 from "@/routes/system.attachments.purge-unlinked"
import * as route137 from "@/routes/system.audit-disclosure-policies"
import * as route139 from "@/routes/system.audit-events"
import * as route138 from "@/routes/system.audit-events.$eventId"
import * as route140 from "@/routes/system.auth.password.reset"
import * as route141 from "@/routes/system.batch-jobs"
import * as route142 from "@/routes/system.bootstrap"
import * as route149 from "@/routes/system.connectors"
import * as route148 from "@/routes/system.connectors.$connectorId"
import * as route151 from "@/routes/system.dead-letters"
import * as route150 from "@/routes/system.dead-letters.$deadLetterId.requeue"
import * as route153 from "@/routes/system.deliveries"
import * as route152 from "@/routes/system.deliveries.$deliveryId"
import * as route154 from "@/routes/system.health"
import * as route156 from "@/routes/system.inbox-messages.$messageId"
import * as route159 from "@/routes/system.integration-exchanges"
import * as route158 from "@/routes/system.integration-exchanges.$exchangeId"
import * as route157 from "@/routes/system.integration-exchanges.$exchangeId.reconciliations"
import * as route160 from "@/routes/system.machine-sessions"
import * as route162 from "@/routes/system.notifications"
import * as route161 from "@/routes/system.notifications.$notification"
import * as route163 from "@/routes/system.notifications.unread-count"
import * as route165 from "@/routes/system.passkey-recoveries"
import * as route166 from "@/routes/system.permission-definitions"
import * as route169 from "@/routes/system.preserved-records"
import * as route167 from "@/routes/system.preserved-records.$recordId.content"
import * as route168 from "@/routes/system.preserved-records.$recordId.dossier"
import * as route173 from "@/routes/system.principals"
import * as route172 from "@/routes/system.principals.$principalId"
import * as route171 from "@/routes/system.principals.$principalId.machine-credentials"
import * as route170 from "@/routes/system.principals.$principalId.machine-credentials.$credentialId"
import * as route174 from "@/routes/system.proposals.$number.versions.$version"
import * as route176 from "@/routes/system.roles"
import * as route175 from "@/routes/system.roles.$roleId"
import * as route178 from "@/routes/system.step-up-grants"
import * as route180 from "@/routes/talent.development"
import * as route181 from "@/routes/talent.meetings"
import * as route182 from "@/routes/talent.recognition"
import * as route183 from "@/routes/talent.recruitments.applications"
import * as route184 from "@/routes/talent.recruitments.erasures"
import * as route185 from "@/routes/talent.recruitments.postings"
import * as route186 from "@/routes/talent.responses"
import * as route188 from "@/routes/talent.reviews.cycles"
import * as route187 from "@/routes/talent.reviews.cycles.$cycle"
import * as route192 from "@/routes/talent.reviews.sheets"
import * as route191 from "@/routes/talent.reviews.sheets.$sheet"
import * as route189 from "@/routes/talent.reviews.sheets.$sheet.commands"
import * as route190 from "@/routes/talent.reviews.sheets.$sheet.history"
import * as route193 from "@/routes/talent.surveys"
import * as route195 from "@/routes/work.plans.phases"
import * as route194 from "@/routes/work.plans.phases.$phase.impact"
import * as route196 from "@/routes/work.plans.reports"
import * as route197 from "@/routes/work.projects"
import * as route199 from "@/routes/work.routines.definitions"
import * as route198 from "@/routes/work.routines.definitions.$slug"
import * as route200 from "@/routes/work.routines.runs"
import * as route212 from "@/routes/work.tasks"
import * as route211 from "@/routes/work.tasks.$task"
import * as route201 from "@/routes/work.tasks.$task.accept"
import * as route202 from "@/routes/work.tasks.$task.approve"
import * as route203 from "@/routes/work.tasks.$task.cancel"
import * as route204 from "@/routes/work.tasks.$task.evidence.$attachmentId"
import * as route207 from "@/routes/work.tasks.$task.handovers"
import * as route205 from "@/routes/work.tasks.$task.handovers.accept"
import * as route206 from "@/routes/work.tasks.$task.handovers.decline"
import * as route208 from "@/routes/work.tasks.$task.history"
import * as route209 from "@/routes/work.tasks.$task.results"
import * as route210 from "@/routes/work.tasks.$task.return"

const routePart0 = createRouteApp()
  .get("/accounting/budgets", ...route1.GET)
  .post("/accounting/budgets", ...route1.POST)
  .get("/accounting/budgets/:budget/variance", ...route0.GET)
  .get("/accounting/expenses", ...route2.GET)
  .post("/accounting/expenses", ...route2.POST)
  .get("/accounting/invoices", ...route5.GET)
  .post("/accounting/invoices", ...route5.POST)
  .get("/accounting/invoices/payments", ...route3.GET)
  .post("/accounting/invoices/payments", ...route3.POST)
  .get("/accounting/invoices/receivables", ...route4.GET)
  .get("/accounting/journals/accounts", ...route6.GET)
  .post("/accounting/journals/accounts", ...route6.POST)
  .get("/accounting/journals/entries", ...route7.GET)
  .post("/accounting/journals/entries", ...route7.POST)
  .get("/accounting/journals/ledgers", ...route8.GET)
  .get("/accounting/journals/periods", ...route9.GET)
  .post("/accounting/journals/periods", ...route9.POST)
  .get("/accounting/journals/trial-balances", ...route10.GET)
  .post("/accounting/taxes/calculations", ...route11.POST)
  .post("/accounting/taxes/deductions", ...route12.POST)
  .get("/accounting/taxes/profiles", ...route13.GET)
  .post("/accounting/taxes/profiles", ...route13.POST)
  .get("/accounting/taxes/rules", ...route14.GET)
  .post("/app/collections", ...route19.POST)
  .post("/app/collections/exceptions", ...route15.POST)
  .post("/app/collections/grants", ...route16.POST)
  .post("/app/collections/inspect", ...route17.POST)
  .post("/app/collections/search", ...route18.POST)
  .get("/asset/bookings", ...route20.GET)
  .post("/asset/bookings", ...route20.POST)
  .get("/asset/equipment", ...route21.GET)
  .post("/asset/equipment", ...route21.POST)
  .get("/asset/licenses", ...route23.GET)
  .post("/asset/licenses", ...route23.POST)
  .get("/asset/licenses/assignments", ...route22.GET)
  .post("/asset/licenses/assignments", ...route22.POST)
  .get("/attendance/leave", ...route24.GET)
  .post("/attendance/leave", ...route24.POST)
  .get("/attendance/schedules", ...route25.GET)
  .post("/attendance/schedules", ...route25.POST)
  .get("/attendance/shifts", ...route26.GET)
  .post("/attendance/shifts", ...route26.POST)
  .get("/catalog/offerings", ...route27.GET)
  .post("/catalog/offerings", ...route27.POST)
  .get("/commerce/activities", ...route28.GET)
  .post("/commerce/activities", ...route28.POST)
  .get("/commerce/contracts", ...route29.GET)
  .post("/commerce/contracts", ...route29.POST)

const routePart1 = createRouteApp()
  .get("/commerce/opportunities", ...route30.GET)
  .post("/commerce/opportunities", ...route30.POST)
  .get("/commerce/orders", ...route31.GET)
  .post("/commerce/orders", ...route31.POST)
  .get("/commerce/purchases", ...route32.GET)
  .post("/commerce/purchases", ...route32.POST)
  .get("/commerce/quotations", ...route33.GET)
  .post("/commerce/quotations", ...route33.POST)
  .get("/commerce/targets", ...route37.GET)
  .post("/commerce/targets", ...route37.POST)
  .get("/commerce/targets/probabilities", ...route35.GET)
  .post("/commerce/targets/probabilities", ...route35.POST)
  .get("/commerce/targets/snapshots", ...route36.GET)
  .post("/commerce/targets/snapshots", ...route36.POST)
  .get("/commerce/targets/:target/outlook", ...route34.GET)
  .get("/company/account-directory", ...route38.GET)
  .get("/company/account-employee-links", ...route39.GET)
  .post("/company/account-employee-links", ...route39.POST)

const routePart2 = createRouteApp().get("/company/application-requests", ...route48.GET)

const routePart3 = createRouteApp().post("/company/application-requests", ...route48.POST)

const routePart4 = createRouteApp().get("/company/application-requests/admin", ...route45.GET)

const routePart5 = createRouteApp().get("/company/application-requests/inbox", ...route46.GET)

const routePart6 = createRouteApp().get("/company/application-requests/me", ...route47.GET)

const routePart7 = createRouteApp().get(
  "/company/application-requests/workflow-repairs",
  ...route49.GET,
)

const routePart8 = createRouteApp().get(
  "/company/application-requests/:applicationRequest",
  ...route44.GET,
)

const routePart9 = createRouteApp().put(
  "/company/application-requests/:applicationRequest",
  ...route44.PUT,
)

const routePart10 = createRouteApp().delete(
  "/company/application-requests/:applicationRequest",
  ...route44.DELETE,
)

const routePart11 = createRouteApp().post(
  "/company/application-requests/:applicationRequest/approve",
  ...route40.POST,
)

const routePart12 = createRouteApp().post(
  "/company/application-requests/:applicationRequest/reassign-workflow-step",
  ...route41.POST,
)

const routePart13 = createRouteApp().post(
  "/company/application-requests/:applicationRequest/reject",
  ...route42.POST,
)

const routePart14 = createRouteApp().post(
  "/company/application-requests/:applicationRequest/resubmit",
  ...route43.POST,
)

const routePart15 = createRouteApp().get("/company/application-templates", ...route52.GET)

const routePart16 = createRouteApp().post("/company/application-templates", ...route52.POST)

const routePart17 = createRouteApp().get("/company/application-templates/:code", ...route50.GET)

const routePart18 = createRouteApp().put("/company/application-templates/:code", ...route50.PUT)

const routePart19 = createRouteApp().delete(
  "/company/application-templates/:code",
  ...route50.DELETE,
)

const routePart20 = createRouteApp().get(
  "/company/application-templates/:code/workflow",
  ...route51.GET,
)

const routePart21 = createRouteApp().put(
  "/company/application-templates/:code/workflow",
  ...route51.PUT,
)

const routePart22 = createRouteApp().get("/company/approval-delegations", ...route54.GET)

const routePart23 = createRouteApp().post("/company/approval-delegations", ...route54.POST)

const routePart24 = createRouteApp().delete(
  "/company/approval-delegations/:approvalDelegation",
  ...route53.DELETE,
)

const routePart25 = createRouteApp()
  .get("/company/assignment-resource-adoptions", ...route55.GET)
  .post("/company/assignment-resource-adoptions", ...route55.POST)
  .post("/company/audit-event-exports", ...route56.POST)
  .get("/company/audit-events", ...route58.GET)
  .get("/company/audit-events/:eventId", ...route57.GET)
  .post("/company/authority-resolutions", ...route59.POST)
  .post("/company/bootstrap", ...route60.POST)
  .get("/company/capabilities", ...route61.GET)
  .get("/company/changes", ...route62.GET)
  .get("/company/current-profile", ...route63.GET)
  .get("/company/dashboard", ...route65.GET)
  .get("/company/dashboard/management", ...route64.GET)
  .get("/company/definition-resource-adoptions/:commandId", ...route66.GET)
  .get("/company/definitions", ...route67.GET)
  .post("/company/definitions", ...route67.POST)
  .get("/company/employee-directory", ...route69.GET)
  .get("/company/employee-directory/:code", ...route68.GET)
  .put("/company/employee-directory/:code", ...route68.PUT)
  .get("/company/employee-lifecycle/:code/events", ...route70.GET)
  .get("/company/employee-lifecycle/:code/state", ...route71.GET)
  .post("/company/employee-registrations", ...route72.POST)
  .post("/company/employee-resource-adoption-batches", ...route73.POST)
  .get("/company/employee-resource-adoptions", ...route74.GET)
  .post("/company/employee-resource-adoptions", ...route74.POST)
  .get("/company/employees", ...route75.GET)
  .post("/company/employees", ...route75.POST)
  .get("/company/employment-start-corrections", ...route76.GET)
  .post("/company/employment-start-corrections", ...route76.POST)
  .get("/company/employments", ...route77.GET)
  .post("/company/employments", ...route77.POST)
  .post("/company/external-identity-imports", ...route78.POST)
  .get("/company/features", ...route79.GET)
  .get("/company/grade-assignment-history", ...route80.GET)
  .get("/company/grade-award-archives/by-employee/:employeeId", ...route82.GET)
  .get("/company/grade-award-archives/:commandId", ...route81.GET)
  .get("/company/inbox/counts", ...route83.GET)
  .get("/company/legacy-personnel-action-records", ...route84.GET)
  .get("/company/my-direct-reports", ...route85.GET)
  .get("/company/my-organization-units", ...route86.GET)
  .get("/company/my-profile", ...route87.GET)
  .put("/company/my-profile", ...route87.PUT)
  .post("/company/notifications", ...route88.POST)
  .post("/company/organization-changes", ...route89.POST)
  .get("/company/organization-profile", ...route90.GET)
  .put("/company/organization-profile", ...route90.PUT)
  .get("/company/organization-resource-adoptions", ...route91.GET)
  .post("/company/organization-resource-adoptions", ...route91.POST)
  .get("/company/organization-snapshots", ...route92.GET)

const routePart26 = createRouteApp()
  .get("/company/organization-tree", ...route93.GET)
  .get("/company/organization-units", ...route96.GET)
  .post("/company/organization-units", ...route96.POST)
  .get("/company/organization-units/:code", ...route95.GET)
  .put("/company/organization-units/:code", ...route95.PUT)
  .delete("/company/organization-units/:code", ...route95.DELETE)
  .get("/company/organization-units/:code/members", ...route94.GET)
  .get("/company/people", ...route97.GET)
  .post("/company/people", ...route97.POST)
  .post("/company/personal-data-erasure-requests", ...route99.POST)
  .post(
    "/company/personal-data-erasure-requests/:personalDataErasureRequest/execute",
    ...route98.POST,
  )
  .get("/company/personnel-action-events", ...route100.GET)
  .post("/company/personnel-action-executions", ...route101.POST)

const routePart27 = createRouteApp().get("/company/personnel-action-requests", ...route102.GET)

const routePart28 = createRouteApp().post("/company/personnel-action-requests", ...route102.POST)

const routePart29 = createRouteApp()
  .get("/company/personnel-actions", ...route103.GET)
  .get("/company/personnel-annotations", ...route104.GET)
  .get("/company/profile", ...route105.GET)
  .post("/company/profile", ...route105.POST)
  .get("/company/reporting-lines/:employeeCode", ...route106.GET)
  .get("/company/resource-history/:type/:resource", ...route107.GET)
  .get("/company/responsibility-resource-adoptions", ...route108.GET)
  .post("/company/responsibility-resource-adoptions", ...route108.POST)
  .get("/company/workforce-connection-completions", ...route110.GET)
  .post("/company/workforce-connection-completions", ...route110.POST)
  .get("/goal/objectives", ...route113.GET)
  .post("/goal/objectives", ...route113.POST)
  .get("/goal/objectives/indicators", ...route111.GET)
  .post("/goal/objectives/indicators", ...route111.POST)
  .get("/goal/objectives/measurements", ...route112.GET)
  .post("/goal/objectives/measurements", ...route112.POST)
  .get("/governance/regulations", ...route117.GET)
  .post("/governance/regulations", ...route117.POST)
  .get("/governance/regulations/effective", ...route116.GET)
  .get("/governance/regulations/:regulation/acknowledgments", ...route114.GET)
  .post("/governance/regulations/:regulation/acknowledgments", ...route114.POST)
  .get("/governance/regulations/:regulation/events", ...route115.GET)
  .post("/governance/regulations/:regulation/events", ...route115.POST)
  .get("/knowledge/announcements", ...route120.GET)
  .post("/knowledge/announcements", ...route120.POST)
  .get("/knowledge/announcements/:announcement/acknowledgments", ...route118.GET)
  .post("/knowledge/announcements/:announcement/acknowledgments", ...route118.POST)
  .post("/knowledge/announcements/:announcement/reminders", ...route119.POST)
  .get("/knowledge/documents", ...route121.GET)
  .post("/knowledge/documents", ...route121.POST)
  .get("/party/contacts", ...route122.GET)
  .post("/party/contacts", ...route122.POST)
  .get("/party/counterparties", ...route123.GET)
  .post("/party/counterparties", ...route123.POST)
  .get("/system/accounts", ...route131.GET)
  .post("/system/accounts", ...route131.POST)
  .get("/system/accounts/:accountId", ...route130.GET)
  .patch("/system/accounts/:accountId", ...route130.PATCH)
  .get("/system/accounts/:accountId/identities", ...route125.GET)
  .post("/system/accounts/:accountId/identities", ...route125.POST)
  .get("/system/accounts/:accountId/identities/:identityId", ...route124.GET)
  .delete("/system/accounts/:accountId/identities/:identityId", ...route124.DELETE)
  .post("/system/accounts/:accountId/passkey-enrollments", ...route126.POST)
  .patch("/system/accounts/:accountId/password-credentials", ...route127.PATCH)
  .get("/system/accounts/:accountId/role-bindings", ...route129.GET)
  .post("/system/accounts/:accountId/role-bindings", ...route129.POST)
  .delete("/system/accounts/:accountId/role-bindings/:bindingId", ...route128.DELETE)
  .post("/system/attachments", ...route136.POST)

const routePart30 = createRouteApp()
  .post("/system/attachments/purge-unlinked", ...route135.POST)
  .get("/system/attachments/:attachmentId", ...route134.GET)
  .get("/system/attachments/:attachmentId/preservations", ...route133.GET)
  .post("/system/attachments/:attachmentId/preservations", ...route133.POST)
  .post("/system/attachments/:attachmentId/preservations/:preservationId/release", ...route132.POST)
  .get("/system/audit-disclosure-policies", ...route137.GET)
  .post("/system/audit-disclosure-policies", ...route137.POST)
  .get("/system/audit-events", ...route139.GET)
  .get("/system/audit-events/:eventId", ...route138.GET)
  .post("/system/auth/password/reset", ...route140.POST)
  .patch("/system/auth/password/reset", ...route140.PATCH)
  .get("/system/batch-jobs", ...route141.GET)
  .post("/system/bootstrap", ...route142.POST)
  .get("/system/connectors", ...route149.GET)
  .post("/system/connectors", ...route149.POST)
  .patch("/system/connectors/:connectorId", ...route148.PATCH)
  .get("/system/dead-letters", ...route151.GET)
  .post("/system/dead-letters/:deadLetterId/requeue", ...route150.POST)
  .get("/system/deliveries", ...route153.GET)
  .post("/system/deliveries", ...route153.POST)
  .patch("/system/deliveries/:deliveryId", ...route152.PATCH)
  .get("/system/health", ...route154.GET)
  .patch("/system/inbox-messages/:messageId", ...route156.PATCH)
  .get("/system/integration-exchanges", ...route159.GET)
  .post("/system/integration-exchanges", ...route159.POST)
  .get("/system/integration-exchanges/:exchangeId", ...route158.GET)
  .patch("/system/integration-exchanges/:exchangeId", ...route158.PATCH)
  .get("/system/integration-exchanges/:exchangeId/reconciliations", ...route157.GET)
  .post("/system/integration-exchanges/:exchangeId/reconciliations", ...route157.POST)
  .post("/system/machine-sessions", ...route160.POST)
  .get("/system/notifications", ...route162.GET)
  .post("/system/notifications", ...route162.POST)
  .patch("/system/notifications", ...route162.PATCH)
  .get("/system/notifications/unread-count", ...route163.GET)
  .get("/system/notifications/:notification", ...route161.GET)
  .patch("/system/notifications/:notification", ...route161.PATCH)
  .delete("/system/notifications/:notification", ...route161.DELETE)
  .post("/system/passkey-recoveries", ...route165.POST)
  .get("/system/permission-definitions", ...route166.GET)
  .get("/system/preserved-records", ...route169.GET)
  .get("/system/preserved-records/:recordId/content", ...route167.GET)
  .get("/system/preserved-records/:recordId/dossier", ...route168.GET)
  .get("/system/principals", ...route173.GET)
  .post("/system/principals", ...route173.POST)
  .get("/system/principals/:principalId", ...route172.GET)
  .patch("/system/principals/:principalId", ...route172.PATCH)
  .get("/system/principals/:principalId/machine-credentials", ...route171.GET)
  .post("/system/principals/:principalId/machine-credentials", ...route171.POST)

const routePart31 = createRouteApp()
  .delete("/system/principals/:principalId/machine-credentials/:credentialId", ...route170.DELETE)
  .get("/system/proposals/:number/versions/:version", ...route174.GET)
  .get("/system/roles", ...route176.GET)
  .post("/system/roles", ...route176.POST)
  .get("/system/roles/:roleId", ...route175.GET)
  .patch("/system/roles/:roleId", ...route175.PATCH)
  .delete("/system/roles/:roleId", ...route175.DELETE)
  .post("/system/step-up-grants", ...route178.POST)
  .get("/talent/development", ...route180.GET)
  .post("/talent/development", ...route180.POST)
  .get("/talent/meetings", ...route181.GET)
  .post("/talent/meetings", ...route181.POST)
  .get("/talent/recognition", ...route182.GET)
  .post("/talent/recognition", ...route182.POST)
  .get("/talent/recruitments/applications", ...route183.GET)
  .post("/talent/recruitments/applications", ...route183.POST)
  .get("/talent/recruitments/erasures", ...route184.GET)
  .post("/talent/recruitments/erasures", ...route184.POST)
  .get("/talent/recruitments/postings", ...route185.GET)
  .post("/talent/recruitments/postings", ...route185.POST)
  .get("/talent/responses", ...route186.GET)
  .post("/talent/responses", ...route186.POST)
  .get("/talent/reviews/cycles", ...route188.GET)
  .post("/talent/reviews/cycles", ...route188.POST)
  .get("/talent/reviews/cycles/:cycle", ...route187.GET)
  .get("/talent/reviews/sheets", ...route192.GET)
  .post("/talent/reviews/sheets", ...route192.POST)
  .get("/talent/reviews/sheets/:sheet", ...route191.GET)
  .post("/talent/reviews/sheets/:sheet/commands", ...route189.POST)
  .get("/talent/reviews/sheets/:sheet/history", ...route190.GET)
  .get("/talent/surveys", ...route193.GET)
  .post("/talent/surveys", ...route193.POST)
  .get("/work/plans/phases", ...route195.GET)
  .post("/work/plans/phases", ...route195.POST)
  .get("/work/plans/phases/:phase/impact", ...route194.GET)
  .get("/work/plans/reports", ...route196.GET)
  .post("/work/plans/reports", ...route196.POST)
  .get("/work/projects", ...route197.GET)
  .post("/work/projects", ...route197.POST)
  .get("/work/routines/definitions", ...route199.GET)
  .post("/work/routines/definitions", ...route199.POST)
  .delete("/work/routines/definitions/:slug", ...route198.DELETE)
  .get("/work/routines/runs", ...route200.GET)
  .post("/work/routines/runs", ...route200.POST)
  .get("/work/tasks", ...route212.GET)
  .post("/work/tasks", ...route212.POST)
  .get("/work/tasks/:task", ...route211.GET)
  .post("/work/tasks/:task/accept", ...route201.POST)

const routePart32 = createRouteApp()
  .post("/work/tasks/:task/approve", ...route202.POST)
  .post("/work/tasks/:task/cancel", ...route203.POST)
  .get("/work/tasks/:task/evidence/:attachmentId", ...route204.GET)
  .post("/work/tasks/:task/handovers", ...route207.POST)
  .post("/work/tasks/:task/handovers/accept", ...route205.POST)
  .post("/work/tasks/:task/handovers/decline", ...route206.POST)
  .get("/work/tasks/:task/history", ...route208.GET)
  .post("/work/tasks/:task/results", ...route209.POST)
  .post("/work/tasks/:task/return", ...route210.POST)

export const app = createAppBase()
  .route("/", routePart0)
  .route("/", routePart1)
  .route("/", routePart2)
  .route("/", routePart3)
  .route("/", routePart4)
  .route("/", routePart5)
  .route("/", routePart6)
  .route("/", routePart7)
  .route("/", routePart8)
  .route("/", routePart9)
  .route("/", routePart10)
  .route("/", routePart11)
  .route("/", routePart12)
  .route("/", routePart13)
  .route("/", routePart14)
  .route("/", routePart15)
  .route("/", routePart16)
  .route("/", routePart17)
  .route("/", routePart18)
  .route("/", routePart19)
  .route("/", routePart20)
  .route("/", routePart21)
  .route("/", routePart22)
  .route("/", routePart23)
  .route("/", routePart24)
  .route("/", routePart25)
  .route("/", routePart26)
  .route("/", routePart27)
  .route("/", routePart28)
  .route("/", routePart29)
  .route("/", routePart30)
  .route("/", routePart31)
  .route("/", routePart32)

export type AppType = typeof app

/**
 * routeを小さなHono appへ分割し、hc の型計算を再帰上限内で済ませた Client 型。
 * web/cli はこの型と AppType を type-only で import し、自前の hc<AppType>() に渡す。
 * 実行時に app 本体（全ルート）を消費側のバンドルへ引き込まないよう、ファクトリは置かない。
 */
type ApiClientPart0 = ReturnType<typeof hc<typeof routePart0>>
type ApiClientPart1 = ReturnType<typeof hc<typeof routePart1>>
type ApiClientPart2 = ReturnType<typeof hc<typeof routePart2>>
type ApiClientPart3 = ReturnType<typeof hc<typeof routePart3>>
type ApiClientPart4 = ReturnType<typeof hc<typeof routePart4>>
type ApiClientPart5 = ReturnType<typeof hc<typeof routePart5>>
type ApiClientPart6 = ReturnType<typeof hc<typeof routePart6>>
type ApiClientPart7 = ReturnType<typeof hc<typeof routePart7>>
type ApiClientPart8 = ReturnType<typeof hc<typeof routePart8>>
type ApiClientPart9 = ReturnType<typeof hc<typeof routePart9>>
type ApiClientPart10 = ReturnType<typeof hc<typeof routePart10>>
type ApiClientPart11 = ReturnType<typeof hc<typeof routePart11>>
type ApiClientPart12 = ReturnType<typeof hc<typeof routePart12>>
type ApiClientPart13 = ReturnType<typeof hc<typeof routePart13>>
type ApiClientPart14 = ReturnType<typeof hc<typeof routePart14>>
type ApiClientPart15 = ReturnType<typeof hc<typeof routePart15>>
type ApiClientPart16 = ReturnType<typeof hc<typeof routePart16>>
type ApiClientPart17 = ReturnType<typeof hc<typeof routePart17>>
type ApiClientPart18 = ReturnType<typeof hc<typeof routePart18>>
type ApiClientPart19 = ReturnType<typeof hc<typeof routePart19>>
type ApiClientPart20 = ReturnType<typeof hc<typeof routePart20>>
type ApiClientPart21 = ReturnType<typeof hc<typeof routePart21>>
type ApiClientPart22 = ReturnType<typeof hc<typeof routePart22>>
type ApiClientPart23 = ReturnType<typeof hc<typeof routePart23>>
type ApiClientPart24 = ReturnType<typeof hc<typeof routePart24>>
type ApiClientPart25 = ReturnType<typeof hc<typeof routePart25>>
type ApiClientPart26 = ReturnType<typeof hc<typeof routePart26>>
type ApiClientPart27 = ReturnType<typeof hc<typeof routePart27>>
type ApiClientPart28 = ReturnType<typeof hc<typeof routePart28>>
type ApiClientPart29 = ReturnType<typeof hc<typeof routePart29>>
type ApiClientPart30 = ReturnType<typeof hc<typeof routePart30>>
type ApiClientPart31 = ReturnType<typeof hc<typeof routePart31>>
type ApiClientPart32 = ReturnType<typeof hc<typeof routePart32>>
export type ApiClient = ApiClientPart0 &
  ApiClientPart1 &
  ApiClientPart2 &
  ApiClientPart3 &
  ApiClientPart4 &
  ApiClientPart5 &
  ApiClientPart6 &
  ApiClientPart7 &
  ApiClientPart8 &
  ApiClientPart9 &
  ApiClientPart10 &
  ApiClientPart11 &
  ApiClientPart12 &
  ApiClientPart13 &
  ApiClientPart14 &
  ApiClientPart15 &
  ApiClientPart16 &
  ApiClientPart17 &
  ApiClientPart18 &
  ApiClientPart19 &
  ApiClientPart20 &
  ApiClientPart21 &
  ApiClientPart22 &
  ApiClientPart23 &
  ApiClientPart24 &
  ApiClientPart25 &
  ApiClientPart26 &
  ApiClientPart27 &
  ApiClientPart28 &
  ApiClientPart29 &
  ApiClientPart30 &
  ApiClientPart31 &
  ApiClientPart32
