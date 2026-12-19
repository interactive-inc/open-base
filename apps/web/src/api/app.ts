// このファイルは `pnpm run gen:app` が生成する。手で編集しない。
// ルートを足すときはsrc/routesへ置き、生成器を再実行する。
// middleware・エラーハンドラは手書きの api/app-base.ts が持つ。

import { hc } from "hono/client"
import { createAppBase, createRouteApp } from "@/api/app-base"
import * as route0 from "@/routes/accounting.taxes.calculations"
import * as route1 from "@/routes/accounting.taxes.deductions"
import * as route2 from "@/routes/accounting.taxes.profiles"
import * as route3 from "@/routes/accounting.taxes.rules"
import * as route8 from "@/routes/app.collections"
import * as route4 from "@/routes/app.collections.exceptions"
import * as route5 from "@/routes/app.collections.grants"
import * as route6 from "@/routes/app.collections.inspect"
import * as route7 from "@/routes/app.collections.search"
import * as route9 from "@/routes/asset.bookings"
import * as route10 from "@/routes/asset.equipment"
import * as route11 from "@/routes/attendance.leave"
import * as route12 from "@/routes/attendance.schedules"
import * as route13 from "@/routes/attendance.shifts"
import * as route14 from "@/routes/catalog.offerings"
import * as route15 from "@/routes/commerce.activities"
import * as route16 from "@/routes/commerce.contracts"
import * as route17 from "@/routes/commerce.opportunities"
import * as route18 from "@/routes/commerce.orders"
import * as route19 from "@/routes/commerce.purchases"
import * as route20 from "@/routes/commerce.quotations"
import * as route21 from "@/routes/company.account-directory"
import * as route22 from "@/routes/company.account-employee-links"
import * as route31 from "@/routes/company.application-requests"
import * as route27 from "@/routes/company.application-requests.$applicationRequest"
import * as route23 from "@/routes/company.application-requests.$applicationRequest.approve"
import * as route24 from "@/routes/company.application-requests.$applicationRequest.reassign-workflow-step"
import * as route25 from "@/routes/company.application-requests.$applicationRequest.reject"
import * as route26 from "@/routes/company.application-requests.$applicationRequest.resubmit"
import * as route28 from "@/routes/company.application-requests.admin"
import * as route29 from "@/routes/company.application-requests.inbox"
import * as route30 from "@/routes/company.application-requests.me"
import * as route32 from "@/routes/company.application-requests.workflow-repairs"
import * as route35 from "@/routes/company.application-templates"
import * as route33 from "@/routes/company.application-templates.$code"
import * as route34 from "@/routes/company.application-templates.$code.workflow"
import * as route37 from "@/routes/company.approval-delegations"
import * as route36 from "@/routes/company.approval-delegations.$approvalDelegation"
import * as route38 from "@/routes/company.assignment-resource-adoptions"
import * as route39 from "@/routes/company.audit-event-exports"
import * as route41 from "@/routes/company.audit-events"
import * as route40 from "@/routes/company.audit-events.$eventId"
import * as route42 from "@/routes/company.authority-resolutions"
import * as route43 from "@/routes/company.bootstrap"
import * as route44 from "@/routes/company.capabilities"
import * as route45 from "@/routes/company.changes"
import * as route46 from "@/routes/company.current-profile"
import * as route48 from "@/routes/company.dashboard"
import * as route47 from "@/routes/company.dashboard.management"
import * as route49 from "@/routes/company.definition-resource-adoptions.$commandId"
import * as route50 from "@/routes/company.definitions"
import * as route52 from "@/routes/company.employee-directory"
import * as route51 from "@/routes/company.employee-directory.$code"
import * as route53 from "@/routes/company.employee-lifecycle.$code.events"
import * as route54 from "@/routes/company.employee-lifecycle.$code.state"
import * as route55 from "@/routes/company.employee-registrations"
import * as route56 from "@/routes/company.employee-resource-adoption-batches"
import * as route57 from "@/routes/company.employee-resource-adoptions"
import * as route58 from "@/routes/company.employees"
import * as route59 from "@/routes/company.employment-start-corrections"
import * as route60 from "@/routes/company.employments"
import * as route61 from "@/routes/company.external-identity-imports"
import * as route62 from "@/routes/company.features"
import * as route63 from "@/routes/company.grade-assignment-history"
import * as route64 from "@/routes/company.grade-award-archives.$commandId"
import * as route65 from "@/routes/company.grade-award-archives.by-employee.$employeeId"
import * as route66 from "@/routes/company.inbox.counts"
import * as route67 from "@/routes/company.legacy-personnel-action-records"
import * as route68 from "@/routes/company.my-direct-reports"
import * as route69 from "@/routes/company.my-organization-units"
import * as route70 from "@/routes/company.my-profile"
import * as route71 from "@/routes/company.notifications"
import * as route72 from "@/routes/company.organization-changes"
import * as route73 from "@/routes/company.organization-profile"
import * as route74 from "@/routes/company.organization-resource-adoptions"
import * as route75 from "@/routes/company.organization-snapshots"
import * as route76 from "@/routes/company.organization-tree"
import * as route79 from "@/routes/company.organization-units"
import * as route78 from "@/routes/company.organization-units.$code"
import * as route77 from "@/routes/company.organization-units.$code.members"
import * as route80 from "@/routes/company.people"
import * as route82 from "@/routes/company.personal-data-erasure-requests"
import * as route81 from "@/routes/company.personal-data-erasure-requests.$personalDataErasureRequest.execute"
import * as route83 from "@/routes/company.personnel-action-events"
import * as route84 from "@/routes/company.personnel-action-executions"
import * as route85 from "@/routes/company.personnel-action-requests"
import * as route86 from "@/routes/company.personnel-actions"
import * as route87 from "@/routes/company.personnel-annotations"
import * as route88 from "@/routes/company.profile"
import * as route89 from "@/routes/company.reporting-lines.$employeeCode"
import * as route90 from "@/routes/company.resource-history.$type.$resource"
import * as route91 from "@/routes/company.responsibility-resource-adoptions"
import * as route93 from "@/routes/company.workforce-connection-completions"
import * as route94 from "@/routes/knowledge.documents"
import * as route95 from "@/routes/party.contacts"
import * as route96 from "@/routes/party.counterparties"
import * as route104 from "@/routes/system.accounts"
import * as route103 from "@/routes/system.accounts.$accountId"
import * as route98 from "@/routes/system.accounts.$accountId.identities"
import * as route97 from "@/routes/system.accounts.$accountId.identities.$identityId"
import * as route99 from "@/routes/system.accounts.$accountId.passkey-enrollments"
import * as route100 from "@/routes/system.accounts.$accountId.password-credentials"
import * as route102 from "@/routes/system.accounts.$accountId.role-bindings"
import * as route101 from "@/routes/system.accounts.$accountId.role-bindings.$bindingId"
import * as route109 from "@/routes/system.attachments"
import * as route107 from "@/routes/system.attachments.$attachmentId"
import * as route106 from "@/routes/system.attachments.$attachmentId.preservations"
import * as route105 from "@/routes/system.attachments.$attachmentId.preservations.$preservationId.release"
import * as route108 from "@/routes/system.attachments.purge-unlinked"
import * as route110 from "@/routes/system.audit-disclosure-policies"
import * as route112 from "@/routes/system.audit-events"
import * as route111 from "@/routes/system.audit-events.$eventId"
import * as route113 from "@/routes/system.auth.password.reset"
import * as route114 from "@/routes/system.batch-jobs"
import * as route115 from "@/routes/system.bootstrap"
import * as route122 from "@/routes/system.connectors"
import * as route121 from "@/routes/system.connectors.$connectorId"
import * as route124 from "@/routes/system.dead-letters"
import * as route123 from "@/routes/system.dead-letters.$deadLetterId.requeue"
import * as route126 from "@/routes/system.deliveries"
import * as route125 from "@/routes/system.deliveries.$deliveryId"
import * as route127 from "@/routes/system.health"
import * as route129 from "@/routes/system.inbox-messages.$messageId"
import * as route132 from "@/routes/system.integration-exchanges"
import * as route131 from "@/routes/system.integration-exchanges.$exchangeId"
import * as route130 from "@/routes/system.integration-exchanges.$exchangeId.reconciliations"
import * as route133 from "@/routes/system.machine-sessions"
import * as route135 from "@/routes/system.notifications"
import * as route134 from "@/routes/system.notifications.$notification"
import * as route136 from "@/routes/system.notifications.unread-count"
import * as route138 from "@/routes/system.passkey-recoveries"
import * as route139 from "@/routes/system.permission-definitions"
import * as route142 from "@/routes/system.preserved-records"
import * as route140 from "@/routes/system.preserved-records.$recordId.content"
import * as route141 from "@/routes/system.preserved-records.$recordId.dossier"
import * as route146 from "@/routes/system.principals"
import * as route145 from "@/routes/system.principals.$principalId"
import * as route144 from "@/routes/system.principals.$principalId.machine-credentials"
import * as route143 from "@/routes/system.principals.$principalId.machine-credentials.$credentialId"
import * as route147 from "@/routes/system.proposals.$number.versions.$version"
import * as route149 from "@/routes/system.roles"
import * as route148 from "@/routes/system.roles.$roleId"
import * as route151 from "@/routes/system.step-up-grants"
import * as route153 from "@/routes/talent.development"
import * as route154 from "@/routes/talent.meetings"
import * as route155 from "@/routes/talent.recognition"
import * as route156 from "@/routes/talent.recruitments.applications"
import * as route157 from "@/routes/talent.recruitments.erasures"
import * as route158 from "@/routes/talent.recruitments.postings"
import * as route159 from "@/routes/talent.responses"
import * as route161 from "@/routes/talent.reviews.cycles"
import * as route160 from "@/routes/talent.reviews.cycles.$cycle"
import * as route165 from "@/routes/talent.reviews.sheets"
import * as route164 from "@/routes/talent.reviews.sheets.$sheet"
import * as route162 from "@/routes/talent.reviews.sheets.$sheet.commands"
import * as route163 from "@/routes/talent.reviews.sheets.$sheet.history"
import * as route166 from "@/routes/talent.surveys"
import * as route167 from "@/routes/work.projects"
import * as route169 from "@/routes/work.routines.definitions"
import * as route168 from "@/routes/work.routines.definitions.$slug"
import * as route170 from "@/routes/work.routines.runs"
import * as route182 from "@/routes/work.tasks"
import * as route181 from "@/routes/work.tasks.$task"
import * as route171 from "@/routes/work.tasks.$task.accept"
import * as route172 from "@/routes/work.tasks.$task.approve"
import * as route173 from "@/routes/work.tasks.$task.cancel"
import * as route174 from "@/routes/work.tasks.$task.evidence.$attachmentId"
import * as route177 from "@/routes/work.tasks.$task.handovers"
import * as route175 from "@/routes/work.tasks.$task.handovers.accept"
import * as route176 from "@/routes/work.tasks.$task.handovers.decline"
import * as route178 from "@/routes/work.tasks.$task.history"
import * as route179 from "@/routes/work.tasks.$task.results"
import * as route180 from "@/routes/work.tasks.$task.return"

const routePart0 = createRouteApp()
  .post("/accounting/taxes/calculations", ...route0.POST)
  .post("/accounting/taxes/deductions", ...route1.POST)
  .get("/accounting/taxes/profiles", ...route2.GET)
  .post("/accounting/taxes/profiles", ...route2.POST)
  .get("/accounting/taxes/rules", ...route3.GET)
  .post("/app/collections", ...route8.POST)
  .post("/app/collections/exceptions", ...route4.POST)
  .post("/app/collections/grants", ...route5.POST)
  .post("/app/collections/inspect", ...route6.POST)
  .post("/app/collections/search", ...route7.POST)
  .get("/asset/bookings", ...route9.GET)
  .post("/asset/bookings", ...route9.POST)
  .get("/asset/equipment", ...route10.GET)
  .post("/asset/equipment", ...route10.POST)
  .get("/attendance/leave", ...route11.GET)
  .post("/attendance/leave", ...route11.POST)
  .get("/attendance/schedules", ...route12.GET)
  .post("/attendance/schedules", ...route12.POST)
  .get("/attendance/shifts", ...route13.GET)
  .post("/attendance/shifts", ...route13.POST)
  .get("/catalog/offerings", ...route14.GET)
  .post("/catalog/offerings", ...route14.POST)
  .get("/commerce/activities", ...route15.GET)
  .post("/commerce/activities", ...route15.POST)
  .get("/commerce/contracts", ...route16.GET)
  .post("/commerce/contracts", ...route16.POST)
  .get("/commerce/opportunities", ...route17.GET)
  .post("/commerce/opportunities", ...route17.POST)
  .get("/commerce/orders", ...route18.GET)
  .post("/commerce/orders", ...route18.POST)
  .get("/commerce/purchases", ...route19.GET)
  .post("/commerce/purchases", ...route19.POST)
  .get("/commerce/quotations", ...route20.GET)
  .post("/commerce/quotations", ...route20.POST)
  .get("/company/account-directory", ...route21.GET)
  .get("/company/account-employee-links", ...route22.GET)
  .post("/company/account-employee-links", ...route22.POST)

const routePart1 = createRouteApp().get("/company/application-requests", ...route31.GET)

const routePart2 = createRouteApp().post("/company/application-requests", ...route31.POST)

const routePart3 = createRouteApp().get("/company/application-requests/admin", ...route28.GET)

const routePart4 = createRouteApp().get("/company/application-requests/inbox", ...route29.GET)

const routePart5 = createRouteApp().get("/company/application-requests/me", ...route30.GET)

const routePart6 = createRouteApp().get(
  "/company/application-requests/workflow-repairs",
  ...route32.GET,
)

const routePart7 = createRouteApp().get(
  "/company/application-requests/:applicationRequest",
  ...route27.GET,
)

const routePart8 = createRouteApp().put(
  "/company/application-requests/:applicationRequest",
  ...route27.PUT,
)

const routePart9 = createRouteApp().delete(
  "/company/application-requests/:applicationRequest",
  ...route27.DELETE,
)

const routePart10 = createRouteApp().post(
  "/company/application-requests/:applicationRequest/approve",
  ...route23.POST,
)

const routePart11 = createRouteApp().post(
  "/company/application-requests/:applicationRequest/reassign-workflow-step",
  ...route24.POST,
)

const routePart12 = createRouteApp().post(
  "/company/application-requests/:applicationRequest/reject",
  ...route25.POST,
)

const routePart13 = createRouteApp().post(
  "/company/application-requests/:applicationRequest/resubmit",
  ...route26.POST,
)

const routePart14 = createRouteApp().get("/company/application-templates", ...route35.GET)

const routePart15 = createRouteApp().post("/company/application-templates", ...route35.POST)

const routePart16 = createRouteApp().get("/company/application-templates/:code", ...route33.GET)

const routePart17 = createRouteApp().put("/company/application-templates/:code", ...route33.PUT)

const routePart18 = createRouteApp().delete(
  "/company/application-templates/:code",
  ...route33.DELETE,
)

const routePart19 = createRouteApp().get(
  "/company/application-templates/:code/workflow",
  ...route34.GET,
)

const routePart20 = createRouteApp().put(
  "/company/application-templates/:code/workflow",
  ...route34.PUT,
)

const routePart21 = createRouteApp().get("/company/approval-delegations", ...route37.GET)

const routePart22 = createRouteApp().post("/company/approval-delegations", ...route37.POST)

const routePart23 = createRouteApp().delete(
  "/company/approval-delegations/:approvalDelegation",
  ...route36.DELETE,
)

const routePart24 = createRouteApp()
  .get("/company/assignment-resource-adoptions", ...route38.GET)
  .post("/company/assignment-resource-adoptions", ...route38.POST)
  .post("/company/audit-event-exports", ...route39.POST)
  .get("/company/audit-events", ...route41.GET)
  .get("/company/audit-events/:eventId", ...route40.GET)
  .post("/company/authority-resolutions", ...route42.POST)
  .post("/company/bootstrap", ...route43.POST)
  .get("/company/capabilities", ...route44.GET)
  .get("/company/changes", ...route45.GET)
  .get("/company/current-profile", ...route46.GET)
  .get("/company/dashboard", ...route48.GET)
  .get("/company/dashboard/management", ...route47.GET)
  .get("/company/definition-resource-adoptions/:commandId", ...route49.GET)
  .get("/company/definitions", ...route50.GET)
  .post("/company/definitions", ...route50.POST)
  .get("/company/employee-directory", ...route52.GET)
  .get("/company/employee-directory/:code", ...route51.GET)
  .put("/company/employee-directory/:code", ...route51.PUT)
  .get("/company/employee-lifecycle/:code/events", ...route53.GET)
  .get("/company/employee-lifecycle/:code/state", ...route54.GET)
  .post("/company/employee-registrations", ...route55.POST)
  .post("/company/employee-resource-adoption-batches", ...route56.POST)
  .get("/company/employee-resource-adoptions", ...route57.GET)
  .post("/company/employee-resource-adoptions", ...route57.POST)
  .get("/company/employees", ...route58.GET)
  .post("/company/employees", ...route58.POST)
  .get("/company/employment-start-corrections", ...route59.GET)
  .post("/company/employment-start-corrections", ...route59.POST)
  .get("/company/employments", ...route60.GET)
  .post("/company/employments", ...route60.POST)
  .post("/company/external-identity-imports", ...route61.POST)
  .get("/company/features", ...route62.GET)
  .get("/company/grade-assignment-history", ...route63.GET)
  .get("/company/grade-award-archives/by-employee/:employeeId", ...route65.GET)
  .get("/company/grade-award-archives/:commandId", ...route64.GET)
  .get("/company/inbox/counts", ...route66.GET)
  .get("/company/legacy-personnel-action-records", ...route67.GET)
  .get("/company/my-direct-reports", ...route68.GET)
  .get("/company/my-organization-units", ...route69.GET)
  .get("/company/my-profile", ...route70.GET)
  .put("/company/my-profile", ...route70.PUT)
  .post("/company/notifications", ...route71.POST)
  .post("/company/organization-changes", ...route72.POST)
  .get("/company/organization-profile", ...route73.GET)
  .put("/company/organization-profile", ...route73.PUT)
  .get("/company/organization-resource-adoptions", ...route74.GET)
  .post("/company/organization-resource-adoptions", ...route74.POST)
  .get("/company/organization-snapshots", ...route75.GET)

const routePart25 = createRouteApp()
  .get("/company/organization-tree", ...route76.GET)
  .get("/company/organization-units", ...route79.GET)
  .post("/company/organization-units", ...route79.POST)
  .get("/company/organization-units/:code", ...route78.GET)
  .put("/company/organization-units/:code", ...route78.PUT)
  .delete("/company/organization-units/:code", ...route78.DELETE)
  .get("/company/organization-units/:code/members", ...route77.GET)
  .get("/company/people", ...route80.GET)
  .post("/company/people", ...route80.POST)
  .post("/company/personal-data-erasure-requests", ...route82.POST)
  .post(
    "/company/personal-data-erasure-requests/:personalDataErasureRequest/execute",
    ...route81.POST,
  )
  .get("/company/personnel-action-events", ...route83.GET)
  .post("/company/personnel-action-executions", ...route84.POST)

const routePart26 = createRouteApp().get("/company/personnel-action-requests", ...route85.GET)

const routePart27 = createRouteApp().post("/company/personnel-action-requests", ...route85.POST)

const routePart28 = createRouteApp()
  .get("/company/personnel-actions", ...route86.GET)
  .get("/company/personnel-annotations", ...route87.GET)
  .get("/company/profile", ...route88.GET)
  .post("/company/profile", ...route88.POST)
  .get("/company/reporting-lines/:employeeCode", ...route89.GET)
  .get("/company/resource-history/:type/:resource", ...route90.GET)
  .get("/company/responsibility-resource-adoptions", ...route91.GET)
  .post("/company/responsibility-resource-adoptions", ...route91.POST)
  .get("/company/workforce-connection-completions", ...route93.GET)
  .post("/company/workforce-connection-completions", ...route93.POST)
  .get("/knowledge/documents", ...route94.GET)
  .post("/knowledge/documents", ...route94.POST)
  .get("/party/contacts", ...route95.GET)
  .post("/party/contacts", ...route95.POST)
  .get("/party/counterparties", ...route96.GET)
  .post("/party/counterparties", ...route96.POST)
  .get("/system/accounts", ...route104.GET)
  .post("/system/accounts", ...route104.POST)
  .get("/system/accounts/:accountId", ...route103.GET)
  .patch("/system/accounts/:accountId", ...route103.PATCH)
  .get("/system/accounts/:accountId/identities", ...route98.GET)
  .post("/system/accounts/:accountId/identities", ...route98.POST)
  .get("/system/accounts/:accountId/identities/:identityId", ...route97.GET)
  .delete("/system/accounts/:accountId/identities/:identityId", ...route97.DELETE)
  .post("/system/accounts/:accountId/passkey-enrollments", ...route99.POST)
  .patch("/system/accounts/:accountId/password-credentials", ...route100.PATCH)
  .get("/system/accounts/:accountId/role-bindings", ...route102.GET)
  .post("/system/accounts/:accountId/role-bindings", ...route102.POST)
  .delete("/system/accounts/:accountId/role-bindings/:bindingId", ...route101.DELETE)
  .post("/system/attachments", ...route109.POST)
  .post("/system/attachments/purge-unlinked", ...route108.POST)
  .get("/system/attachments/:attachmentId", ...route107.GET)
  .get("/system/attachments/:attachmentId/preservations", ...route106.GET)
  .post("/system/attachments/:attachmentId/preservations", ...route106.POST)
  .post("/system/attachments/:attachmentId/preservations/:preservationId/release", ...route105.POST)
  .get("/system/audit-disclosure-policies", ...route110.GET)
  .post("/system/audit-disclosure-policies", ...route110.POST)
  .get("/system/audit-events", ...route112.GET)
  .get("/system/audit-events/:eventId", ...route111.GET)
  .post("/system/auth/password/reset", ...route113.POST)
  .patch("/system/auth/password/reset", ...route113.PATCH)
  .get("/system/batch-jobs", ...route114.GET)
  .post("/system/bootstrap", ...route115.POST)
  .get("/system/connectors", ...route122.GET)
  .post("/system/connectors", ...route122.POST)
  .patch("/system/connectors/:connectorId", ...route121.PATCH)
  .get("/system/dead-letters", ...route124.GET)
  .post("/system/dead-letters/:deadLetterId/requeue", ...route123.POST)

const routePart29 = createRouteApp()
  .get("/system/deliveries", ...route126.GET)
  .post("/system/deliveries", ...route126.POST)
  .patch("/system/deliveries/:deliveryId", ...route125.PATCH)
  .get("/system/health", ...route127.GET)
  .patch("/system/inbox-messages/:messageId", ...route129.PATCH)
  .get("/system/integration-exchanges", ...route132.GET)
  .post("/system/integration-exchanges", ...route132.POST)
  .get("/system/integration-exchanges/:exchangeId", ...route131.GET)
  .patch("/system/integration-exchanges/:exchangeId", ...route131.PATCH)
  .get("/system/integration-exchanges/:exchangeId/reconciliations", ...route130.GET)
  .post("/system/integration-exchanges/:exchangeId/reconciliations", ...route130.POST)
  .post("/system/machine-sessions", ...route133.POST)
  .get("/system/notifications", ...route135.GET)
  .post("/system/notifications", ...route135.POST)
  .patch("/system/notifications", ...route135.PATCH)
  .get("/system/notifications/unread-count", ...route136.GET)
  .get("/system/notifications/:notification", ...route134.GET)
  .patch("/system/notifications/:notification", ...route134.PATCH)
  .delete("/system/notifications/:notification", ...route134.DELETE)
  .post("/system/passkey-recoveries", ...route138.POST)
  .get("/system/permission-definitions", ...route139.GET)
  .get("/system/preserved-records", ...route142.GET)
  .get("/system/preserved-records/:recordId/content", ...route140.GET)
  .get("/system/preserved-records/:recordId/dossier", ...route141.GET)
  .get("/system/principals", ...route146.GET)
  .post("/system/principals", ...route146.POST)
  .get("/system/principals/:principalId", ...route145.GET)
  .patch("/system/principals/:principalId", ...route145.PATCH)
  .get("/system/principals/:principalId/machine-credentials", ...route144.GET)
  .post("/system/principals/:principalId/machine-credentials", ...route144.POST)
  .delete("/system/principals/:principalId/machine-credentials/:credentialId", ...route143.DELETE)
  .get("/system/proposals/:number/versions/:version", ...route147.GET)
  .get("/system/roles", ...route149.GET)
  .post("/system/roles", ...route149.POST)
  .get("/system/roles/:roleId", ...route148.GET)
  .patch("/system/roles/:roleId", ...route148.PATCH)
  .delete("/system/roles/:roleId", ...route148.DELETE)
  .post("/system/step-up-grants", ...route151.POST)
  .get("/talent/development", ...route153.GET)
  .post("/talent/development", ...route153.POST)
  .get("/talent/meetings", ...route154.GET)
  .post("/talent/meetings", ...route154.POST)
  .get("/talent/recognition", ...route155.GET)
  .post("/talent/recognition", ...route155.POST)
  .get("/talent/recruitments/applications", ...route156.GET)
  .post("/talent/recruitments/applications", ...route156.POST)
  .get("/talent/recruitments/erasures", ...route157.GET)
  .post("/talent/recruitments/erasures", ...route157.POST)

const routePart30 = createRouteApp()
  .get("/talent/recruitments/postings", ...route158.GET)
  .post("/talent/recruitments/postings", ...route158.POST)
  .get("/talent/responses", ...route159.GET)
  .post("/talent/responses", ...route159.POST)
  .get("/talent/reviews/cycles", ...route161.GET)
  .post("/talent/reviews/cycles", ...route161.POST)
  .get("/talent/reviews/cycles/:cycle", ...route160.GET)
  .get("/talent/reviews/sheets", ...route165.GET)
  .post("/talent/reviews/sheets", ...route165.POST)
  .get("/talent/reviews/sheets/:sheet", ...route164.GET)
  .post("/talent/reviews/sheets/:sheet/commands", ...route162.POST)
  .get("/talent/reviews/sheets/:sheet/history", ...route163.GET)
  .get("/talent/surveys", ...route166.GET)
  .post("/talent/surveys", ...route166.POST)
  .get("/work/projects", ...route167.GET)
  .post("/work/projects", ...route167.POST)
  .get("/work/routines/definitions", ...route169.GET)
  .post("/work/routines/definitions", ...route169.POST)
  .delete("/work/routines/definitions/:slug", ...route168.DELETE)
  .get("/work/routines/runs", ...route170.GET)
  .post("/work/routines/runs", ...route170.POST)
  .get("/work/tasks", ...route182.GET)
  .post("/work/tasks", ...route182.POST)
  .get("/work/tasks/:task", ...route181.GET)
  .post("/work/tasks/:task/accept", ...route171.POST)
  .post("/work/tasks/:task/approve", ...route172.POST)
  .post("/work/tasks/:task/cancel", ...route173.POST)
  .get("/work/tasks/:task/evidence/:attachmentId", ...route174.GET)
  .post("/work/tasks/:task/handovers", ...route177.POST)
  .post("/work/tasks/:task/handovers/accept", ...route175.POST)
  .post("/work/tasks/:task/handovers/decline", ...route176.POST)
  .get("/work/tasks/:task/history", ...route178.GET)
  .post("/work/tasks/:task/results", ...route179.POST)
  .post("/work/tasks/:task/return", ...route180.POST)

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
  ApiClientPart30
