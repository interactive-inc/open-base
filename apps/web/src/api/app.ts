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
import * as route20 from "@/routes/attendance.leave"
import * as route21 from "@/routes/attendance.schedules"
import * as route22 from "@/routes/attendance.shifts"
import * as route23 from "@/routes/catalog.offerings"
import * as route24 from "@/routes/commerce.activities"
import * as route25 from "@/routes/commerce.contracts"
import * as route26 from "@/routes/commerce.opportunities"
import * as route27 from "@/routes/commerce.orders"
import * as route28 from "@/routes/commerce.purchases"
import * as route29 from "@/routes/commerce.quotations"
import * as route30 from "@/routes/company.account-directory"
import * as route31 from "@/routes/company.account-employee-links"
import * as route40 from "@/routes/company.application-requests"
import * as route36 from "@/routes/company.application-requests.$applicationRequest"
import * as route32 from "@/routes/company.application-requests.$applicationRequest.approve"
import * as route33 from "@/routes/company.application-requests.$applicationRequest.reassign-workflow-step"
import * as route34 from "@/routes/company.application-requests.$applicationRequest.reject"
import * as route35 from "@/routes/company.application-requests.$applicationRequest.resubmit"
import * as route37 from "@/routes/company.application-requests.admin"
import * as route38 from "@/routes/company.application-requests.inbox"
import * as route39 from "@/routes/company.application-requests.me"
import * as route41 from "@/routes/company.application-requests.workflow-repairs"
import * as route44 from "@/routes/company.application-templates"
import * as route42 from "@/routes/company.application-templates.$code"
import * as route43 from "@/routes/company.application-templates.$code.workflow"
import * as route46 from "@/routes/company.approval-delegations"
import * as route45 from "@/routes/company.approval-delegations.$approvalDelegation"
import * as route47 from "@/routes/company.assignment-resource-adoptions"
import * as route48 from "@/routes/company.audit-event-exports"
import * as route50 from "@/routes/company.audit-events"
import * as route49 from "@/routes/company.audit-events.$eventId"
import * as route51 from "@/routes/company.authority-resolutions"
import * as route52 from "@/routes/company.bootstrap"
import * as route53 from "@/routes/company.capabilities"
import * as route54 from "@/routes/company.changes"
import * as route55 from "@/routes/company.current-profile"
import * as route57 from "@/routes/company.dashboard"
import * as route56 from "@/routes/company.dashboard.management"
import * as route58 from "@/routes/company.definition-resource-adoptions.$commandId"
import * as route59 from "@/routes/company.definitions"
import * as route61 from "@/routes/company.employee-directory"
import * as route60 from "@/routes/company.employee-directory.$code"
import * as route62 from "@/routes/company.employee-lifecycle.$code.events"
import * as route63 from "@/routes/company.employee-lifecycle.$code.state"
import * as route64 from "@/routes/company.employee-registrations"
import * as route65 from "@/routes/company.employee-resource-adoption-batches"
import * as route66 from "@/routes/company.employee-resource-adoptions"
import * as route67 from "@/routes/company.employees"
import * as route68 from "@/routes/company.employment-start-corrections"
import * as route69 from "@/routes/company.employments"
import * as route70 from "@/routes/company.external-identity-imports"
import * as route71 from "@/routes/company.features"
import * as route72 from "@/routes/company.grade-assignment-history"
import * as route73 from "@/routes/company.grade-award-archives.$commandId"
import * as route74 from "@/routes/company.grade-award-archives.by-employee.$employeeId"
import * as route75 from "@/routes/company.inbox.counts"
import * as route76 from "@/routes/company.legacy-personnel-action-records"
import * as route77 from "@/routes/company.my-direct-reports"
import * as route78 from "@/routes/company.my-organization-units"
import * as route79 from "@/routes/company.my-profile"
import * as route80 from "@/routes/company.notifications"
import * as route81 from "@/routes/company.organization-changes"
import * as route82 from "@/routes/company.organization-profile"
import * as route83 from "@/routes/company.organization-resource-adoptions"
import * as route84 from "@/routes/company.organization-snapshots"
import * as route85 from "@/routes/company.organization-tree"
import * as route88 from "@/routes/company.organization-units"
import * as route87 from "@/routes/company.organization-units.$code"
import * as route86 from "@/routes/company.organization-units.$code.members"
import * as route89 from "@/routes/company.people"
import * as route91 from "@/routes/company.personal-data-erasure-requests"
import * as route90 from "@/routes/company.personal-data-erasure-requests.$personalDataErasureRequest.execute"
import * as route92 from "@/routes/company.personnel-action-events"
import * as route93 from "@/routes/company.personnel-action-executions"
import * as route94 from "@/routes/company.personnel-action-requests"
import * as route95 from "@/routes/company.personnel-actions"
import * as route96 from "@/routes/company.personnel-annotations"
import * as route97 from "@/routes/company.profile"
import * as route98 from "@/routes/company.reporting-lines.$employeeCode"
import * as route99 from "@/routes/company.resource-history.$type.$resource"
import * as route100 from "@/routes/company.responsibility-resource-adoptions"
import * as route102 from "@/routes/company.workforce-connection-completions"
import * as route105 from "@/routes/knowledge.announcements"
import * as route103 from "@/routes/knowledge.announcements.$announcement.acknowledgments"
import * as route104 from "@/routes/knowledge.announcements.$announcement.reminders"
import * as route106 from "@/routes/knowledge.documents"
import * as route107 from "@/routes/party.contacts"
import * as route108 from "@/routes/party.counterparties"
import * as route116 from "@/routes/system.accounts"
import * as route115 from "@/routes/system.accounts.$accountId"
import * as route110 from "@/routes/system.accounts.$accountId.identities"
import * as route109 from "@/routes/system.accounts.$accountId.identities.$identityId"
import * as route111 from "@/routes/system.accounts.$accountId.passkey-enrollments"
import * as route112 from "@/routes/system.accounts.$accountId.password-credentials"
import * as route114 from "@/routes/system.accounts.$accountId.role-bindings"
import * as route113 from "@/routes/system.accounts.$accountId.role-bindings.$bindingId"
import * as route121 from "@/routes/system.attachments"
import * as route119 from "@/routes/system.attachments.$attachmentId"
import * as route118 from "@/routes/system.attachments.$attachmentId.preservations"
import * as route117 from "@/routes/system.attachments.$attachmentId.preservations.$preservationId.release"
import * as route120 from "@/routes/system.attachments.purge-unlinked"
import * as route122 from "@/routes/system.audit-disclosure-policies"
import * as route124 from "@/routes/system.audit-events"
import * as route123 from "@/routes/system.audit-events.$eventId"
import * as route125 from "@/routes/system.auth.password.reset"
import * as route126 from "@/routes/system.batch-jobs"
import * as route127 from "@/routes/system.bootstrap"
import * as route134 from "@/routes/system.connectors"
import * as route133 from "@/routes/system.connectors.$connectorId"
import * as route136 from "@/routes/system.dead-letters"
import * as route135 from "@/routes/system.dead-letters.$deadLetterId.requeue"
import * as route138 from "@/routes/system.deliveries"
import * as route137 from "@/routes/system.deliveries.$deliveryId"
import * as route139 from "@/routes/system.health"
import * as route141 from "@/routes/system.inbox-messages.$messageId"
import * as route144 from "@/routes/system.integration-exchanges"
import * as route143 from "@/routes/system.integration-exchanges.$exchangeId"
import * as route142 from "@/routes/system.integration-exchanges.$exchangeId.reconciliations"
import * as route145 from "@/routes/system.machine-sessions"
import * as route147 from "@/routes/system.notifications"
import * as route146 from "@/routes/system.notifications.$notification"
import * as route148 from "@/routes/system.notifications.unread-count"
import * as route150 from "@/routes/system.passkey-recoveries"
import * as route151 from "@/routes/system.permission-definitions"
import * as route154 from "@/routes/system.preserved-records"
import * as route152 from "@/routes/system.preserved-records.$recordId.content"
import * as route153 from "@/routes/system.preserved-records.$recordId.dossier"
import * as route158 from "@/routes/system.principals"
import * as route157 from "@/routes/system.principals.$principalId"
import * as route156 from "@/routes/system.principals.$principalId.machine-credentials"
import * as route155 from "@/routes/system.principals.$principalId.machine-credentials.$credentialId"
import * as route159 from "@/routes/system.proposals.$number.versions.$version"
import * as route161 from "@/routes/system.roles"
import * as route160 from "@/routes/system.roles.$roleId"
import * as route163 from "@/routes/system.step-up-grants"
import * as route165 from "@/routes/talent.development"
import * as route166 from "@/routes/talent.meetings"
import * as route167 from "@/routes/talent.recognition"
import * as route168 from "@/routes/talent.recruitments.applications"
import * as route169 from "@/routes/talent.recruitments.erasures"
import * as route170 from "@/routes/talent.recruitments.postings"
import * as route171 from "@/routes/talent.responses"
import * as route173 from "@/routes/talent.reviews.cycles"
import * as route172 from "@/routes/talent.reviews.cycles.$cycle"
import * as route177 from "@/routes/talent.reviews.sheets"
import * as route176 from "@/routes/talent.reviews.sheets.$sheet"
import * as route174 from "@/routes/talent.reviews.sheets.$sheet.commands"
import * as route175 from "@/routes/talent.reviews.sheets.$sheet.history"
import * as route178 from "@/routes/talent.surveys"
import * as route179 from "@/routes/work.projects"
import * as route181 from "@/routes/work.routines.definitions"
import * as route180 from "@/routes/work.routines.definitions.$slug"
import * as route182 from "@/routes/work.routines.runs"
import * as route194 from "@/routes/work.tasks"
import * as route193 from "@/routes/work.tasks.$task"
import * as route183 from "@/routes/work.tasks.$task.accept"
import * as route184 from "@/routes/work.tasks.$task.approve"
import * as route185 from "@/routes/work.tasks.$task.cancel"
import * as route186 from "@/routes/work.tasks.$task.evidence.$attachmentId"
import * as route189 from "@/routes/work.tasks.$task.handovers"
import * as route187 from "@/routes/work.tasks.$task.handovers.accept"
import * as route188 from "@/routes/work.tasks.$task.handovers.decline"
import * as route190 from "@/routes/work.tasks.$task.history"
import * as route191 from "@/routes/work.tasks.$task.results"
import * as route192 from "@/routes/work.tasks.$task.return"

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
  .get("/attendance/leave", ...route20.GET)
  .post("/attendance/leave", ...route20.POST)
  .get("/attendance/schedules", ...route21.GET)
  .post("/attendance/schedules", ...route21.POST)
  .get("/attendance/shifts", ...route22.GET)
  .post("/attendance/shifts", ...route22.POST)
  .get("/catalog/offerings", ...route23.GET)
  .post("/catalog/offerings", ...route23.POST)
  .get("/commerce/activities", ...route24.GET)
  .post("/commerce/activities", ...route24.POST)
  .get("/commerce/contracts", ...route25.GET)
  .post("/commerce/contracts", ...route25.POST)
  .get("/commerce/opportunities", ...route26.GET)
  .post("/commerce/opportunities", ...route26.POST)
  .get("/commerce/orders", ...route27.GET)
  .post("/commerce/orders", ...route27.POST)
  .get("/commerce/purchases", ...route28.GET)
  .post("/commerce/purchases", ...route28.POST)
  .get("/commerce/quotations", ...route29.GET)

const routePart1 = createRouteApp()
  .post("/commerce/quotations", ...route29.POST)
  .get("/company/account-directory", ...route30.GET)
  .get("/company/account-employee-links", ...route31.GET)
  .post("/company/account-employee-links", ...route31.POST)

const routePart2 = createRouteApp().get("/company/application-requests", ...route40.GET)

const routePart3 = createRouteApp().post("/company/application-requests", ...route40.POST)

const routePart4 = createRouteApp().get("/company/application-requests/admin", ...route37.GET)

const routePart5 = createRouteApp().get("/company/application-requests/inbox", ...route38.GET)

const routePart6 = createRouteApp().get("/company/application-requests/me", ...route39.GET)

const routePart7 = createRouteApp().get(
  "/company/application-requests/workflow-repairs",
  ...route41.GET,
)

const routePart8 = createRouteApp().get(
  "/company/application-requests/:applicationRequest",
  ...route36.GET,
)

const routePart9 = createRouteApp().put(
  "/company/application-requests/:applicationRequest",
  ...route36.PUT,
)

const routePart10 = createRouteApp().delete(
  "/company/application-requests/:applicationRequest",
  ...route36.DELETE,
)

const routePart11 = createRouteApp().post(
  "/company/application-requests/:applicationRequest/approve",
  ...route32.POST,
)

const routePart12 = createRouteApp().post(
  "/company/application-requests/:applicationRequest/reassign-workflow-step",
  ...route33.POST,
)

const routePart13 = createRouteApp().post(
  "/company/application-requests/:applicationRequest/reject",
  ...route34.POST,
)

const routePart14 = createRouteApp().post(
  "/company/application-requests/:applicationRequest/resubmit",
  ...route35.POST,
)

const routePart15 = createRouteApp().get("/company/application-templates", ...route44.GET)

const routePart16 = createRouteApp().post("/company/application-templates", ...route44.POST)

const routePart17 = createRouteApp().get("/company/application-templates/:code", ...route42.GET)

const routePart18 = createRouteApp().put("/company/application-templates/:code", ...route42.PUT)

const routePart19 = createRouteApp().delete(
  "/company/application-templates/:code",
  ...route42.DELETE,
)

const routePart20 = createRouteApp().get(
  "/company/application-templates/:code/workflow",
  ...route43.GET,
)

const routePart21 = createRouteApp().put(
  "/company/application-templates/:code/workflow",
  ...route43.PUT,
)

const routePart22 = createRouteApp().get("/company/approval-delegations", ...route46.GET)

const routePart23 = createRouteApp().post("/company/approval-delegations", ...route46.POST)

const routePart24 = createRouteApp().delete(
  "/company/approval-delegations/:approvalDelegation",
  ...route45.DELETE,
)

const routePart25 = createRouteApp()
  .get("/company/assignment-resource-adoptions", ...route47.GET)
  .post("/company/assignment-resource-adoptions", ...route47.POST)
  .post("/company/audit-event-exports", ...route48.POST)
  .get("/company/audit-events", ...route50.GET)
  .get("/company/audit-events/:eventId", ...route49.GET)
  .post("/company/authority-resolutions", ...route51.POST)
  .post("/company/bootstrap", ...route52.POST)
  .get("/company/capabilities", ...route53.GET)
  .get("/company/changes", ...route54.GET)
  .get("/company/current-profile", ...route55.GET)
  .get("/company/dashboard", ...route57.GET)
  .get("/company/dashboard/management", ...route56.GET)
  .get("/company/definition-resource-adoptions/:commandId", ...route58.GET)
  .get("/company/definitions", ...route59.GET)
  .post("/company/definitions", ...route59.POST)
  .get("/company/employee-directory", ...route61.GET)
  .get("/company/employee-directory/:code", ...route60.GET)
  .put("/company/employee-directory/:code", ...route60.PUT)
  .get("/company/employee-lifecycle/:code/events", ...route62.GET)
  .get("/company/employee-lifecycle/:code/state", ...route63.GET)
  .post("/company/employee-registrations", ...route64.POST)
  .post("/company/employee-resource-adoption-batches", ...route65.POST)
  .get("/company/employee-resource-adoptions", ...route66.GET)
  .post("/company/employee-resource-adoptions", ...route66.POST)
  .get("/company/employees", ...route67.GET)
  .post("/company/employees", ...route67.POST)
  .get("/company/employment-start-corrections", ...route68.GET)
  .post("/company/employment-start-corrections", ...route68.POST)
  .get("/company/employments", ...route69.GET)
  .post("/company/employments", ...route69.POST)
  .post("/company/external-identity-imports", ...route70.POST)
  .get("/company/features", ...route71.GET)
  .get("/company/grade-assignment-history", ...route72.GET)
  .get("/company/grade-award-archives/by-employee/:employeeId", ...route74.GET)
  .get("/company/grade-award-archives/:commandId", ...route73.GET)
  .get("/company/inbox/counts", ...route75.GET)
  .get("/company/legacy-personnel-action-records", ...route76.GET)
  .get("/company/my-direct-reports", ...route77.GET)
  .get("/company/my-organization-units", ...route78.GET)
  .get("/company/my-profile", ...route79.GET)
  .put("/company/my-profile", ...route79.PUT)
  .post("/company/notifications", ...route80.POST)
  .post("/company/organization-changes", ...route81.POST)
  .get("/company/organization-profile", ...route82.GET)
  .put("/company/organization-profile", ...route82.PUT)
  .get("/company/organization-resource-adoptions", ...route83.GET)
  .post("/company/organization-resource-adoptions", ...route83.POST)
  .get("/company/organization-snapshots", ...route84.GET)

const routePart26 = createRouteApp()
  .get("/company/organization-tree", ...route85.GET)
  .get("/company/organization-units", ...route88.GET)
  .post("/company/organization-units", ...route88.POST)
  .get("/company/organization-units/:code", ...route87.GET)
  .put("/company/organization-units/:code", ...route87.PUT)
  .delete("/company/organization-units/:code", ...route87.DELETE)
  .get("/company/organization-units/:code/members", ...route86.GET)
  .get("/company/people", ...route89.GET)
  .post("/company/people", ...route89.POST)
  .post("/company/personal-data-erasure-requests", ...route91.POST)
  .post(
    "/company/personal-data-erasure-requests/:personalDataErasureRequest/execute",
    ...route90.POST,
  )
  .get("/company/personnel-action-events", ...route92.GET)
  .post("/company/personnel-action-executions", ...route93.POST)

const routePart27 = createRouteApp().get("/company/personnel-action-requests", ...route94.GET)

const routePart28 = createRouteApp().post("/company/personnel-action-requests", ...route94.POST)

const routePart29 = createRouteApp()
  .get("/company/personnel-actions", ...route95.GET)
  .get("/company/personnel-annotations", ...route96.GET)
  .get("/company/profile", ...route97.GET)
  .post("/company/profile", ...route97.POST)
  .get("/company/reporting-lines/:employeeCode", ...route98.GET)
  .get("/company/resource-history/:type/:resource", ...route99.GET)
  .get("/company/responsibility-resource-adoptions", ...route100.GET)
  .post("/company/responsibility-resource-adoptions", ...route100.POST)
  .get("/company/workforce-connection-completions", ...route102.GET)
  .post("/company/workforce-connection-completions", ...route102.POST)
  .get("/knowledge/announcements", ...route105.GET)
  .post("/knowledge/announcements", ...route105.POST)
  .get("/knowledge/announcements/:announcement/acknowledgments", ...route103.GET)
  .post("/knowledge/announcements/:announcement/acknowledgments", ...route103.POST)
  .post("/knowledge/announcements/:announcement/reminders", ...route104.POST)
  .get("/knowledge/documents", ...route106.GET)
  .post("/knowledge/documents", ...route106.POST)
  .get("/party/contacts", ...route107.GET)
  .post("/party/contacts", ...route107.POST)
  .get("/party/counterparties", ...route108.GET)
  .post("/party/counterparties", ...route108.POST)
  .get("/system/accounts", ...route116.GET)
  .post("/system/accounts", ...route116.POST)
  .get("/system/accounts/:accountId", ...route115.GET)
  .patch("/system/accounts/:accountId", ...route115.PATCH)
  .get("/system/accounts/:accountId/identities", ...route110.GET)
  .post("/system/accounts/:accountId/identities", ...route110.POST)
  .get("/system/accounts/:accountId/identities/:identityId", ...route109.GET)
  .delete("/system/accounts/:accountId/identities/:identityId", ...route109.DELETE)
  .post("/system/accounts/:accountId/passkey-enrollments", ...route111.POST)
  .patch("/system/accounts/:accountId/password-credentials", ...route112.PATCH)
  .get("/system/accounts/:accountId/role-bindings", ...route114.GET)
  .post("/system/accounts/:accountId/role-bindings", ...route114.POST)
  .delete("/system/accounts/:accountId/role-bindings/:bindingId", ...route113.DELETE)
  .post("/system/attachments", ...route121.POST)
  .post("/system/attachments/purge-unlinked", ...route120.POST)
  .get("/system/attachments/:attachmentId", ...route119.GET)
  .get("/system/attachments/:attachmentId/preservations", ...route118.GET)
  .post("/system/attachments/:attachmentId/preservations", ...route118.POST)
  .post("/system/attachments/:attachmentId/preservations/:preservationId/release", ...route117.POST)
  .get("/system/audit-disclosure-policies", ...route122.GET)
  .post("/system/audit-disclosure-policies", ...route122.POST)
  .get("/system/audit-events", ...route124.GET)
  .get("/system/audit-events/:eventId", ...route123.GET)
  .post("/system/auth/password/reset", ...route125.POST)
  .patch("/system/auth/password/reset", ...route125.PATCH)
  .get("/system/batch-jobs", ...route126.GET)
  .post("/system/bootstrap", ...route127.POST)

const routePart30 = createRouteApp()
  .get("/system/connectors", ...route134.GET)
  .post("/system/connectors", ...route134.POST)
  .patch("/system/connectors/:connectorId", ...route133.PATCH)
  .get("/system/dead-letters", ...route136.GET)
  .post("/system/dead-letters/:deadLetterId/requeue", ...route135.POST)
  .get("/system/deliveries", ...route138.GET)
  .post("/system/deliveries", ...route138.POST)
  .patch("/system/deliveries/:deliveryId", ...route137.PATCH)
  .get("/system/health", ...route139.GET)
  .patch("/system/inbox-messages/:messageId", ...route141.PATCH)
  .get("/system/integration-exchanges", ...route144.GET)
  .post("/system/integration-exchanges", ...route144.POST)
  .get("/system/integration-exchanges/:exchangeId", ...route143.GET)
  .patch("/system/integration-exchanges/:exchangeId", ...route143.PATCH)
  .get("/system/integration-exchanges/:exchangeId/reconciliations", ...route142.GET)
  .post("/system/integration-exchanges/:exchangeId/reconciliations", ...route142.POST)
  .post("/system/machine-sessions", ...route145.POST)
  .get("/system/notifications", ...route147.GET)
  .post("/system/notifications", ...route147.POST)
  .patch("/system/notifications", ...route147.PATCH)
  .get("/system/notifications/unread-count", ...route148.GET)
  .get("/system/notifications/:notification", ...route146.GET)
  .patch("/system/notifications/:notification", ...route146.PATCH)
  .delete("/system/notifications/:notification", ...route146.DELETE)
  .post("/system/passkey-recoveries", ...route150.POST)
  .get("/system/permission-definitions", ...route151.GET)
  .get("/system/preserved-records", ...route154.GET)
  .get("/system/preserved-records/:recordId/content", ...route152.GET)
  .get("/system/preserved-records/:recordId/dossier", ...route153.GET)
  .get("/system/principals", ...route158.GET)
  .post("/system/principals", ...route158.POST)
  .get("/system/principals/:principalId", ...route157.GET)
  .patch("/system/principals/:principalId", ...route157.PATCH)
  .get("/system/principals/:principalId/machine-credentials", ...route156.GET)
  .post("/system/principals/:principalId/machine-credentials", ...route156.POST)
  .delete("/system/principals/:principalId/machine-credentials/:credentialId", ...route155.DELETE)
  .get("/system/proposals/:number/versions/:version", ...route159.GET)
  .get("/system/roles", ...route161.GET)
  .post("/system/roles", ...route161.POST)
  .get("/system/roles/:roleId", ...route160.GET)
  .patch("/system/roles/:roleId", ...route160.PATCH)
  .delete("/system/roles/:roleId", ...route160.DELETE)
  .post("/system/step-up-grants", ...route163.POST)
  .get("/talent/development", ...route165.GET)
  .post("/talent/development", ...route165.POST)
  .get("/talent/meetings", ...route166.GET)
  .post("/talent/meetings", ...route166.POST)
  .get("/talent/recognition", ...route167.GET)

const routePart31 = createRouteApp()
  .post("/talent/recognition", ...route167.POST)
  .get("/talent/recruitments/applications", ...route168.GET)
  .post("/talent/recruitments/applications", ...route168.POST)
  .get("/talent/recruitments/erasures", ...route169.GET)
  .post("/talent/recruitments/erasures", ...route169.POST)
  .get("/talent/recruitments/postings", ...route170.GET)
  .post("/talent/recruitments/postings", ...route170.POST)
  .get("/talent/responses", ...route171.GET)
  .post("/talent/responses", ...route171.POST)
  .get("/talent/reviews/cycles", ...route173.GET)
  .post("/talent/reviews/cycles", ...route173.POST)
  .get("/talent/reviews/cycles/:cycle", ...route172.GET)
  .get("/talent/reviews/sheets", ...route177.GET)
  .post("/talent/reviews/sheets", ...route177.POST)
  .get("/talent/reviews/sheets/:sheet", ...route176.GET)
  .post("/talent/reviews/sheets/:sheet/commands", ...route174.POST)
  .get("/talent/reviews/sheets/:sheet/history", ...route175.GET)
  .get("/talent/surveys", ...route178.GET)
  .post("/talent/surveys", ...route178.POST)
  .get("/work/projects", ...route179.GET)
  .post("/work/projects", ...route179.POST)
  .get("/work/routines/definitions", ...route181.GET)
  .post("/work/routines/definitions", ...route181.POST)
  .delete("/work/routines/definitions/:slug", ...route180.DELETE)
  .get("/work/routines/runs", ...route182.GET)
  .post("/work/routines/runs", ...route182.POST)
  .get("/work/tasks", ...route194.GET)
  .post("/work/tasks", ...route194.POST)
  .get("/work/tasks/:task", ...route193.GET)
  .post("/work/tasks/:task/accept", ...route183.POST)
  .post("/work/tasks/:task/approve", ...route184.POST)
  .post("/work/tasks/:task/cancel", ...route185.POST)
  .get("/work/tasks/:task/evidence/:attachmentId", ...route186.GET)
  .post("/work/tasks/:task/handovers", ...route189.POST)
  .post("/work/tasks/:task/handovers/accept", ...route187.POST)
  .post("/work/tasks/:task/handovers/decline", ...route188.POST)
  .get("/work/tasks/:task/history", ...route190.GET)
  .post("/work/tasks/:task/results", ...route191.POST)
  .post("/work/tasks/:task/return", ...route192.POST)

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
  ApiClientPart31
