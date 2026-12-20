// このファイルは `pnpm run gen:app` が生成する。手で編集しない。
// ルートを足すときはsrc/routesへ置き、生成器を再実行する。
// middleware・エラーハンドラは手書きの api/app-base.ts が持つ。

import { hc } from "hono/client"
import { createAppBase, createRouteApp } from "@/api/app-base"
import * as route0 from "@/routes/accounting.expenses"
import * as route3 from "@/routes/accounting.invoices"
import * as route1 from "@/routes/accounting.invoices.payments"
import * as route2 from "@/routes/accounting.invoices.receivables"
import * as route4 from "@/routes/accounting.journals.accounts"
import * as route5 from "@/routes/accounting.journals.entries"
import * as route6 from "@/routes/accounting.journals.ledgers"
import * as route7 from "@/routes/accounting.journals.periods"
import * as route8 from "@/routes/accounting.journals.trial-balances"
import * as route9 from "@/routes/accounting.taxes.calculations"
import * as route10 from "@/routes/accounting.taxes.deductions"
import * as route11 from "@/routes/accounting.taxes.profiles"
import * as route12 from "@/routes/accounting.taxes.rules"
import * as route17 from "@/routes/app.collections"
import * as route13 from "@/routes/app.collections.exceptions"
import * as route14 from "@/routes/app.collections.grants"
import * as route15 from "@/routes/app.collections.inspect"
import * as route16 from "@/routes/app.collections.search"
import * as route18 from "@/routes/asset.bookings"
import * as route19 from "@/routes/asset.equipment"
import * as route21 from "@/routes/asset.licenses"
import * as route20 from "@/routes/asset.licenses.assignments"
import * as route22 from "@/routes/attendance.leave"
import * as route23 from "@/routes/attendance.schedules"
import * as route24 from "@/routes/attendance.shifts"
import * as route25 from "@/routes/catalog.offerings"
import * as route26 from "@/routes/commerce.activities"
import * as route27 from "@/routes/commerce.contracts"
import * as route28 from "@/routes/commerce.opportunities"
import * as route29 from "@/routes/commerce.orders"
import * as route30 from "@/routes/commerce.purchases"
import * as route31 from "@/routes/commerce.quotations"
import * as route35 from "@/routes/commerce.targets"
import * as route32 from "@/routes/commerce.targets.$target.outlook"
import * as route33 from "@/routes/commerce.targets.probabilities"
import * as route34 from "@/routes/commerce.targets.snapshots"
import * as route36 from "@/routes/company.account-directory"
import * as route37 from "@/routes/company.account-employee-links"
import * as route46 from "@/routes/company.application-requests"
import * as route42 from "@/routes/company.application-requests.$applicationRequest"
import * as route38 from "@/routes/company.application-requests.$applicationRequest.approve"
import * as route39 from "@/routes/company.application-requests.$applicationRequest.reassign-workflow-step"
import * as route40 from "@/routes/company.application-requests.$applicationRequest.reject"
import * as route41 from "@/routes/company.application-requests.$applicationRequest.resubmit"
import * as route43 from "@/routes/company.application-requests.admin"
import * as route44 from "@/routes/company.application-requests.inbox"
import * as route45 from "@/routes/company.application-requests.me"
import * as route47 from "@/routes/company.application-requests.workflow-repairs"
import * as route50 from "@/routes/company.application-templates"
import * as route48 from "@/routes/company.application-templates.$code"
import * as route49 from "@/routes/company.application-templates.$code.workflow"
import * as route52 from "@/routes/company.approval-delegations"
import * as route51 from "@/routes/company.approval-delegations.$approvalDelegation"
import * as route53 from "@/routes/company.assignment-resource-adoptions"
import * as route54 from "@/routes/company.audit-event-exports"
import * as route56 from "@/routes/company.audit-events"
import * as route55 from "@/routes/company.audit-events.$eventId"
import * as route57 from "@/routes/company.authority-resolutions"
import * as route58 from "@/routes/company.bootstrap"
import * as route59 from "@/routes/company.capabilities"
import * as route60 from "@/routes/company.changes"
import * as route61 from "@/routes/company.current-profile"
import * as route63 from "@/routes/company.dashboard"
import * as route62 from "@/routes/company.dashboard.management"
import * as route64 from "@/routes/company.definition-resource-adoptions.$commandId"
import * as route65 from "@/routes/company.definitions"
import * as route67 from "@/routes/company.employee-directory"
import * as route66 from "@/routes/company.employee-directory.$code"
import * as route68 from "@/routes/company.employee-lifecycle.$code.events"
import * as route69 from "@/routes/company.employee-lifecycle.$code.state"
import * as route70 from "@/routes/company.employee-registrations"
import * as route71 from "@/routes/company.employee-resource-adoption-batches"
import * as route72 from "@/routes/company.employee-resource-adoptions"
import * as route73 from "@/routes/company.employees"
import * as route74 from "@/routes/company.employment-start-corrections"
import * as route75 from "@/routes/company.employments"
import * as route76 from "@/routes/company.external-identity-imports"
import * as route77 from "@/routes/company.features"
import * as route78 from "@/routes/company.grade-assignment-history"
import * as route79 from "@/routes/company.grade-award-archives.$commandId"
import * as route80 from "@/routes/company.grade-award-archives.by-employee.$employeeId"
import * as route81 from "@/routes/company.inbox.counts"
import * as route82 from "@/routes/company.legacy-personnel-action-records"
import * as route83 from "@/routes/company.my-direct-reports"
import * as route84 from "@/routes/company.my-organization-units"
import * as route85 from "@/routes/company.my-profile"
import * as route86 from "@/routes/company.notifications"
import * as route87 from "@/routes/company.organization-changes"
import * as route88 from "@/routes/company.organization-profile"
import * as route89 from "@/routes/company.organization-resource-adoptions"
import * as route90 from "@/routes/company.organization-snapshots"
import * as route91 from "@/routes/company.organization-tree"
import * as route94 from "@/routes/company.organization-units"
import * as route93 from "@/routes/company.organization-units.$code"
import * as route92 from "@/routes/company.organization-units.$code.members"
import * as route95 from "@/routes/company.people"
import * as route97 from "@/routes/company.personal-data-erasure-requests"
import * as route96 from "@/routes/company.personal-data-erasure-requests.$personalDataErasureRequest.execute"
import * as route98 from "@/routes/company.personnel-action-events"
import * as route99 from "@/routes/company.personnel-action-executions"
import * as route100 from "@/routes/company.personnel-action-requests"
import * as route101 from "@/routes/company.personnel-actions"
import * as route102 from "@/routes/company.personnel-annotations"
import * as route103 from "@/routes/company.profile"
import * as route104 from "@/routes/company.reporting-lines.$employeeCode"
import * as route105 from "@/routes/company.resource-history.$type.$resource"
import * as route106 from "@/routes/company.responsibility-resource-adoptions"
import * as route108 from "@/routes/company.workforce-connection-completions"
import * as route111 from "@/routes/goal.objectives"
import * as route109 from "@/routes/goal.objectives.indicators"
import * as route110 from "@/routes/goal.objectives.measurements"
import * as route114 from "@/routes/knowledge.announcements"
import * as route112 from "@/routes/knowledge.announcements.$announcement.acknowledgments"
import * as route113 from "@/routes/knowledge.announcements.$announcement.reminders"
import * as route115 from "@/routes/knowledge.documents"
import * as route116 from "@/routes/party.contacts"
import * as route117 from "@/routes/party.counterparties"
import * as route125 from "@/routes/system.accounts"
import * as route124 from "@/routes/system.accounts.$accountId"
import * as route119 from "@/routes/system.accounts.$accountId.identities"
import * as route118 from "@/routes/system.accounts.$accountId.identities.$identityId"
import * as route120 from "@/routes/system.accounts.$accountId.passkey-enrollments"
import * as route121 from "@/routes/system.accounts.$accountId.password-credentials"
import * as route123 from "@/routes/system.accounts.$accountId.role-bindings"
import * as route122 from "@/routes/system.accounts.$accountId.role-bindings.$bindingId"
import * as route130 from "@/routes/system.attachments"
import * as route128 from "@/routes/system.attachments.$attachmentId"
import * as route127 from "@/routes/system.attachments.$attachmentId.preservations"
import * as route126 from "@/routes/system.attachments.$attachmentId.preservations.$preservationId.release"
import * as route129 from "@/routes/system.attachments.purge-unlinked"
import * as route131 from "@/routes/system.audit-disclosure-policies"
import * as route133 from "@/routes/system.audit-events"
import * as route132 from "@/routes/system.audit-events.$eventId"
import * as route134 from "@/routes/system.auth.password.reset"
import * as route135 from "@/routes/system.batch-jobs"
import * as route136 from "@/routes/system.bootstrap"
import * as route143 from "@/routes/system.connectors"
import * as route142 from "@/routes/system.connectors.$connectorId"
import * as route145 from "@/routes/system.dead-letters"
import * as route144 from "@/routes/system.dead-letters.$deadLetterId.requeue"
import * as route147 from "@/routes/system.deliveries"
import * as route146 from "@/routes/system.deliveries.$deliveryId"
import * as route148 from "@/routes/system.health"
import * as route150 from "@/routes/system.inbox-messages.$messageId"
import * as route153 from "@/routes/system.integration-exchanges"
import * as route152 from "@/routes/system.integration-exchanges.$exchangeId"
import * as route151 from "@/routes/system.integration-exchanges.$exchangeId.reconciliations"
import * as route154 from "@/routes/system.machine-sessions"
import * as route156 from "@/routes/system.notifications"
import * as route155 from "@/routes/system.notifications.$notification"
import * as route157 from "@/routes/system.notifications.unread-count"
import * as route159 from "@/routes/system.passkey-recoveries"
import * as route160 from "@/routes/system.permission-definitions"
import * as route163 from "@/routes/system.preserved-records"
import * as route161 from "@/routes/system.preserved-records.$recordId.content"
import * as route162 from "@/routes/system.preserved-records.$recordId.dossier"
import * as route167 from "@/routes/system.principals"
import * as route166 from "@/routes/system.principals.$principalId"
import * as route165 from "@/routes/system.principals.$principalId.machine-credentials"
import * as route164 from "@/routes/system.principals.$principalId.machine-credentials.$credentialId"
import * as route168 from "@/routes/system.proposals.$number.versions.$version"
import * as route170 from "@/routes/system.roles"
import * as route169 from "@/routes/system.roles.$roleId"
import * as route172 from "@/routes/system.step-up-grants"
import * as route174 from "@/routes/talent.development"
import * as route175 from "@/routes/talent.meetings"
import * as route176 from "@/routes/talent.recognition"
import * as route177 from "@/routes/talent.recruitments.applications"
import * as route178 from "@/routes/talent.recruitments.erasures"
import * as route179 from "@/routes/talent.recruitments.postings"
import * as route180 from "@/routes/talent.responses"
import * as route182 from "@/routes/talent.reviews.cycles"
import * as route181 from "@/routes/talent.reviews.cycles.$cycle"
import * as route186 from "@/routes/talent.reviews.sheets"
import * as route185 from "@/routes/talent.reviews.sheets.$sheet"
import * as route183 from "@/routes/talent.reviews.sheets.$sheet.commands"
import * as route184 from "@/routes/talent.reviews.sheets.$sheet.history"
import * as route187 from "@/routes/talent.surveys"
import * as route189 from "@/routes/work.plans.phases"
import * as route188 from "@/routes/work.plans.phases.$phase.impact"
import * as route190 from "@/routes/work.plans.reports"
import * as route191 from "@/routes/work.projects"
import * as route193 from "@/routes/work.routines.definitions"
import * as route192 from "@/routes/work.routines.definitions.$slug"
import * as route194 from "@/routes/work.routines.runs"
import * as route206 from "@/routes/work.tasks"
import * as route205 from "@/routes/work.tasks.$task"
import * as route195 from "@/routes/work.tasks.$task.accept"
import * as route196 from "@/routes/work.tasks.$task.approve"
import * as route197 from "@/routes/work.tasks.$task.cancel"
import * as route198 from "@/routes/work.tasks.$task.evidence.$attachmentId"
import * as route201 from "@/routes/work.tasks.$task.handovers"
import * as route199 from "@/routes/work.tasks.$task.handovers.accept"
import * as route200 from "@/routes/work.tasks.$task.handovers.decline"
import * as route202 from "@/routes/work.tasks.$task.history"
import * as route203 from "@/routes/work.tasks.$task.results"
import * as route204 from "@/routes/work.tasks.$task.return"

const routePart0 = createRouteApp()
  .get("/accounting/expenses", ...route0.GET)
  .post("/accounting/expenses", ...route0.POST)
  .get("/accounting/invoices", ...route3.GET)
  .post("/accounting/invoices", ...route3.POST)
  .get("/accounting/invoices/payments", ...route1.GET)
  .post("/accounting/invoices/payments", ...route1.POST)
  .get("/accounting/invoices/receivables", ...route2.GET)
  .get("/accounting/journals/accounts", ...route4.GET)
  .post("/accounting/journals/accounts", ...route4.POST)
  .get("/accounting/journals/entries", ...route5.GET)
  .post("/accounting/journals/entries", ...route5.POST)
  .get("/accounting/journals/ledgers", ...route6.GET)
  .get("/accounting/journals/periods", ...route7.GET)
  .post("/accounting/journals/periods", ...route7.POST)
  .get("/accounting/journals/trial-balances", ...route8.GET)
  .post("/accounting/taxes/calculations", ...route9.POST)
  .post("/accounting/taxes/deductions", ...route10.POST)
  .get("/accounting/taxes/profiles", ...route11.GET)
  .post("/accounting/taxes/profiles", ...route11.POST)
  .get("/accounting/taxes/rules", ...route12.GET)
  .post("/app/collections", ...route17.POST)
  .post("/app/collections/exceptions", ...route13.POST)
  .post("/app/collections/grants", ...route14.POST)
  .post("/app/collections/inspect", ...route15.POST)
  .post("/app/collections/search", ...route16.POST)
  .get("/asset/bookings", ...route18.GET)
  .post("/asset/bookings", ...route18.POST)
  .get("/asset/equipment", ...route19.GET)
  .post("/asset/equipment", ...route19.POST)
  .get("/asset/licenses", ...route21.GET)
  .post("/asset/licenses", ...route21.POST)
  .get("/asset/licenses/assignments", ...route20.GET)
  .post("/asset/licenses/assignments", ...route20.POST)
  .get("/attendance/leave", ...route22.GET)
  .post("/attendance/leave", ...route22.POST)
  .get("/attendance/schedules", ...route23.GET)
  .post("/attendance/schedules", ...route23.POST)
  .get("/attendance/shifts", ...route24.GET)
  .post("/attendance/shifts", ...route24.POST)
  .get("/catalog/offerings", ...route25.GET)
  .post("/catalog/offerings", ...route25.POST)
  .get("/commerce/activities", ...route26.GET)
  .post("/commerce/activities", ...route26.POST)
  .get("/commerce/contracts", ...route27.GET)
  .post("/commerce/contracts", ...route27.POST)
  .get("/commerce/opportunities", ...route28.GET)
  .post("/commerce/opportunities", ...route28.POST)
  .get("/commerce/orders", ...route29.GET)

const routePart1 = createRouteApp()
  .post("/commerce/orders", ...route29.POST)
  .get("/commerce/purchases", ...route30.GET)
  .post("/commerce/purchases", ...route30.POST)
  .get("/commerce/quotations", ...route31.GET)
  .post("/commerce/quotations", ...route31.POST)
  .get("/commerce/targets", ...route35.GET)
  .post("/commerce/targets", ...route35.POST)
  .get("/commerce/targets/probabilities", ...route33.GET)
  .post("/commerce/targets/probabilities", ...route33.POST)
  .get("/commerce/targets/snapshots", ...route34.GET)
  .post("/commerce/targets/snapshots", ...route34.POST)
  .get("/commerce/targets/:target/outlook", ...route32.GET)
  .get("/company/account-directory", ...route36.GET)
  .get("/company/account-employee-links", ...route37.GET)
  .post("/company/account-employee-links", ...route37.POST)

const routePart2 = createRouteApp().get("/company/application-requests", ...route46.GET)

const routePart3 = createRouteApp().post("/company/application-requests", ...route46.POST)

const routePart4 = createRouteApp().get("/company/application-requests/admin", ...route43.GET)

const routePart5 = createRouteApp().get("/company/application-requests/inbox", ...route44.GET)

const routePart6 = createRouteApp().get("/company/application-requests/me", ...route45.GET)

const routePart7 = createRouteApp().get(
  "/company/application-requests/workflow-repairs",
  ...route47.GET,
)

const routePart8 = createRouteApp().get(
  "/company/application-requests/:applicationRequest",
  ...route42.GET,
)

const routePart9 = createRouteApp().put(
  "/company/application-requests/:applicationRequest",
  ...route42.PUT,
)

const routePart10 = createRouteApp().delete(
  "/company/application-requests/:applicationRequest",
  ...route42.DELETE,
)

const routePart11 = createRouteApp().post(
  "/company/application-requests/:applicationRequest/approve",
  ...route38.POST,
)

const routePart12 = createRouteApp().post(
  "/company/application-requests/:applicationRequest/reassign-workflow-step",
  ...route39.POST,
)

const routePart13 = createRouteApp().post(
  "/company/application-requests/:applicationRequest/reject",
  ...route40.POST,
)

const routePart14 = createRouteApp().post(
  "/company/application-requests/:applicationRequest/resubmit",
  ...route41.POST,
)

const routePart15 = createRouteApp().get("/company/application-templates", ...route50.GET)

const routePart16 = createRouteApp().post("/company/application-templates", ...route50.POST)

const routePart17 = createRouteApp().get("/company/application-templates/:code", ...route48.GET)

const routePart18 = createRouteApp().put("/company/application-templates/:code", ...route48.PUT)

const routePart19 = createRouteApp().delete(
  "/company/application-templates/:code",
  ...route48.DELETE,
)

const routePart20 = createRouteApp().get(
  "/company/application-templates/:code/workflow",
  ...route49.GET,
)

const routePart21 = createRouteApp().put(
  "/company/application-templates/:code/workflow",
  ...route49.PUT,
)

const routePart22 = createRouteApp().get("/company/approval-delegations", ...route52.GET)

const routePart23 = createRouteApp().post("/company/approval-delegations", ...route52.POST)

const routePart24 = createRouteApp().delete(
  "/company/approval-delegations/:approvalDelegation",
  ...route51.DELETE,
)

const routePart25 = createRouteApp()
  .get("/company/assignment-resource-adoptions", ...route53.GET)
  .post("/company/assignment-resource-adoptions", ...route53.POST)
  .post("/company/audit-event-exports", ...route54.POST)
  .get("/company/audit-events", ...route56.GET)
  .get("/company/audit-events/:eventId", ...route55.GET)
  .post("/company/authority-resolutions", ...route57.POST)
  .post("/company/bootstrap", ...route58.POST)
  .get("/company/capabilities", ...route59.GET)
  .get("/company/changes", ...route60.GET)
  .get("/company/current-profile", ...route61.GET)
  .get("/company/dashboard", ...route63.GET)
  .get("/company/dashboard/management", ...route62.GET)
  .get("/company/definition-resource-adoptions/:commandId", ...route64.GET)
  .get("/company/definitions", ...route65.GET)
  .post("/company/definitions", ...route65.POST)
  .get("/company/employee-directory", ...route67.GET)
  .get("/company/employee-directory/:code", ...route66.GET)
  .put("/company/employee-directory/:code", ...route66.PUT)
  .get("/company/employee-lifecycle/:code/events", ...route68.GET)
  .get("/company/employee-lifecycle/:code/state", ...route69.GET)
  .post("/company/employee-registrations", ...route70.POST)
  .post("/company/employee-resource-adoption-batches", ...route71.POST)
  .get("/company/employee-resource-adoptions", ...route72.GET)
  .post("/company/employee-resource-adoptions", ...route72.POST)
  .get("/company/employees", ...route73.GET)
  .post("/company/employees", ...route73.POST)
  .get("/company/employment-start-corrections", ...route74.GET)
  .post("/company/employment-start-corrections", ...route74.POST)
  .get("/company/employments", ...route75.GET)
  .post("/company/employments", ...route75.POST)
  .post("/company/external-identity-imports", ...route76.POST)
  .get("/company/features", ...route77.GET)
  .get("/company/grade-assignment-history", ...route78.GET)
  .get("/company/grade-award-archives/by-employee/:employeeId", ...route80.GET)
  .get("/company/grade-award-archives/:commandId", ...route79.GET)
  .get("/company/inbox/counts", ...route81.GET)
  .get("/company/legacy-personnel-action-records", ...route82.GET)
  .get("/company/my-direct-reports", ...route83.GET)
  .get("/company/my-organization-units", ...route84.GET)
  .get("/company/my-profile", ...route85.GET)
  .put("/company/my-profile", ...route85.PUT)
  .post("/company/notifications", ...route86.POST)
  .post("/company/organization-changes", ...route87.POST)
  .get("/company/organization-profile", ...route88.GET)
  .put("/company/organization-profile", ...route88.PUT)
  .get("/company/organization-resource-adoptions", ...route89.GET)
  .post("/company/organization-resource-adoptions", ...route89.POST)
  .get("/company/organization-snapshots", ...route90.GET)

const routePart26 = createRouteApp()
  .get("/company/organization-tree", ...route91.GET)
  .get("/company/organization-units", ...route94.GET)
  .post("/company/organization-units", ...route94.POST)
  .get("/company/organization-units/:code", ...route93.GET)
  .put("/company/organization-units/:code", ...route93.PUT)
  .delete("/company/organization-units/:code", ...route93.DELETE)
  .get("/company/organization-units/:code/members", ...route92.GET)
  .get("/company/people", ...route95.GET)
  .post("/company/people", ...route95.POST)
  .post("/company/personal-data-erasure-requests", ...route97.POST)
  .post(
    "/company/personal-data-erasure-requests/:personalDataErasureRequest/execute",
    ...route96.POST,
  )
  .get("/company/personnel-action-events", ...route98.GET)
  .post("/company/personnel-action-executions", ...route99.POST)

const routePart27 = createRouteApp().get("/company/personnel-action-requests", ...route100.GET)

const routePart28 = createRouteApp().post("/company/personnel-action-requests", ...route100.POST)

const routePart29 = createRouteApp()
  .get("/company/personnel-actions", ...route101.GET)
  .get("/company/personnel-annotations", ...route102.GET)
  .get("/company/profile", ...route103.GET)
  .post("/company/profile", ...route103.POST)
  .get("/company/reporting-lines/:employeeCode", ...route104.GET)
  .get("/company/resource-history/:type/:resource", ...route105.GET)
  .get("/company/responsibility-resource-adoptions", ...route106.GET)
  .post("/company/responsibility-resource-adoptions", ...route106.POST)
  .get("/company/workforce-connection-completions", ...route108.GET)
  .post("/company/workforce-connection-completions", ...route108.POST)
  .get("/goal/objectives", ...route111.GET)
  .post("/goal/objectives", ...route111.POST)
  .get("/goal/objectives/indicators", ...route109.GET)
  .post("/goal/objectives/indicators", ...route109.POST)
  .get("/goal/objectives/measurements", ...route110.GET)
  .post("/goal/objectives/measurements", ...route110.POST)
  .get("/knowledge/announcements", ...route114.GET)
  .post("/knowledge/announcements", ...route114.POST)
  .get("/knowledge/announcements/:announcement/acknowledgments", ...route112.GET)
  .post("/knowledge/announcements/:announcement/acknowledgments", ...route112.POST)
  .post("/knowledge/announcements/:announcement/reminders", ...route113.POST)
  .get("/knowledge/documents", ...route115.GET)
  .post("/knowledge/documents", ...route115.POST)
  .get("/party/contacts", ...route116.GET)
  .post("/party/contacts", ...route116.POST)
  .get("/party/counterparties", ...route117.GET)
  .post("/party/counterparties", ...route117.POST)
  .get("/system/accounts", ...route125.GET)
  .post("/system/accounts", ...route125.POST)
  .get("/system/accounts/:accountId", ...route124.GET)
  .patch("/system/accounts/:accountId", ...route124.PATCH)
  .get("/system/accounts/:accountId/identities", ...route119.GET)
  .post("/system/accounts/:accountId/identities", ...route119.POST)
  .get("/system/accounts/:accountId/identities/:identityId", ...route118.GET)
  .delete("/system/accounts/:accountId/identities/:identityId", ...route118.DELETE)
  .post("/system/accounts/:accountId/passkey-enrollments", ...route120.POST)
  .patch("/system/accounts/:accountId/password-credentials", ...route121.PATCH)
  .get("/system/accounts/:accountId/role-bindings", ...route123.GET)
  .post("/system/accounts/:accountId/role-bindings", ...route123.POST)
  .delete("/system/accounts/:accountId/role-bindings/:bindingId", ...route122.DELETE)
  .post("/system/attachments", ...route130.POST)
  .post("/system/attachments/purge-unlinked", ...route129.POST)
  .get("/system/attachments/:attachmentId", ...route128.GET)
  .get("/system/attachments/:attachmentId/preservations", ...route127.GET)
  .post("/system/attachments/:attachmentId/preservations", ...route127.POST)
  .post("/system/attachments/:attachmentId/preservations/:preservationId/release", ...route126.POST)
  .get("/system/audit-disclosure-policies", ...route131.GET)
  .post("/system/audit-disclosure-policies", ...route131.POST)

const routePart30 = createRouteApp()
  .get("/system/audit-events", ...route133.GET)
  .get("/system/audit-events/:eventId", ...route132.GET)
  .post("/system/auth/password/reset", ...route134.POST)
  .patch("/system/auth/password/reset", ...route134.PATCH)
  .get("/system/batch-jobs", ...route135.GET)
  .post("/system/bootstrap", ...route136.POST)
  .get("/system/connectors", ...route143.GET)
  .post("/system/connectors", ...route143.POST)
  .patch("/system/connectors/:connectorId", ...route142.PATCH)
  .get("/system/dead-letters", ...route145.GET)
  .post("/system/dead-letters/:deadLetterId/requeue", ...route144.POST)
  .get("/system/deliveries", ...route147.GET)
  .post("/system/deliveries", ...route147.POST)
  .patch("/system/deliveries/:deliveryId", ...route146.PATCH)
  .get("/system/health", ...route148.GET)
  .patch("/system/inbox-messages/:messageId", ...route150.PATCH)
  .get("/system/integration-exchanges", ...route153.GET)
  .post("/system/integration-exchanges", ...route153.POST)
  .get("/system/integration-exchanges/:exchangeId", ...route152.GET)
  .patch("/system/integration-exchanges/:exchangeId", ...route152.PATCH)
  .get("/system/integration-exchanges/:exchangeId/reconciliations", ...route151.GET)
  .post("/system/integration-exchanges/:exchangeId/reconciliations", ...route151.POST)
  .post("/system/machine-sessions", ...route154.POST)
  .get("/system/notifications", ...route156.GET)
  .post("/system/notifications", ...route156.POST)
  .patch("/system/notifications", ...route156.PATCH)
  .get("/system/notifications/unread-count", ...route157.GET)
  .get("/system/notifications/:notification", ...route155.GET)
  .patch("/system/notifications/:notification", ...route155.PATCH)
  .delete("/system/notifications/:notification", ...route155.DELETE)
  .post("/system/passkey-recoveries", ...route159.POST)
  .get("/system/permission-definitions", ...route160.GET)
  .get("/system/preserved-records", ...route163.GET)
  .get("/system/preserved-records/:recordId/content", ...route161.GET)
  .get("/system/preserved-records/:recordId/dossier", ...route162.GET)
  .get("/system/principals", ...route167.GET)
  .post("/system/principals", ...route167.POST)
  .get("/system/principals/:principalId", ...route166.GET)
  .patch("/system/principals/:principalId", ...route166.PATCH)
  .get("/system/principals/:principalId/machine-credentials", ...route165.GET)
  .post("/system/principals/:principalId/machine-credentials", ...route165.POST)
  .delete("/system/principals/:principalId/machine-credentials/:credentialId", ...route164.DELETE)
  .get("/system/proposals/:number/versions/:version", ...route168.GET)
  .get("/system/roles", ...route170.GET)
  .post("/system/roles", ...route170.POST)
  .get("/system/roles/:roleId", ...route169.GET)
  .patch("/system/roles/:roleId", ...route169.PATCH)
  .delete("/system/roles/:roleId", ...route169.DELETE)

const routePart31 = createRouteApp()
  .post("/system/step-up-grants", ...route172.POST)
  .get("/talent/development", ...route174.GET)
  .post("/talent/development", ...route174.POST)
  .get("/talent/meetings", ...route175.GET)
  .post("/talent/meetings", ...route175.POST)
  .get("/talent/recognition", ...route176.GET)
  .post("/talent/recognition", ...route176.POST)
  .get("/talent/recruitments/applications", ...route177.GET)
  .post("/talent/recruitments/applications", ...route177.POST)
  .get("/talent/recruitments/erasures", ...route178.GET)
  .post("/talent/recruitments/erasures", ...route178.POST)
  .get("/talent/recruitments/postings", ...route179.GET)
  .post("/talent/recruitments/postings", ...route179.POST)
  .get("/talent/responses", ...route180.GET)
  .post("/talent/responses", ...route180.POST)
  .get("/talent/reviews/cycles", ...route182.GET)
  .post("/talent/reviews/cycles", ...route182.POST)
  .get("/talent/reviews/cycles/:cycle", ...route181.GET)
  .get("/talent/reviews/sheets", ...route186.GET)
  .post("/talent/reviews/sheets", ...route186.POST)
  .get("/talent/reviews/sheets/:sheet", ...route185.GET)
  .post("/talent/reviews/sheets/:sheet/commands", ...route183.POST)
  .get("/talent/reviews/sheets/:sheet/history", ...route184.GET)
  .get("/talent/surveys", ...route187.GET)
  .post("/talent/surveys", ...route187.POST)
  .get("/work/plans/phases", ...route189.GET)
  .post("/work/plans/phases", ...route189.POST)
  .get("/work/plans/phases/:phase/impact", ...route188.GET)
  .get("/work/plans/reports", ...route190.GET)
  .post("/work/plans/reports", ...route190.POST)
  .get("/work/projects", ...route191.GET)
  .post("/work/projects", ...route191.POST)
  .get("/work/routines/definitions", ...route193.GET)
  .post("/work/routines/definitions", ...route193.POST)
  .delete("/work/routines/definitions/:slug", ...route192.DELETE)
  .get("/work/routines/runs", ...route194.GET)
  .post("/work/routines/runs", ...route194.POST)
  .get("/work/tasks", ...route206.GET)
  .post("/work/tasks", ...route206.POST)
  .get("/work/tasks/:task", ...route205.GET)
  .post("/work/tasks/:task/accept", ...route195.POST)
  .post("/work/tasks/:task/approve", ...route196.POST)
  .post("/work/tasks/:task/cancel", ...route197.POST)
  .get("/work/tasks/:task/evidence/:attachmentId", ...route198.GET)
  .post("/work/tasks/:task/handovers", ...route201.POST)
  .post("/work/tasks/:task/handovers/accept", ...route199.POST)
  .post("/work/tasks/:task/handovers/decline", ...route200.POST)
  .get("/work/tasks/:task/history", ...route202.GET)

const routePart32 = createRouteApp()
  .post("/work/tasks/:task/results", ...route203.POST)
  .post("/work/tasks/:task/return", ...route204.POST)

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
