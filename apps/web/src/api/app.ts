// このファイルは `pnpm run gen:app` が生成する。手で編集しない。
// ルートを足すときはsrc/routesへ置き、生成器を再実行する。
// middleware・エラーハンドラは手書きの api/app-base.ts が持つ。

import { hc } from "hono/client"
import { createAppBase, createRouteApp } from "@/api/app-base"
import * as route1 from "@/routes/accounting.budgets"
import * as route0 from "@/routes/accounting.budgets.$budget.variance"
import * as route2 from "@/routes/accounting.expenses"
import * as route6 from "@/routes/accounting.fixed-assets"
import * as route3 from "@/routes/accounting.fixed-assets.$asset.schedule"
import * as route4 from "@/routes/accounting.fixed-assets.property-tax"
import * as route5 from "@/routes/accounting.fixed-assets.runs"
import * as route9 from "@/routes/accounting.invoices"
import * as route7 from "@/routes/accounting.invoices.payments"
import * as route8 from "@/routes/accounting.invoices.receivables"
import * as route10 from "@/routes/accounting.journals.accounts"
import * as route11 from "@/routes/accounting.journals.entries"
import * as route12 from "@/routes/accounting.journals.ledgers"
import * as route13 from "@/routes/accounting.journals.periods"
import * as route14 from "@/routes/accounting.journals.trial-balances"
import * as route15 from "@/routes/accounting.taxes.calculations"
import * as route16 from "@/routes/accounting.taxes.deductions"
import * as route17 from "@/routes/accounting.taxes.profiles"
import * as route18 from "@/routes/accounting.taxes.rules"
import * as route23 from "@/routes/app.collections"
import * as route19 from "@/routes/app.collections.exceptions"
import * as route20 from "@/routes/app.collections.grants"
import * as route21 from "@/routes/app.collections.inspect"
import * as route22 from "@/routes/app.collections.search"
import * as route24 from "@/routes/asset.bookings"
import * as route25 from "@/routes/asset.equipment"
import * as route27 from "@/routes/asset.licenses"
import * as route26 from "@/routes/asset.licenses.assignments"
import * as route28 from "@/routes/attendance.leave"
import * as route29 from "@/routes/attendance.schedules"
import * as route30 from "@/routes/attendance.shifts"
import * as route31 from "@/routes/catalog.offerings"
import * as route32 from "@/routes/commerce.activities"
import * as route33 from "@/routes/commerce.contracts"
import * as route34 from "@/routes/commerce.opportunities"
import * as route35 from "@/routes/commerce.orders"
import * as route36 from "@/routes/commerce.purchases"
import * as route37 from "@/routes/commerce.quotations"
import * as route41 from "@/routes/commerce.targets"
import * as route38 from "@/routes/commerce.targets.$target.outlook"
import * as route39 from "@/routes/commerce.targets.probabilities"
import * as route40 from "@/routes/commerce.targets.snapshots"
import * as route42 from "@/routes/company.account-directory"
import * as route43 from "@/routes/company.account-employee-links"
import * as route52 from "@/routes/company.application-requests"
import * as route48 from "@/routes/company.application-requests.$applicationRequest"
import * as route44 from "@/routes/company.application-requests.$applicationRequest.approve"
import * as route45 from "@/routes/company.application-requests.$applicationRequest.reassign-workflow-step"
import * as route46 from "@/routes/company.application-requests.$applicationRequest.reject"
import * as route47 from "@/routes/company.application-requests.$applicationRequest.resubmit"
import * as route49 from "@/routes/company.application-requests.admin"
import * as route50 from "@/routes/company.application-requests.inbox"
import * as route51 from "@/routes/company.application-requests.me"
import * as route53 from "@/routes/company.application-requests.workflow-repairs"
import * as route56 from "@/routes/company.application-templates"
import * as route54 from "@/routes/company.application-templates.$code"
import * as route55 from "@/routes/company.application-templates.$code.workflow"
import * as route58 from "@/routes/company.approval-delegations"
import * as route57 from "@/routes/company.approval-delegations.$approvalDelegation"
import * as route59 from "@/routes/company.assignment-resource-adoptions"
import * as route60 from "@/routes/company.audit-event-exports"
import * as route62 from "@/routes/company.audit-events"
import * as route61 from "@/routes/company.audit-events.$eventId"
import * as route63 from "@/routes/company.authority-resolutions"
import * as route64 from "@/routes/company.bootstrap"
import * as route65 from "@/routes/company.capabilities"
import * as route66 from "@/routes/company.changes"
import * as route67 from "@/routes/company.current-profile"
import * as route69 from "@/routes/company.dashboard"
import * as route68 from "@/routes/company.dashboard.management"
import * as route70 from "@/routes/company.definition-resource-adoptions.$commandId"
import * as route71 from "@/routes/company.definitions"
import * as route73 from "@/routes/company.employee-directory"
import * as route72 from "@/routes/company.employee-directory.$code"
import * as route74 from "@/routes/company.employee-lifecycle.$code.events"
import * as route75 from "@/routes/company.employee-lifecycle.$code.state"
import * as route76 from "@/routes/company.employee-registrations"
import * as route77 from "@/routes/company.employee-resource-adoption-batches"
import * as route78 from "@/routes/company.employee-resource-adoptions"
import * as route79 from "@/routes/company.employees"
import * as route80 from "@/routes/company.employment-start-corrections"
import * as route81 from "@/routes/company.employments"
import * as route82 from "@/routes/company.external-identity-imports"
import * as route83 from "@/routes/company.features"
import * as route84 from "@/routes/company.grade-assignment-history"
import * as route85 from "@/routes/company.grade-award-archives.$commandId"
import * as route86 from "@/routes/company.grade-award-archives.by-employee.$employeeId"
import * as route87 from "@/routes/company.inbox.counts"
import * as route88 from "@/routes/company.legacy-personnel-action-records"
import * as route89 from "@/routes/company.my-direct-reports"
import * as route90 from "@/routes/company.my-organization-units"
import * as route91 from "@/routes/company.my-profile"
import * as route92 from "@/routes/company.notifications"
import * as route93 from "@/routes/company.organization-changes"
import * as route94 from "@/routes/company.organization-profile"
import * as route95 from "@/routes/company.organization-resource-adoptions"
import * as route96 from "@/routes/company.organization-snapshots"
import * as route97 from "@/routes/company.organization-tree"
import * as route100 from "@/routes/company.organization-units"
import * as route99 from "@/routes/company.organization-units.$code"
import * as route98 from "@/routes/company.organization-units.$code.members"
import * as route101 from "@/routes/company.people"
import * as route103 from "@/routes/company.personal-data-erasure-requests"
import * as route102 from "@/routes/company.personal-data-erasure-requests.$personalDataErasureRequest.execute"
import * as route104 from "@/routes/company.personnel-action-events"
import * as route105 from "@/routes/company.personnel-action-executions"
import * as route106 from "@/routes/company.personnel-action-requests"
import * as route107 from "@/routes/company.personnel-actions"
import * as route108 from "@/routes/company.personnel-annotations"
import * as route109 from "@/routes/company.profile"
import * as route110 from "@/routes/company.reporting-lines.$employeeCode"
import * as route111 from "@/routes/company.resource-history.$type.$resource"
import * as route112 from "@/routes/company.responsibility-resource-adoptions"
import * as route114 from "@/routes/company.workforce-connection-completions"
import * as route117 from "@/routes/external.affiliations"
import * as route115 from "@/routes/external.affiliations.$affiliation.notes"
import * as route116 from "@/routes/external.affiliations.$affiliation.roles"
import * as route118 from "@/routes/external.contacts"
import * as route119 from "@/routes/external.counterparties"
import * as route123 from "@/routes/external.organizations"
import * as route120 from "@/routes/external.organizations.$organization.chart"
import * as route121 from "@/routes/external.organizations.$organization.departments"
import * as route122 from "@/routes/external.organizations.$organization.notes"
import * as route125 from "@/routes/external.people"
import * as route124 from "@/routes/external.people.$person.notes"
import * as route128 from "@/routes/goal.objectives"
import * as route126 from "@/routes/goal.objectives.indicators"
import * as route127 from "@/routes/goal.objectives.measurements"
import * as route132 from "@/routes/governance.regulations"
import * as route129 from "@/routes/governance.regulations.$regulation.acknowledgments"
import * as route130 from "@/routes/governance.regulations.$regulation.events"
import * as route131 from "@/routes/governance.regulations.effective"
import * as route135 from "@/routes/knowledge.announcements"
import * as route133 from "@/routes/knowledge.announcements.$announcement.acknowledgments"
import * as route134 from "@/routes/knowledge.announcements.$announcement.reminders"
import * as route136 from "@/routes/knowledge.documents"
import * as route142 from "@/routes/support.inquiries"
import * as route137 from "@/routes/support.inquiries.$inquiry.entries"
import * as route138 from "@/routes/support.inquiries.$inquiry.erasure"
import * as route139 from "@/routes/support.inquiries.$inquiry.harassment"
import * as route140 from "@/routes/support.inquiries.$inquiry.links"
import * as route141 from "@/routes/support.inquiries.disclosure"
import * as route150 from "@/routes/system.accounts"
import * as route149 from "@/routes/system.accounts.$accountId"
import * as route144 from "@/routes/system.accounts.$accountId.identities"
import * as route143 from "@/routes/system.accounts.$accountId.identities.$identityId"
import * as route145 from "@/routes/system.accounts.$accountId.passkey-enrollments"
import * as route146 from "@/routes/system.accounts.$accountId.password-credentials"
import * as route148 from "@/routes/system.accounts.$accountId.role-bindings"
import * as route147 from "@/routes/system.accounts.$accountId.role-bindings.$bindingId"
import * as route155 from "@/routes/system.attachments"
import * as route153 from "@/routes/system.attachments.$attachmentId"
import * as route152 from "@/routes/system.attachments.$attachmentId.preservations"
import * as route151 from "@/routes/system.attachments.$attachmentId.preservations.$preservationId.release"
import * as route154 from "@/routes/system.attachments.purge-unlinked"
import * as route156 from "@/routes/system.audit-disclosure-policies"
import * as route158 from "@/routes/system.audit-events"
import * as route157 from "@/routes/system.audit-events.$eventId"
import * as route159 from "@/routes/system.auth.password.reset"
import * as route160 from "@/routes/system.batch-jobs"
import * as route161 from "@/routes/system.bootstrap"
import * as route168 from "@/routes/system.connectors"
import * as route167 from "@/routes/system.connectors.$connectorId"
import * as route170 from "@/routes/system.dead-letters"
import * as route169 from "@/routes/system.dead-letters.$deadLetterId.requeue"
import * as route172 from "@/routes/system.deliveries"
import * as route171 from "@/routes/system.deliveries.$deliveryId"
import * as route173 from "@/routes/system.health"
import * as route175 from "@/routes/system.inbox-messages.$messageId"
import * as route178 from "@/routes/system.integration-exchanges"
import * as route177 from "@/routes/system.integration-exchanges.$exchangeId"
import * as route176 from "@/routes/system.integration-exchanges.$exchangeId.reconciliations"
import * as route179 from "@/routes/system.machine-sessions"
import * as route181 from "@/routes/system.notifications"
import * as route180 from "@/routes/system.notifications.$notification"
import * as route182 from "@/routes/system.notifications.unread-count"
import * as route184 from "@/routes/system.passkey-recoveries"
import * as route185 from "@/routes/system.permission-definitions"
import * as route188 from "@/routes/system.preserved-records"
import * as route186 from "@/routes/system.preserved-records.$recordId.content"
import * as route187 from "@/routes/system.preserved-records.$recordId.dossier"
import * as route192 from "@/routes/system.principals"
import * as route191 from "@/routes/system.principals.$principalId"
import * as route190 from "@/routes/system.principals.$principalId.machine-credentials"
import * as route189 from "@/routes/system.principals.$principalId.machine-credentials.$credentialId"
import * as route193 from "@/routes/system.proposals.$number.versions.$version"
import * as route195 from "@/routes/system.roles"
import * as route194 from "@/routes/system.roles.$roleId"
import * as route197 from "@/routes/system.step-up-grants"
import * as route199 from "@/routes/talent.development"
import * as route200 from "@/routes/talent.meetings"
import * as route201 from "@/routes/talent.recognition"
import * as route202 from "@/routes/talent.recruitments.applications"
import * as route203 from "@/routes/talent.recruitments.erasures"
import * as route204 from "@/routes/talent.recruitments.postings"
import * as route205 from "@/routes/talent.responses"
import * as route207 from "@/routes/talent.reviews.cycles"
import * as route206 from "@/routes/talent.reviews.cycles.$cycle"
import * as route211 from "@/routes/talent.reviews.sheets"
import * as route210 from "@/routes/talent.reviews.sheets.$sheet"
import * as route208 from "@/routes/talent.reviews.sheets.$sheet.commands"
import * as route209 from "@/routes/talent.reviews.sheets.$sheet.history"
import * as route212 from "@/routes/talent.surveys"
import * as route214 from "@/routes/work.plans.phases"
import * as route213 from "@/routes/work.plans.phases.$phase.impact"
import * as route215 from "@/routes/work.plans.reports"
import * as route216 from "@/routes/work.projects"
import * as route218 from "@/routes/work.routines.definitions"
import * as route217 from "@/routes/work.routines.definitions.$slug"
import * as route219 from "@/routes/work.routines.runs"
import * as route231 from "@/routes/work.tasks"
import * as route230 from "@/routes/work.tasks.$task"
import * as route220 from "@/routes/work.tasks.$task.accept"
import * as route221 from "@/routes/work.tasks.$task.approve"
import * as route222 from "@/routes/work.tasks.$task.cancel"
import * as route223 from "@/routes/work.tasks.$task.evidence.$attachmentId"
import * as route226 from "@/routes/work.tasks.$task.handovers"
import * as route224 from "@/routes/work.tasks.$task.handovers.accept"
import * as route225 from "@/routes/work.tasks.$task.handovers.decline"
import * as route227 from "@/routes/work.tasks.$task.history"
import * as route228 from "@/routes/work.tasks.$task.results"
import * as route229 from "@/routes/work.tasks.$task.return"

const routePart0 = createRouteApp()
  .get("/accounting/budgets", ...route1.GET)
  .post("/accounting/budgets", ...route1.POST)
  .get("/accounting/budgets/:budget/variance", ...route0.GET)
  .get("/accounting/expenses", ...route2.GET)
  .post("/accounting/expenses", ...route2.POST)
  .get("/accounting/fixed-assets", ...route6.GET)
  .post("/accounting/fixed-assets", ...route6.POST)
  .get("/accounting/fixed-assets/property-tax", ...route4.GET)
  .get("/accounting/fixed-assets/runs", ...route5.GET)
  .post("/accounting/fixed-assets/runs", ...route5.POST)
  .get("/accounting/fixed-assets/:asset/schedule", ...route3.GET)
  .get("/accounting/invoices", ...route9.GET)
  .post("/accounting/invoices", ...route9.POST)
  .get("/accounting/invoices/payments", ...route7.GET)
  .post("/accounting/invoices/payments", ...route7.POST)
  .get("/accounting/invoices/receivables", ...route8.GET)
  .get("/accounting/journals/accounts", ...route10.GET)
  .post("/accounting/journals/accounts", ...route10.POST)
  .get("/accounting/journals/entries", ...route11.GET)
  .post("/accounting/journals/entries", ...route11.POST)
  .get("/accounting/journals/ledgers", ...route12.GET)
  .get("/accounting/journals/periods", ...route13.GET)
  .post("/accounting/journals/periods", ...route13.POST)
  .get("/accounting/journals/trial-balances", ...route14.GET)
  .post("/accounting/taxes/calculations", ...route15.POST)
  .post("/accounting/taxes/deductions", ...route16.POST)
  .get("/accounting/taxes/profiles", ...route17.GET)
  .post("/accounting/taxes/profiles", ...route17.POST)
  .get("/accounting/taxes/rules", ...route18.GET)
  .post("/app/collections", ...route23.POST)
  .post("/app/collections/exceptions", ...route19.POST)
  .post("/app/collections/grants", ...route20.POST)
  .post("/app/collections/inspect", ...route21.POST)
  .post("/app/collections/search", ...route22.POST)
  .get("/asset/bookings", ...route24.GET)
  .post("/asset/bookings", ...route24.POST)
  .get("/asset/equipment", ...route25.GET)
  .post("/asset/equipment", ...route25.POST)
  .get("/asset/licenses", ...route27.GET)
  .post("/asset/licenses", ...route27.POST)
  .get("/asset/licenses/assignments", ...route26.GET)
  .post("/asset/licenses/assignments", ...route26.POST)
  .get("/attendance/leave", ...route28.GET)
  .post("/attendance/leave", ...route28.POST)
  .get("/attendance/schedules", ...route29.GET)
  .post("/attendance/schedules", ...route29.POST)
  .get("/attendance/shifts", ...route30.GET)
  .post("/attendance/shifts", ...route30.POST)

const routePart1 = createRouteApp()
  .get("/catalog/offerings", ...route31.GET)
  .post("/catalog/offerings", ...route31.POST)
  .get("/commerce/activities", ...route32.GET)
  .post("/commerce/activities", ...route32.POST)
  .get("/commerce/contracts", ...route33.GET)
  .post("/commerce/contracts", ...route33.POST)
  .get("/commerce/opportunities", ...route34.GET)
  .post("/commerce/opportunities", ...route34.POST)
  .get("/commerce/orders", ...route35.GET)
  .post("/commerce/orders", ...route35.POST)
  .get("/commerce/purchases", ...route36.GET)
  .post("/commerce/purchases", ...route36.POST)
  .get("/commerce/quotations", ...route37.GET)
  .post("/commerce/quotations", ...route37.POST)
  .get("/commerce/targets", ...route41.GET)
  .post("/commerce/targets", ...route41.POST)
  .get("/commerce/targets/probabilities", ...route39.GET)
  .post("/commerce/targets/probabilities", ...route39.POST)
  .get("/commerce/targets/snapshots", ...route40.GET)
  .post("/commerce/targets/snapshots", ...route40.POST)
  .get("/commerce/targets/:target/outlook", ...route38.GET)
  .get("/company/account-directory", ...route42.GET)
  .get("/company/account-employee-links", ...route43.GET)
  .post("/company/account-employee-links", ...route43.POST)

const routePart2 = createRouteApp().get("/company/application-requests", ...route52.GET)

const routePart3 = createRouteApp().post("/company/application-requests", ...route52.POST)

const routePart4 = createRouteApp().get("/company/application-requests/admin", ...route49.GET)

const routePart5 = createRouteApp().get("/company/application-requests/inbox", ...route50.GET)

const routePart6 = createRouteApp().get("/company/application-requests/me", ...route51.GET)

const routePart7 = createRouteApp().get(
  "/company/application-requests/workflow-repairs",
  ...route53.GET,
)

const routePart8 = createRouteApp().get(
  "/company/application-requests/:applicationRequest",
  ...route48.GET,
)

const routePart9 = createRouteApp().put(
  "/company/application-requests/:applicationRequest",
  ...route48.PUT,
)

const routePart10 = createRouteApp().delete(
  "/company/application-requests/:applicationRequest",
  ...route48.DELETE,
)

const routePart11 = createRouteApp().post(
  "/company/application-requests/:applicationRequest/approve",
  ...route44.POST,
)

const routePart12 = createRouteApp().post(
  "/company/application-requests/:applicationRequest/reassign-workflow-step",
  ...route45.POST,
)

const routePart13 = createRouteApp().post(
  "/company/application-requests/:applicationRequest/reject",
  ...route46.POST,
)

const routePart14 = createRouteApp().post(
  "/company/application-requests/:applicationRequest/resubmit",
  ...route47.POST,
)

const routePart15 = createRouteApp().get("/company/application-templates", ...route56.GET)

const routePart16 = createRouteApp().post("/company/application-templates", ...route56.POST)

const routePart17 = createRouteApp().get("/company/application-templates/:code", ...route54.GET)

const routePart18 = createRouteApp().put("/company/application-templates/:code", ...route54.PUT)

const routePart19 = createRouteApp().delete(
  "/company/application-templates/:code",
  ...route54.DELETE,
)

const routePart20 = createRouteApp().get(
  "/company/application-templates/:code/workflow",
  ...route55.GET,
)

const routePart21 = createRouteApp().put(
  "/company/application-templates/:code/workflow",
  ...route55.PUT,
)

const routePart22 = createRouteApp().get("/company/approval-delegations", ...route58.GET)

const routePart23 = createRouteApp().post("/company/approval-delegations", ...route58.POST)

const routePart24 = createRouteApp().delete(
  "/company/approval-delegations/:approvalDelegation",
  ...route57.DELETE,
)

const routePart25 = createRouteApp()
  .get("/company/assignment-resource-adoptions", ...route59.GET)
  .post("/company/assignment-resource-adoptions", ...route59.POST)
  .post("/company/audit-event-exports", ...route60.POST)
  .get("/company/audit-events", ...route62.GET)
  .get("/company/audit-events/:eventId", ...route61.GET)
  .post("/company/authority-resolutions", ...route63.POST)
  .post("/company/bootstrap", ...route64.POST)
  .get("/company/capabilities", ...route65.GET)
  .get("/company/changes", ...route66.GET)
  .get("/company/current-profile", ...route67.GET)
  .get("/company/dashboard", ...route69.GET)
  .get("/company/dashboard/management", ...route68.GET)
  .get("/company/definition-resource-adoptions/:commandId", ...route70.GET)
  .get("/company/definitions", ...route71.GET)
  .post("/company/definitions", ...route71.POST)
  .get("/company/employee-directory", ...route73.GET)
  .get("/company/employee-directory/:code", ...route72.GET)
  .put("/company/employee-directory/:code", ...route72.PUT)
  .get("/company/employee-lifecycle/:code/events", ...route74.GET)
  .get("/company/employee-lifecycle/:code/state", ...route75.GET)
  .post("/company/employee-registrations", ...route76.POST)
  .post("/company/employee-resource-adoption-batches", ...route77.POST)
  .get("/company/employee-resource-adoptions", ...route78.GET)
  .post("/company/employee-resource-adoptions", ...route78.POST)
  .get("/company/employees", ...route79.GET)
  .post("/company/employees", ...route79.POST)
  .get("/company/employment-start-corrections", ...route80.GET)
  .post("/company/employment-start-corrections", ...route80.POST)
  .get("/company/employments", ...route81.GET)
  .post("/company/employments", ...route81.POST)
  .post("/company/external-identity-imports", ...route82.POST)
  .get("/company/features", ...route83.GET)
  .get("/company/grade-assignment-history", ...route84.GET)
  .get("/company/grade-award-archives/by-employee/:employeeId", ...route86.GET)
  .get("/company/grade-award-archives/:commandId", ...route85.GET)
  .get("/company/inbox/counts", ...route87.GET)
  .get("/company/legacy-personnel-action-records", ...route88.GET)
  .get("/company/my-direct-reports", ...route89.GET)
  .get("/company/my-organization-units", ...route90.GET)
  .get("/company/my-profile", ...route91.GET)
  .put("/company/my-profile", ...route91.PUT)
  .post("/company/notifications", ...route92.POST)
  .post("/company/organization-changes", ...route93.POST)
  .get("/company/organization-profile", ...route94.GET)
  .put("/company/organization-profile", ...route94.PUT)
  .get("/company/organization-resource-adoptions", ...route95.GET)
  .post("/company/organization-resource-adoptions", ...route95.POST)
  .get("/company/organization-snapshots", ...route96.GET)

const routePart26 = createRouteApp()
  .get("/company/organization-tree", ...route97.GET)
  .get("/company/organization-units", ...route100.GET)
  .post("/company/organization-units", ...route100.POST)
  .get("/company/organization-units/:code", ...route99.GET)
  .put("/company/organization-units/:code", ...route99.PUT)
  .delete("/company/organization-units/:code", ...route99.DELETE)
  .get("/company/organization-units/:code/members", ...route98.GET)
  .get("/company/people", ...route101.GET)
  .post("/company/people", ...route101.POST)
  .post("/company/personal-data-erasure-requests", ...route103.POST)
  .post(
    "/company/personal-data-erasure-requests/:personalDataErasureRequest/execute",
    ...route102.POST,
  )
  .get("/company/personnel-action-events", ...route104.GET)
  .post("/company/personnel-action-executions", ...route105.POST)

const routePart27 = createRouteApp().get("/company/personnel-action-requests", ...route106.GET)

const routePart28 = createRouteApp().post("/company/personnel-action-requests", ...route106.POST)

const routePart29 = createRouteApp()
  .get("/company/personnel-actions", ...route107.GET)
  .get("/company/personnel-annotations", ...route108.GET)
  .get("/company/profile", ...route109.GET)
  .post("/company/profile", ...route109.POST)
  .get("/company/reporting-lines/:employeeCode", ...route110.GET)
  .get("/company/resource-history/:type/:resource", ...route111.GET)
  .get("/company/responsibility-resource-adoptions", ...route112.GET)
  .post("/company/responsibility-resource-adoptions", ...route112.POST)
  .get("/company/workforce-connection-completions", ...route114.GET)
  .post("/company/workforce-connection-completions", ...route114.POST)
  .get("/external/affiliations", ...route117.GET)
  .post("/external/affiliations", ...route117.POST)
  .get("/external/affiliations/:affiliation/notes", ...route115.GET)
  .post("/external/affiliations/:affiliation/notes", ...route115.POST)
  .get("/external/affiliations/:affiliation/roles", ...route116.GET)
  .post("/external/affiliations/:affiliation/roles", ...route116.POST)
  .get("/external/contacts", ...route118.GET)
  .post("/external/contacts", ...route118.POST)
  .get("/external/counterparties", ...route119.GET)
  .post("/external/counterparties", ...route119.POST)
  .get("/external/organizations", ...route123.GET)
  .post("/external/organizations", ...route123.POST)
  .get("/external/organizations/:organization/chart", ...route120.GET)
  .get("/external/organizations/:organization/departments", ...route121.GET)
  .post("/external/organizations/:organization/departments", ...route121.POST)
  .get("/external/organizations/:organization/notes", ...route122.GET)
  .post("/external/organizations/:organization/notes", ...route122.POST)
  .get("/external/people", ...route125.GET)
  .post("/external/people", ...route125.POST)
  .get("/external/people/:person/notes", ...route124.GET)
  .post("/external/people/:person/notes", ...route124.POST)
  .get("/goal/objectives", ...route128.GET)
  .post("/goal/objectives", ...route128.POST)
  .get("/goal/objectives/indicators", ...route126.GET)
  .post("/goal/objectives/indicators", ...route126.POST)
  .get("/goal/objectives/measurements", ...route127.GET)
  .post("/goal/objectives/measurements", ...route127.POST)
  .get("/governance/regulations", ...route132.GET)
  .post("/governance/regulations", ...route132.POST)
  .get("/governance/regulations/effective", ...route131.GET)
  .get("/governance/regulations/:regulation/acknowledgments", ...route129.GET)
  .post("/governance/regulations/:regulation/acknowledgments", ...route129.POST)
  .get("/governance/regulations/:regulation/events", ...route130.GET)
  .post("/governance/regulations/:regulation/events", ...route130.POST)
  .get("/knowledge/announcements", ...route135.GET)
  .post("/knowledge/announcements", ...route135.POST)
  .get("/knowledge/announcements/:announcement/acknowledgments", ...route133.GET)
  .post("/knowledge/announcements/:announcement/acknowledgments", ...route133.POST)

const routePart30 = createRouteApp()
  .post("/knowledge/announcements/:announcement/reminders", ...route134.POST)
  .get("/knowledge/documents", ...route136.GET)
  .post("/knowledge/documents", ...route136.POST)
  .get("/support/inquiries", ...route142.GET)
  .post("/support/inquiries", ...route142.POST)
  .get("/support/inquiries/disclosure", ...route141.GET)
  .get("/support/inquiries/:inquiry/entries", ...route137.GET)
  .post("/support/inquiries/:inquiry/entries", ...route137.POST)
  .post("/support/inquiries/:inquiry/erasure", ...route138.POST)
  .get("/support/inquiries/:inquiry/harassment", ...route139.GET)
  .post("/support/inquiries/:inquiry/harassment", ...route139.POST)
  .get("/support/inquiries/:inquiry/links", ...route140.GET)
  .post("/support/inquiries/:inquiry/links", ...route140.POST)
  .get("/system/accounts", ...route150.GET)
  .post("/system/accounts", ...route150.POST)
  .get("/system/accounts/:accountId", ...route149.GET)
  .patch("/system/accounts/:accountId", ...route149.PATCH)
  .get("/system/accounts/:accountId/identities", ...route144.GET)
  .post("/system/accounts/:accountId/identities", ...route144.POST)
  .get("/system/accounts/:accountId/identities/:identityId", ...route143.GET)
  .delete("/system/accounts/:accountId/identities/:identityId", ...route143.DELETE)
  .post("/system/accounts/:accountId/passkey-enrollments", ...route145.POST)
  .patch("/system/accounts/:accountId/password-credentials", ...route146.PATCH)
  .get("/system/accounts/:accountId/role-bindings", ...route148.GET)
  .post("/system/accounts/:accountId/role-bindings", ...route148.POST)
  .delete("/system/accounts/:accountId/role-bindings/:bindingId", ...route147.DELETE)
  .post("/system/attachments", ...route155.POST)
  .post("/system/attachments/purge-unlinked", ...route154.POST)
  .get("/system/attachments/:attachmentId", ...route153.GET)
  .get("/system/attachments/:attachmentId/preservations", ...route152.GET)
  .post("/system/attachments/:attachmentId/preservations", ...route152.POST)
  .post("/system/attachments/:attachmentId/preservations/:preservationId/release", ...route151.POST)
  .get("/system/audit-disclosure-policies", ...route156.GET)
  .post("/system/audit-disclosure-policies", ...route156.POST)
  .get("/system/audit-events", ...route158.GET)
  .get("/system/audit-events/:eventId", ...route157.GET)
  .post("/system/auth/password/reset", ...route159.POST)
  .patch("/system/auth/password/reset", ...route159.PATCH)
  .get("/system/batch-jobs", ...route160.GET)
  .post("/system/bootstrap", ...route161.POST)
  .get("/system/connectors", ...route168.GET)
  .post("/system/connectors", ...route168.POST)
  .patch("/system/connectors/:connectorId", ...route167.PATCH)
  .get("/system/dead-letters", ...route170.GET)
  .post("/system/dead-letters/:deadLetterId/requeue", ...route169.POST)
  .get("/system/deliveries", ...route172.GET)
  .post("/system/deliveries", ...route172.POST)
  .patch("/system/deliveries/:deliveryId", ...route171.PATCH)

const routePart31 = createRouteApp()
  .get("/system/health", ...route173.GET)
  .patch("/system/inbox-messages/:messageId", ...route175.PATCH)
  .get("/system/integration-exchanges", ...route178.GET)
  .post("/system/integration-exchanges", ...route178.POST)
  .get("/system/integration-exchanges/:exchangeId", ...route177.GET)
  .patch("/system/integration-exchanges/:exchangeId", ...route177.PATCH)
  .get("/system/integration-exchanges/:exchangeId/reconciliations", ...route176.GET)
  .post("/system/integration-exchanges/:exchangeId/reconciliations", ...route176.POST)
  .post("/system/machine-sessions", ...route179.POST)
  .get("/system/notifications", ...route181.GET)
  .post("/system/notifications", ...route181.POST)
  .patch("/system/notifications", ...route181.PATCH)
  .get("/system/notifications/unread-count", ...route182.GET)
  .get("/system/notifications/:notification", ...route180.GET)
  .patch("/system/notifications/:notification", ...route180.PATCH)
  .delete("/system/notifications/:notification", ...route180.DELETE)
  .post("/system/passkey-recoveries", ...route184.POST)
  .get("/system/permission-definitions", ...route185.GET)
  .get("/system/preserved-records", ...route188.GET)
  .get("/system/preserved-records/:recordId/content", ...route186.GET)
  .get("/system/preserved-records/:recordId/dossier", ...route187.GET)
  .get("/system/principals", ...route192.GET)
  .post("/system/principals", ...route192.POST)
  .get("/system/principals/:principalId", ...route191.GET)
  .patch("/system/principals/:principalId", ...route191.PATCH)
  .get("/system/principals/:principalId/machine-credentials", ...route190.GET)
  .post("/system/principals/:principalId/machine-credentials", ...route190.POST)
  .delete("/system/principals/:principalId/machine-credentials/:credentialId", ...route189.DELETE)
  .get("/system/proposals/:number/versions/:version", ...route193.GET)
  .get("/system/roles", ...route195.GET)
  .post("/system/roles", ...route195.POST)
  .get("/system/roles/:roleId", ...route194.GET)
  .patch("/system/roles/:roleId", ...route194.PATCH)
  .delete("/system/roles/:roleId", ...route194.DELETE)
  .post("/system/step-up-grants", ...route197.POST)
  .get("/talent/development", ...route199.GET)
  .post("/talent/development", ...route199.POST)
  .get("/talent/meetings", ...route200.GET)
  .post("/talent/meetings", ...route200.POST)
  .get("/talent/recognition", ...route201.GET)
  .post("/talent/recognition", ...route201.POST)
  .get("/talent/recruitments/applications", ...route202.GET)
  .post("/talent/recruitments/applications", ...route202.POST)
  .get("/talent/recruitments/erasures", ...route203.GET)
  .post("/talent/recruitments/erasures", ...route203.POST)
  .get("/talent/recruitments/postings", ...route204.GET)
  .post("/talent/recruitments/postings", ...route204.POST)
  .get("/talent/responses", ...route205.GET)

const routePart32 = createRouteApp()
  .post("/talent/responses", ...route205.POST)
  .get("/talent/reviews/cycles", ...route207.GET)
  .post("/talent/reviews/cycles", ...route207.POST)
  .get("/talent/reviews/cycles/:cycle", ...route206.GET)
  .get("/talent/reviews/sheets", ...route211.GET)
  .post("/talent/reviews/sheets", ...route211.POST)
  .get("/talent/reviews/sheets/:sheet", ...route210.GET)
  .post("/talent/reviews/sheets/:sheet/commands", ...route208.POST)
  .get("/talent/reviews/sheets/:sheet/history", ...route209.GET)
  .get("/talent/surveys", ...route212.GET)
  .post("/talent/surveys", ...route212.POST)
  .get("/work/plans/phases", ...route214.GET)
  .post("/work/plans/phases", ...route214.POST)
  .get("/work/plans/phases/:phase/impact", ...route213.GET)
  .get("/work/plans/reports", ...route215.GET)
  .post("/work/plans/reports", ...route215.POST)
  .get("/work/projects", ...route216.GET)
  .post("/work/projects", ...route216.POST)
  .get("/work/routines/definitions", ...route218.GET)
  .post("/work/routines/definitions", ...route218.POST)
  .delete("/work/routines/definitions/:slug", ...route217.DELETE)
  .get("/work/routines/runs", ...route219.GET)
  .post("/work/routines/runs", ...route219.POST)
  .get("/work/tasks", ...route231.GET)
  .post("/work/tasks", ...route231.POST)
  .get("/work/tasks/:task", ...route230.GET)
  .post("/work/tasks/:task/accept", ...route220.POST)
  .post("/work/tasks/:task/approve", ...route221.POST)
  .post("/work/tasks/:task/cancel", ...route222.POST)
  .get("/work/tasks/:task/evidence/:attachmentId", ...route223.GET)
  .post("/work/tasks/:task/handovers", ...route226.POST)
  .post("/work/tasks/:task/handovers/accept", ...route224.POST)
  .post("/work/tasks/:task/handovers/decline", ...route225.POST)
  .get("/work/tasks/:task/history", ...route227.GET)
  .post("/work/tasks/:task/results", ...route228.POST)
  .post("/work/tasks/:task/return", ...route229.POST)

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
