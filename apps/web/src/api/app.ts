// このファイルは `pnpm run gen:app` が生成する。手で編集しない。
// ルートを足すときはsrc/routesへ置き、生成器を再実行する。
// middleware・エラーハンドラは手書きの api/app-base.ts が持つ。

import { hc } from "hono/client"
import { createAppBase, createRouteApp } from "@/api/app-base"
import * as route4 from "@/routes/app.collections"
import * as route0 from "@/routes/app.collections.exceptions"
import * as route1 from "@/routes/app.collections.grants"
import * as route2 from "@/routes/app.collections.inspect"
import * as route3 from "@/routes/app.collections.search"
import * as route5 from "@/routes/asset.bookings"
import * as route6 from "@/routes/asset.equipment"
import * as route7 from "@/routes/attendance.leave"
import * as route8 from "@/routes/attendance.schedules"
import * as route9 from "@/routes/attendance.shifts"
import * as route10 from "@/routes/catalog.offerings"
import * as route11 from "@/routes/commerce.activities"
import * as route12 from "@/routes/commerce.opportunities"
import * as route13 from "@/routes/commerce.orders"
import * as route14 from "@/routes/commerce.quotations"
import * as route15 from "@/routes/company.account-directory"
import * as route16 from "@/routes/company.account-employee-links"
import * as route25 from "@/routes/company.application-requests"
import * as route21 from "@/routes/company.application-requests.$applicationRequest"
import * as route17 from "@/routes/company.application-requests.$applicationRequest.approve"
import * as route18 from "@/routes/company.application-requests.$applicationRequest.reassign-workflow-step"
import * as route19 from "@/routes/company.application-requests.$applicationRequest.reject"
import * as route20 from "@/routes/company.application-requests.$applicationRequest.resubmit"
import * as route22 from "@/routes/company.application-requests.admin"
import * as route23 from "@/routes/company.application-requests.inbox"
import * as route24 from "@/routes/company.application-requests.me"
import * as route26 from "@/routes/company.application-requests.workflow-repairs"
import * as route29 from "@/routes/company.application-templates"
import * as route27 from "@/routes/company.application-templates.$code"
import * as route28 from "@/routes/company.application-templates.$code.workflow"
import * as route31 from "@/routes/company.approval-delegations"
import * as route30 from "@/routes/company.approval-delegations.$approvalDelegation"
import * as route32 from "@/routes/company.assignment-resource-adoptions"
import * as route33 from "@/routes/company.audit-event-exports"
import * as route35 from "@/routes/company.audit-events"
import * as route34 from "@/routes/company.audit-events.$eventId"
import * as route36 from "@/routes/company.authority-resolutions"
import * as route37 from "@/routes/company.bootstrap"
import * as route38 from "@/routes/company.capabilities"
import * as route39 from "@/routes/company.changes"
import * as route40 from "@/routes/company.current-profile"
import * as route42 from "@/routes/company.dashboard"
import * as route41 from "@/routes/company.dashboard.management"
import * as route43 from "@/routes/company.definition-resource-adoptions.$commandId"
import * as route44 from "@/routes/company.definitions"
import * as route46 from "@/routes/company.employee-directory"
import * as route45 from "@/routes/company.employee-directory.$code"
import * as route47 from "@/routes/company.employee-lifecycle.$code.events"
import * as route48 from "@/routes/company.employee-lifecycle.$code.state"
import * as route49 from "@/routes/company.employee-registrations"
import * as route50 from "@/routes/company.employee-resource-adoption-batches"
import * as route51 from "@/routes/company.employee-resource-adoptions"
import * as route52 from "@/routes/company.employees"
import * as route53 from "@/routes/company.employment-start-corrections"
import * as route54 from "@/routes/company.employments"
import * as route55 from "@/routes/company.external-identity-imports"
import * as route56 from "@/routes/company.features"
import * as route57 from "@/routes/company.grade-assignment-history"
import * as route58 from "@/routes/company.grade-award-archives.$commandId"
import * as route59 from "@/routes/company.grade-award-archives.by-employee.$employeeId"
import * as route60 from "@/routes/company.inbox.counts"
import * as route61 from "@/routes/company.legacy-personnel-action-records"
import * as route62 from "@/routes/company.my-direct-reports"
import * as route63 from "@/routes/company.my-organization-units"
import * as route64 from "@/routes/company.my-profile"
import * as route65 from "@/routes/company.notifications"
import * as route66 from "@/routes/company.organization-changes"
import * as route67 from "@/routes/company.organization-profile"
import * as route68 from "@/routes/company.organization-resource-adoptions"
import * as route69 from "@/routes/company.organization-snapshots"
import * as route70 from "@/routes/company.organization-tree"
import * as route73 from "@/routes/company.organization-units"
import * as route72 from "@/routes/company.organization-units.$code"
import * as route71 from "@/routes/company.organization-units.$code.members"
import * as route74 from "@/routes/company.people"
import * as route76 from "@/routes/company.personal-data-erasure-requests"
import * as route75 from "@/routes/company.personal-data-erasure-requests.$personalDataErasureRequest.execute"
import * as route77 from "@/routes/company.personnel-action-events"
import * as route78 from "@/routes/company.personnel-action-executions"
import * as route79 from "@/routes/company.personnel-action-requests"
import * as route80 from "@/routes/company.personnel-actions"
import * as route81 from "@/routes/company.personnel-annotations"
import * as route82 from "@/routes/company.profile"
import * as route83 from "@/routes/company.reporting-lines.$employeeCode"
import * as route84 from "@/routes/company.resource-history.$type.$resource"
import * as route85 from "@/routes/company.responsibility-resource-adoptions"
import * as route87 from "@/routes/company.workforce-connection-completions"
import * as route88 from "@/routes/knowledge.documents"
import * as route89 from "@/routes/party.contacts"
import * as route90 from "@/routes/party.counterparties"
import * as route98 from "@/routes/system.accounts"
import * as route97 from "@/routes/system.accounts.$accountId"
import * as route92 from "@/routes/system.accounts.$accountId.identities"
import * as route91 from "@/routes/system.accounts.$accountId.identities.$identityId"
import * as route93 from "@/routes/system.accounts.$accountId.passkey-enrollments"
import * as route94 from "@/routes/system.accounts.$accountId.password-credentials"
import * as route96 from "@/routes/system.accounts.$accountId.role-bindings"
import * as route95 from "@/routes/system.accounts.$accountId.role-bindings.$bindingId"
import * as route103 from "@/routes/system.attachments"
import * as route101 from "@/routes/system.attachments.$attachmentId"
import * as route100 from "@/routes/system.attachments.$attachmentId.preservations"
import * as route99 from "@/routes/system.attachments.$attachmentId.preservations.$preservationId.release"
import * as route102 from "@/routes/system.attachments.purge-unlinked"
import * as route104 from "@/routes/system.audit-disclosure-policies"
import * as route106 from "@/routes/system.audit-events"
import * as route105 from "@/routes/system.audit-events.$eventId"
import * as route107 from "@/routes/system.auth.password.reset"
import * as route108 from "@/routes/system.batch-jobs"
import * as route109 from "@/routes/system.bootstrap"
import * as route116 from "@/routes/system.connectors"
import * as route115 from "@/routes/system.connectors.$connectorId"
import * as route118 from "@/routes/system.dead-letters"
import * as route117 from "@/routes/system.dead-letters.$deadLetterId.requeue"
import * as route120 from "@/routes/system.deliveries"
import * as route119 from "@/routes/system.deliveries.$deliveryId"
import * as route121 from "@/routes/system.health"
import * as route123 from "@/routes/system.inbox-messages.$messageId"
import * as route126 from "@/routes/system.integration-exchanges"
import * as route125 from "@/routes/system.integration-exchanges.$exchangeId"
import * as route124 from "@/routes/system.integration-exchanges.$exchangeId.reconciliations"
import * as route127 from "@/routes/system.machine-sessions"
import * as route129 from "@/routes/system.notifications"
import * as route128 from "@/routes/system.notifications.$notification"
import * as route130 from "@/routes/system.notifications.unread-count"
import * as route132 from "@/routes/system.passkey-recoveries"
import * as route133 from "@/routes/system.permission-definitions"
import * as route136 from "@/routes/system.preserved-records"
import * as route134 from "@/routes/system.preserved-records.$recordId.content"
import * as route135 from "@/routes/system.preserved-records.$recordId.dossier"
import * as route140 from "@/routes/system.principals"
import * as route139 from "@/routes/system.principals.$principalId"
import * as route138 from "@/routes/system.principals.$principalId.machine-credentials"
import * as route137 from "@/routes/system.principals.$principalId.machine-credentials.$credentialId"
import * as route141 from "@/routes/system.proposals.$number.versions.$version"
import * as route143 from "@/routes/system.roles"
import * as route142 from "@/routes/system.roles.$roleId"
import * as route145 from "@/routes/system.step-up-grants"
import * as route147 from "@/routes/talent.development"
import * as route148 from "@/routes/talent.meetings"
import * as route149 from "@/routes/talent.recognition"
import * as route150 from "@/routes/talent.responses"
import * as route152 from "@/routes/talent.reviews.cycles"
import * as route151 from "@/routes/talent.reviews.cycles.$cycle"
import * as route156 from "@/routes/talent.reviews.sheets"
import * as route155 from "@/routes/talent.reviews.sheets.$sheet"
import * as route153 from "@/routes/talent.reviews.sheets.$sheet.commands"
import * as route154 from "@/routes/talent.reviews.sheets.$sheet.history"
import * as route157 from "@/routes/talent.surveys"
import * as route158 from "@/routes/work.projects"
import * as route160 from "@/routes/work.routines.definitions"
import * as route159 from "@/routes/work.routines.definitions.$slug"
import * as route161 from "@/routes/work.routines.runs"
import * as route173 from "@/routes/work.tasks"
import * as route172 from "@/routes/work.tasks.$task"
import * as route162 from "@/routes/work.tasks.$task.accept"
import * as route163 from "@/routes/work.tasks.$task.approve"
import * as route164 from "@/routes/work.tasks.$task.cancel"
import * as route165 from "@/routes/work.tasks.$task.evidence.$attachmentId"
import * as route168 from "@/routes/work.tasks.$task.handovers"
import * as route166 from "@/routes/work.tasks.$task.handovers.accept"
import * as route167 from "@/routes/work.tasks.$task.handovers.decline"
import * as route169 from "@/routes/work.tasks.$task.history"
import * as route170 from "@/routes/work.tasks.$task.results"
import * as route171 from "@/routes/work.tasks.$task.return"

const routePart0 = createRouteApp()
  .post("/app/collections", ...route4.POST)
  .post("/app/collections/exceptions", ...route0.POST)
  .post("/app/collections/grants", ...route1.POST)
  .post("/app/collections/inspect", ...route2.POST)
  .post("/app/collections/search", ...route3.POST)
  .get("/asset/bookings", ...route5.GET)
  .post("/asset/bookings", ...route5.POST)
  .get("/asset/equipment", ...route6.GET)
  .post("/asset/equipment", ...route6.POST)
  .get("/attendance/leave", ...route7.GET)
  .post("/attendance/leave", ...route7.POST)
  .get("/attendance/schedules", ...route8.GET)
  .post("/attendance/schedules", ...route8.POST)
  .get("/attendance/shifts", ...route9.GET)
  .post("/attendance/shifts", ...route9.POST)
  .get("/catalog/offerings", ...route10.GET)
  .post("/catalog/offerings", ...route10.POST)
  .get("/commerce/activities", ...route11.GET)
  .post("/commerce/activities", ...route11.POST)
  .get("/commerce/opportunities", ...route12.GET)
  .post("/commerce/opportunities", ...route12.POST)
  .get("/commerce/orders", ...route13.GET)
  .post("/commerce/orders", ...route13.POST)
  .get("/commerce/quotations", ...route14.GET)
  .post("/commerce/quotations", ...route14.POST)
  .get("/company/account-directory", ...route15.GET)
  .get("/company/account-employee-links", ...route16.GET)
  .post("/company/account-employee-links", ...route16.POST)

const routePart1 = createRouteApp().get("/company/application-requests", ...route25.GET)

const routePart2 = createRouteApp().post("/company/application-requests", ...route25.POST)

const routePart3 = createRouteApp().get("/company/application-requests/admin", ...route22.GET)

const routePart4 = createRouteApp().get("/company/application-requests/inbox", ...route23.GET)

const routePart5 = createRouteApp().get("/company/application-requests/me", ...route24.GET)

const routePart6 = createRouteApp().get(
  "/company/application-requests/workflow-repairs",
  ...route26.GET,
)

const routePart7 = createRouteApp().get(
  "/company/application-requests/:applicationRequest",
  ...route21.GET,
)

const routePart8 = createRouteApp().put(
  "/company/application-requests/:applicationRequest",
  ...route21.PUT,
)

const routePart9 = createRouteApp().delete(
  "/company/application-requests/:applicationRequest",
  ...route21.DELETE,
)

const routePart10 = createRouteApp().post(
  "/company/application-requests/:applicationRequest/approve",
  ...route17.POST,
)

const routePart11 = createRouteApp().post(
  "/company/application-requests/:applicationRequest/reassign-workflow-step",
  ...route18.POST,
)

const routePart12 = createRouteApp().post(
  "/company/application-requests/:applicationRequest/reject",
  ...route19.POST,
)

const routePart13 = createRouteApp().post(
  "/company/application-requests/:applicationRequest/resubmit",
  ...route20.POST,
)

const routePart14 = createRouteApp().get("/company/application-templates", ...route29.GET)

const routePart15 = createRouteApp().post("/company/application-templates", ...route29.POST)

const routePart16 = createRouteApp().get("/company/application-templates/:code", ...route27.GET)

const routePart17 = createRouteApp().put("/company/application-templates/:code", ...route27.PUT)

const routePart18 = createRouteApp().delete(
  "/company/application-templates/:code",
  ...route27.DELETE,
)

const routePart19 = createRouteApp().get(
  "/company/application-templates/:code/workflow",
  ...route28.GET,
)

const routePart20 = createRouteApp().put(
  "/company/application-templates/:code/workflow",
  ...route28.PUT,
)

const routePart21 = createRouteApp().get("/company/approval-delegations", ...route31.GET)

const routePart22 = createRouteApp().post("/company/approval-delegations", ...route31.POST)

const routePart23 = createRouteApp().delete(
  "/company/approval-delegations/:approvalDelegation",
  ...route30.DELETE,
)

const routePart24 = createRouteApp()
  .get("/company/assignment-resource-adoptions", ...route32.GET)
  .post("/company/assignment-resource-adoptions", ...route32.POST)
  .post("/company/audit-event-exports", ...route33.POST)
  .get("/company/audit-events", ...route35.GET)
  .get("/company/audit-events/:eventId", ...route34.GET)
  .post("/company/authority-resolutions", ...route36.POST)
  .post("/company/bootstrap", ...route37.POST)
  .get("/company/capabilities", ...route38.GET)
  .get("/company/changes", ...route39.GET)
  .get("/company/current-profile", ...route40.GET)
  .get("/company/dashboard", ...route42.GET)
  .get("/company/dashboard/management", ...route41.GET)
  .get("/company/definition-resource-adoptions/:commandId", ...route43.GET)
  .get("/company/definitions", ...route44.GET)
  .post("/company/definitions", ...route44.POST)
  .get("/company/employee-directory", ...route46.GET)
  .get("/company/employee-directory/:code", ...route45.GET)
  .put("/company/employee-directory/:code", ...route45.PUT)
  .get("/company/employee-lifecycle/:code/events", ...route47.GET)
  .get("/company/employee-lifecycle/:code/state", ...route48.GET)
  .post("/company/employee-registrations", ...route49.POST)
  .post("/company/employee-resource-adoption-batches", ...route50.POST)
  .get("/company/employee-resource-adoptions", ...route51.GET)
  .post("/company/employee-resource-adoptions", ...route51.POST)
  .get("/company/employees", ...route52.GET)
  .post("/company/employees", ...route52.POST)
  .get("/company/employment-start-corrections", ...route53.GET)
  .post("/company/employment-start-corrections", ...route53.POST)
  .get("/company/employments", ...route54.GET)
  .post("/company/employments", ...route54.POST)
  .post("/company/external-identity-imports", ...route55.POST)
  .get("/company/features", ...route56.GET)
  .get("/company/grade-assignment-history", ...route57.GET)
  .get("/company/grade-award-archives/by-employee/:employeeId", ...route59.GET)
  .get("/company/grade-award-archives/:commandId", ...route58.GET)
  .get("/company/inbox/counts", ...route60.GET)
  .get("/company/legacy-personnel-action-records", ...route61.GET)
  .get("/company/my-direct-reports", ...route62.GET)
  .get("/company/my-organization-units", ...route63.GET)
  .get("/company/my-profile", ...route64.GET)
  .put("/company/my-profile", ...route64.PUT)
  .post("/company/notifications", ...route65.POST)
  .post("/company/organization-changes", ...route66.POST)
  .get("/company/organization-profile", ...route67.GET)
  .put("/company/organization-profile", ...route67.PUT)
  .get("/company/organization-resource-adoptions", ...route68.GET)
  .post("/company/organization-resource-adoptions", ...route68.POST)
  .get("/company/organization-snapshots", ...route69.GET)

const routePart25 = createRouteApp()
  .get("/company/organization-tree", ...route70.GET)
  .get("/company/organization-units", ...route73.GET)
  .post("/company/organization-units", ...route73.POST)
  .get("/company/organization-units/:code", ...route72.GET)
  .put("/company/organization-units/:code", ...route72.PUT)
  .delete("/company/organization-units/:code", ...route72.DELETE)
  .get("/company/organization-units/:code/members", ...route71.GET)
  .get("/company/people", ...route74.GET)
  .post("/company/people", ...route74.POST)
  .post("/company/personal-data-erasure-requests", ...route76.POST)
  .post(
    "/company/personal-data-erasure-requests/:personalDataErasureRequest/execute",
    ...route75.POST,
  )
  .get("/company/personnel-action-events", ...route77.GET)
  .post("/company/personnel-action-executions", ...route78.POST)

const routePart26 = createRouteApp().get("/company/personnel-action-requests", ...route79.GET)

const routePart27 = createRouteApp().post("/company/personnel-action-requests", ...route79.POST)

const routePart28 = createRouteApp()
  .get("/company/personnel-actions", ...route80.GET)
  .get("/company/personnel-annotations", ...route81.GET)
  .get("/company/profile", ...route82.GET)
  .post("/company/profile", ...route82.POST)
  .get("/company/reporting-lines/:employeeCode", ...route83.GET)
  .get("/company/resource-history/:type/:resource", ...route84.GET)
  .get("/company/responsibility-resource-adoptions", ...route85.GET)
  .post("/company/responsibility-resource-adoptions", ...route85.POST)
  .get("/company/workforce-connection-completions", ...route87.GET)
  .post("/company/workforce-connection-completions", ...route87.POST)
  .get("/knowledge/documents", ...route88.GET)
  .post("/knowledge/documents", ...route88.POST)
  .get("/party/contacts", ...route89.GET)
  .post("/party/contacts", ...route89.POST)
  .get("/party/counterparties", ...route90.GET)
  .post("/party/counterparties", ...route90.POST)
  .get("/system/accounts", ...route98.GET)
  .post("/system/accounts", ...route98.POST)
  .get("/system/accounts/:accountId", ...route97.GET)
  .patch("/system/accounts/:accountId", ...route97.PATCH)
  .get("/system/accounts/:accountId/identities", ...route92.GET)
  .post("/system/accounts/:accountId/identities", ...route92.POST)
  .get("/system/accounts/:accountId/identities/:identityId", ...route91.GET)
  .delete("/system/accounts/:accountId/identities/:identityId", ...route91.DELETE)
  .post("/system/accounts/:accountId/passkey-enrollments", ...route93.POST)
  .patch("/system/accounts/:accountId/password-credentials", ...route94.PATCH)
  .get("/system/accounts/:accountId/role-bindings", ...route96.GET)
  .post("/system/accounts/:accountId/role-bindings", ...route96.POST)
  .delete("/system/accounts/:accountId/role-bindings/:bindingId", ...route95.DELETE)
  .post("/system/attachments", ...route103.POST)
  .post("/system/attachments/purge-unlinked", ...route102.POST)
  .get("/system/attachments/:attachmentId", ...route101.GET)
  .get("/system/attachments/:attachmentId/preservations", ...route100.GET)
  .post("/system/attachments/:attachmentId/preservations", ...route100.POST)
  .post("/system/attachments/:attachmentId/preservations/:preservationId/release", ...route99.POST)
  .get("/system/audit-disclosure-policies", ...route104.GET)
  .post("/system/audit-disclosure-policies", ...route104.POST)
  .get("/system/audit-events", ...route106.GET)
  .get("/system/audit-events/:eventId", ...route105.GET)
  .post("/system/auth/password/reset", ...route107.POST)
  .patch("/system/auth/password/reset", ...route107.PATCH)
  .get("/system/batch-jobs", ...route108.GET)
  .post("/system/bootstrap", ...route109.POST)
  .get("/system/connectors", ...route116.GET)
  .post("/system/connectors", ...route116.POST)
  .patch("/system/connectors/:connectorId", ...route115.PATCH)
  .get("/system/dead-letters", ...route118.GET)
  .post("/system/dead-letters/:deadLetterId/requeue", ...route117.POST)

const routePart29 = createRouteApp()
  .get("/system/deliveries", ...route120.GET)
  .post("/system/deliveries", ...route120.POST)
  .patch("/system/deliveries/:deliveryId", ...route119.PATCH)
  .get("/system/health", ...route121.GET)
  .patch("/system/inbox-messages/:messageId", ...route123.PATCH)
  .get("/system/integration-exchanges", ...route126.GET)
  .post("/system/integration-exchanges", ...route126.POST)
  .get("/system/integration-exchanges/:exchangeId", ...route125.GET)
  .patch("/system/integration-exchanges/:exchangeId", ...route125.PATCH)
  .get("/system/integration-exchanges/:exchangeId/reconciliations", ...route124.GET)
  .post("/system/integration-exchanges/:exchangeId/reconciliations", ...route124.POST)
  .post("/system/machine-sessions", ...route127.POST)
  .get("/system/notifications", ...route129.GET)
  .post("/system/notifications", ...route129.POST)
  .patch("/system/notifications", ...route129.PATCH)
  .get("/system/notifications/unread-count", ...route130.GET)
  .get("/system/notifications/:notification", ...route128.GET)
  .patch("/system/notifications/:notification", ...route128.PATCH)
  .delete("/system/notifications/:notification", ...route128.DELETE)
  .post("/system/passkey-recoveries", ...route132.POST)
  .get("/system/permission-definitions", ...route133.GET)
  .get("/system/preserved-records", ...route136.GET)
  .get("/system/preserved-records/:recordId/content", ...route134.GET)
  .get("/system/preserved-records/:recordId/dossier", ...route135.GET)
  .get("/system/principals", ...route140.GET)
  .post("/system/principals", ...route140.POST)
  .get("/system/principals/:principalId", ...route139.GET)
  .patch("/system/principals/:principalId", ...route139.PATCH)
  .get("/system/principals/:principalId/machine-credentials", ...route138.GET)
  .post("/system/principals/:principalId/machine-credentials", ...route138.POST)
  .delete("/system/principals/:principalId/machine-credentials/:credentialId", ...route137.DELETE)
  .get("/system/proposals/:number/versions/:version", ...route141.GET)
  .get("/system/roles", ...route143.GET)
  .post("/system/roles", ...route143.POST)
  .get("/system/roles/:roleId", ...route142.GET)
  .patch("/system/roles/:roleId", ...route142.PATCH)
  .delete("/system/roles/:roleId", ...route142.DELETE)
  .post("/system/step-up-grants", ...route145.POST)
  .get("/talent/development", ...route147.GET)
  .post("/talent/development", ...route147.POST)
  .get("/talent/meetings", ...route148.GET)
  .post("/talent/meetings", ...route148.POST)
  .get("/talent/recognition", ...route149.GET)
  .post("/talent/recognition", ...route149.POST)
  .get("/talent/responses", ...route150.GET)
  .post("/talent/responses", ...route150.POST)
  .get("/talent/reviews/cycles", ...route152.GET)
  .post("/talent/reviews/cycles", ...route152.POST)

const routePart30 = createRouteApp()
  .get("/talent/reviews/cycles/:cycle", ...route151.GET)
  .get("/talent/reviews/sheets", ...route156.GET)
  .post("/talent/reviews/sheets", ...route156.POST)
  .get("/talent/reviews/sheets/:sheet", ...route155.GET)
  .post("/talent/reviews/sheets/:sheet/commands", ...route153.POST)
  .get("/talent/reviews/sheets/:sheet/history", ...route154.GET)
  .get("/talent/surveys", ...route157.GET)
  .post("/talent/surveys", ...route157.POST)
  .get("/work/projects", ...route158.GET)
  .post("/work/projects", ...route158.POST)
  .get("/work/routines/definitions", ...route160.GET)
  .post("/work/routines/definitions", ...route160.POST)
  .delete("/work/routines/definitions/:slug", ...route159.DELETE)
  .get("/work/routines/runs", ...route161.GET)
  .post("/work/routines/runs", ...route161.POST)
  .get("/work/tasks", ...route173.GET)
  .post("/work/tasks", ...route173.POST)
  .get("/work/tasks/:task", ...route172.GET)
  .post("/work/tasks/:task/accept", ...route162.POST)
  .post("/work/tasks/:task/approve", ...route163.POST)
  .post("/work/tasks/:task/cancel", ...route164.POST)
  .get("/work/tasks/:task/evidence/:attachmentId", ...route165.GET)
  .post("/work/tasks/:task/handovers", ...route168.POST)
  .post("/work/tasks/:task/handovers/accept", ...route166.POST)
  .post("/work/tasks/:task/handovers/decline", ...route167.POST)
  .get("/work/tasks/:task/history", ...route169.GET)
  .post("/work/tasks/:task/results", ...route170.POST)
  .post("/work/tasks/:task/return", ...route171.POST)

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
