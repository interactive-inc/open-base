// このファイルは `pnpm run gen:app` が生成する。手で編集しない。
// ルートを足すときはsrc/routesへ置き、生成器を再実行する。
// middleware・エラーハンドラは手書きの api/app-base.ts が持つ。

import { hc } from "hono/client"
import { createAppBase, createRouteApp } from "@/api/app-base"
import * as route2 from "@/routes/accounting.budgets"
import * as route0 from "@/routes/accounting.budgets.$budget"
import * as route1 from "@/routes/accounting.budgets.$budget.variance"
import * as route3 from "@/routes/accounting.expenses"
import * as route7 from "@/routes/accounting.fixed-assets"
import * as route4 from "@/routes/accounting.fixed-assets.$asset.schedule"
import * as route5 from "@/routes/accounting.fixed-assets.property-tax"
import * as route6 from "@/routes/accounting.fixed-assets.runs"
import * as route10 from "@/routes/accounting.invoices"
import * as route8 from "@/routes/accounting.invoices.payments"
import * as route9 from "@/routes/accounting.invoices.receivables"
import * as route11 from "@/routes/accounting.journals.accounts"
import * as route12 from "@/routes/accounting.journals.entries"
import * as route13 from "@/routes/accounting.journals.ledgers"
import * as route14 from "@/routes/accounting.journals.periods"
import * as route15 from "@/routes/accounting.journals.trial-balances"
import * as route16 from "@/routes/accounting.taxes.calculations"
import * as route17 from "@/routes/accounting.taxes.deductions"
import * as route18 from "@/routes/accounting.taxes.profiles"
import * as route19 from "@/routes/accounting.taxes.rules"
import * as route24 from "@/routes/app.collections"
import * as route20 from "@/routes/app.collections.exceptions"
import * as route21 from "@/routes/app.collections.grants"
import * as route22 from "@/routes/app.collections.inspect"
import * as route23 from "@/routes/app.collections.search"
import * as route26 from "@/routes/asset.bookings"
import * as route25 from "@/routes/asset.bookings.$booking"
import * as route28 from "@/routes/asset.equipment"
import * as route27 from "@/routes/asset.equipment.$equipment"
import * as route32 from "@/routes/asset.licenses"
import * as route29 from "@/routes/asset.licenses.$license"
import * as route31 from "@/routes/asset.licenses.assignments"
import * as route30 from "@/routes/asset.licenses.assignments.$assignment"
import * as route33 from "@/routes/attendance.leave"
import * as route34 from "@/routes/attendance.schedules"
import * as route35 from "@/routes/attendance.shifts"
import * as route37 from "@/routes/catalog.offerings"
import * as route36 from "@/routes/catalog.offerings.$offering"
import * as route38 from "@/routes/commerce.activities"
import * as route39 from "@/routes/commerce.contracts"
import * as route40 from "@/routes/commerce.opportunities"
import * as route41 from "@/routes/commerce.orders"
import * as route42 from "@/routes/commerce.purchases"
import * as route43 from "@/routes/commerce.quotations"
import * as route47 from "@/routes/commerce.targets"
import * as route44 from "@/routes/commerce.targets.$target.outlook"
import * as route45 from "@/routes/commerce.targets.probabilities"
import * as route46 from "@/routes/commerce.targets.snapshots"
import * as route48 from "@/routes/company.account-directory"
import * as route49 from "@/routes/company.account-employee-links"
import * as route58 from "@/routes/company.application-requests"
import * as route54 from "@/routes/company.application-requests.$applicationRequest"
import * as route50 from "@/routes/company.application-requests.$applicationRequest.approve"
import * as route51 from "@/routes/company.application-requests.$applicationRequest.reassign-workflow-step"
import * as route52 from "@/routes/company.application-requests.$applicationRequest.reject"
import * as route53 from "@/routes/company.application-requests.$applicationRequest.resubmit"
import * as route55 from "@/routes/company.application-requests.admin"
import * as route56 from "@/routes/company.application-requests.inbox"
import * as route57 from "@/routes/company.application-requests.me"
import * as route59 from "@/routes/company.application-requests.workflow-repairs"
import * as route62 from "@/routes/company.application-templates"
import * as route60 from "@/routes/company.application-templates.$code"
import * as route61 from "@/routes/company.application-templates.$code.workflow"
import * as route64 from "@/routes/company.approval-delegations"
import * as route63 from "@/routes/company.approval-delegations.$approvalDelegation"
import * as route65 from "@/routes/company.assignment-resource-adoptions"
import * as route66 from "@/routes/company.audit-event-exports"
import * as route68 from "@/routes/company.audit-events"
import * as route67 from "@/routes/company.audit-events.$eventId"
import * as route69 from "@/routes/company.authority-resolutions"
import * as route70 from "@/routes/company.bootstrap"
import * as route71 from "@/routes/company.capabilities"
import * as route72 from "@/routes/company.changes"
import * as route73 from "@/routes/company.current-profile"
import * as route75 from "@/routes/company.dashboard"
import * as route74 from "@/routes/company.dashboard.management"
import * as route76 from "@/routes/company.definition-resource-adoptions.$commandId"
import * as route77 from "@/routes/company.definitions"
import * as route79 from "@/routes/company.employee-directory"
import * as route78 from "@/routes/company.employee-directory.$code"
import * as route80 from "@/routes/company.employee-lifecycle.$code.events"
import * as route81 from "@/routes/company.employee-lifecycle.$code.state"
import * as route82 from "@/routes/company.employee-registrations"
import * as route83 from "@/routes/company.employee-resource-adoption-batches"
import * as route84 from "@/routes/company.employee-resource-adoptions"
import * as route85 from "@/routes/company.employees"
import * as route86 from "@/routes/company.employment-start-corrections"
import * as route87 from "@/routes/company.employments"
import * as route88 from "@/routes/company.external-identity-imports"
import * as route89 from "@/routes/company.features"
import * as route90 from "@/routes/company.grade-assignment-history"
import * as route91 from "@/routes/company.grade-award-archives.$commandId"
import * as route92 from "@/routes/company.grade-award-archives.by-employee.$employeeId"
import * as route93 from "@/routes/company.inbox.counts"
import * as route94 from "@/routes/company.legacy-personnel-action-records"
import * as route95 from "@/routes/company.my-direct-reports"
import * as route96 from "@/routes/company.my-organization-units"
import * as route97 from "@/routes/company.my-profile"
import * as route98 from "@/routes/company.notifications"
import * as route99 from "@/routes/company.officers"
import * as route100 from "@/routes/company.organization-changes"
import * as route101 from "@/routes/company.organization-profile"
import * as route102 from "@/routes/company.organization-resource-adoptions"
import * as route103 from "@/routes/company.organization-snapshots"
import * as route104 from "@/routes/company.organization-tree"
import * as route107 from "@/routes/company.organization-units"
import * as route106 from "@/routes/company.organization-units.$code"
import * as route105 from "@/routes/company.organization-units.$code.members"
import * as route108 from "@/routes/company.people"
import * as route110 from "@/routes/company.personal-data-erasure-requests"
import * as route109 from "@/routes/company.personal-data-erasure-requests.$personalDataErasureRequest.execute"
import * as route111 from "@/routes/company.personnel-action-events"
import * as route112 from "@/routes/company.personnel-action-executions"
import * as route113 from "@/routes/company.personnel-action-requests"
import * as route114 from "@/routes/company.personnel-actions"
import * as route115 from "@/routes/company.personnel-annotations"
import * as route116 from "@/routes/company.profile"
import * as route117 from "@/routes/company.reporting-lines.$employeeCode"
import * as route118 from "@/routes/company.resource-history.$type.$resource"
import * as route119 from "@/routes/company.responsibility-resource-adoptions"
import * as route121 from "@/routes/company.workforce-connection-completions"
import * as route122 from "@/routes/compliance.incident-deadlines"
import * as route128 from "@/routes/compliance.incidents"
import * as route127 from "@/routes/compliance.incidents.$incident"
import * as route123 from "@/routes/compliance.incidents.$incident.entries"
import * as route124 from "@/routes/compliance.incidents.$incident.judgments"
import * as route125 from "@/routes/compliance.incidents.$incident.reminders"
import * as route126 from "@/routes/compliance.incidents.$incident.reports"
import * as route129 from "@/routes/compliance.privacy-notices"
import * as route130 from "@/routes/compliance.privacy-provisions"
import * as route135 from "@/routes/compliance.privacy-requests"
import * as route131 from "@/routes/compliance.privacy-requests.$privacyRequest.actions"
import * as route132 from "@/routes/compliance.privacy-requests.$privacyRequest.disclosures"
import * as route133 from "@/routes/compliance.privacy-requests.$privacyRequest.erasures"
import * as route134 from "@/routes/compliance.privacy-requests.$privacyRequest.verifications"
import * as route136 from "@/routes/compliance.whistleblowing-access-events"
import * as route137 from "@/routes/compliance.whistleblowing-designations"
import * as route138 from "@/routes/compliance.whistleblowing-entries"
import * as route139 from "@/routes/compliance.whistleblowing-exclusions"
import * as route140 from "@/routes/compliance.whistleblowing-follow-ups"
import * as route141 from "@/routes/compliance.whistleblowing-handlers"
import * as route142 from "@/routes/compliance.whistleblowing-notices"
import * as route143 from "@/routes/compliance.whistleblowing-report-contents"
import * as route144 from "@/routes/compliance.whistleblowing-report-revisions"
import * as route145 from "@/routes/compliance.whistleblowing-reports"
import * as route146 from "@/routes/compliance.whistleblowing-submissions"
import * as route147 from "@/routes/compliance.whistleblowing-summaries"
import * as route150 from "@/routes/external.affiliations"
import * as route148 from "@/routes/external.affiliations.$affiliation.notes"
import * as route149 from "@/routes/external.affiliations.$affiliation.roles"
import * as route151 from "@/routes/external.contacts"
import * as route152 from "@/routes/external.counterparties"
import * as route157 from "@/routes/external.organizations"
import * as route153 from "@/routes/external.organizations.$organization.chart"
import * as route154 from "@/routes/external.organizations.$organization.departments"
import * as route155 from "@/routes/external.organizations.$organization.notes"
import * as route156 from "@/routes/external.organizations.registrations"
import * as route160 from "@/routes/external.people"
import * as route158 from "@/routes/external.people.$person.notes"
import * as route159 from "@/routes/external.people.registrations"
import * as route166 from "@/routes/goal.objectives"
import * as route161 from "@/routes/goal.objectives.$objective"
import * as route163 from "@/routes/goal.objectives.indicators"
import * as route162 from "@/routes/goal.objectives.indicators.$indicator"
import * as route165 from "@/routes/goal.objectives.measurements"
import * as route164 from "@/routes/goal.objectives.measurements.$measurement"
import * as route171 from "@/routes/governance.meetings"
import * as route170 from "@/routes/governance.meetings.$meeting"
import * as route167 from "@/routes/governance.meetings.$meeting.minutes"
import * as route168 from "@/routes/governance.meetings.$meeting.resolutions"
import * as route169 from "@/routes/governance.meetings.$meeting.signatures"
import * as route175 from "@/routes/governance.regulations"
import * as route172 from "@/routes/governance.regulations.$regulation.acknowledgments"
import * as route173 from "@/routes/governance.regulations.$regulation.events"
import * as route174 from "@/routes/governance.regulations.effective"
import * as route176 from "@/routes/governance.resolution-articles"
import * as route177 from "@/routes/governance.resolution-inspections"
import * as route178 from "@/routes/governance.shareholder-classes"
import * as route179 from "@/routes/governance.shareholder-inspections"
import * as route180 from "@/routes/governance.shareholder-movements"
import * as route181 from "@/routes/governance.shareholder-register"
import * as route184 from "@/routes/governance.shareholders"
import * as route183 from "@/routes/governance.shareholders.$shareholder"
import * as route182 from "@/routes/governance.shareholders.$shareholder.links"
import * as route187 from "@/routes/governance.written-resolutions"
import * as route186 from "@/routes/governance.written-resolutions.$writtenResolution"
import * as route185 from "@/routes/governance.written-resolutions.$writtenResolution.consents"
import * as route191 from "@/routes/knowledge.announcements"
import * as route190 from "@/routes/knowledge.announcements.$announcement"
import * as route188 from "@/routes/knowledge.announcements.$announcement.acknowledgments"
import * as route189 from "@/routes/knowledge.announcements.$announcement.reminders"
import * as route193 from "@/routes/knowledge.documents"
import * as route192 from "@/routes/knowledge.documents.$document"
import * as route199 from "@/routes/support.inquiries"
import * as route194 from "@/routes/support.inquiries.$inquiry.entries"
import * as route195 from "@/routes/support.inquiries.$inquiry.erasure"
import * as route196 from "@/routes/support.inquiries.$inquiry.harassment"
import * as route197 from "@/routes/support.inquiries.$inquiry.links"
import * as route198 from "@/routes/support.inquiries.disclosure"
import * as route207 from "@/routes/system.accounts"
import * as route206 from "@/routes/system.accounts.$accountId"
import * as route201 from "@/routes/system.accounts.$accountId.identities"
import * as route200 from "@/routes/system.accounts.$accountId.identities.$identityId"
import * as route202 from "@/routes/system.accounts.$accountId.passkey-enrollments"
import * as route203 from "@/routes/system.accounts.$accountId.password-credentials"
import * as route205 from "@/routes/system.accounts.$accountId.role-bindings"
import * as route204 from "@/routes/system.accounts.$accountId.role-bindings.$bindingId"
import * as route212 from "@/routes/system.attachments"
import * as route210 from "@/routes/system.attachments.$attachmentId"
import * as route209 from "@/routes/system.attachments.$attachmentId.preservations"
import * as route208 from "@/routes/system.attachments.$attachmentId.preservations.$preservationId.release"
import * as route211 from "@/routes/system.attachments.purge-unlinked"
import * as route213 from "@/routes/system.audit-disclosure-policies"
import * as route215 from "@/routes/system.audit-events"
import * as route214 from "@/routes/system.audit-events.$eventId"
import * as route216 from "@/routes/system.auth.password.reset"
import * as route217 from "@/routes/system.batch-jobs"
import * as route218 from "@/routes/system.bootstrap"
import * as route225 from "@/routes/system.connectors"
import * as route224 from "@/routes/system.connectors.$connectorId"
import * as route227 from "@/routes/system.dead-letters"
import * as route226 from "@/routes/system.dead-letters.$deadLetterId.requeue"
import * as route229 from "@/routes/system.deliveries"
import * as route228 from "@/routes/system.deliveries.$deliveryId"
import * as route230 from "@/routes/system.health"
import * as route232 from "@/routes/system.inbox-messages.$messageId"
import * as route235 from "@/routes/system.integration-exchanges"
import * as route234 from "@/routes/system.integration-exchanges.$exchangeId"
import * as route233 from "@/routes/system.integration-exchanges.$exchangeId.reconciliations"
import * as route236 from "@/routes/system.machine-sessions"
import * as route238 from "@/routes/system.notifications"
import * as route237 from "@/routes/system.notifications.$notification"
import * as route239 from "@/routes/system.notifications.unread-count"
import * as route241 from "@/routes/system.passkey-recoveries"
import * as route242 from "@/routes/system.permission-definitions"
import * as route245 from "@/routes/system.preserved-records"
import * as route243 from "@/routes/system.preserved-records.$recordId.content"
import * as route244 from "@/routes/system.preserved-records.$recordId.dossier"
import * as route249 from "@/routes/system.principals"
import * as route248 from "@/routes/system.principals.$principalId"
import * as route247 from "@/routes/system.principals.$principalId.machine-credentials"
import * as route246 from "@/routes/system.principals.$principalId.machine-credentials.$credentialId"
import * as route250 from "@/routes/system.proposals.$number.versions.$version"
import * as route252 from "@/routes/system.roles"
import * as route251 from "@/routes/system.roles.$roleId"
import * as route254 from "@/routes/system.step-up-grants"
import * as route257 from "@/routes/talent.development"
import * as route256 from "@/routes/talent.development.$development"
import * as route259 from "@/routes/talent.meetings"
import * as route258 from "@/routes/talent.meetings.$meeting"
import * as route261 from "@/routes/talent.recognition"
import * as route260 from "@/routes/talent.recognition.$recognition"
import * as route262 from "@/routes/talent.recruitments.applications"
import * as route263 from "@/routes/talent.recruitments.erasures"
import * as route264 from "@/routes/talent.recruitments.postings"
import * as route266 from "@/routes/talent.responses"
import * as route265 from "@/routes/talent.responses.$response"
import * as route268 from "@/routes/talent.reviews.cycles"
import * as route267 from "@/routes/talent.reviews.cycles.$cycle"
import * as route272 from "@/routes/talent.reviews.sheets"
import * as route271 from "@/routes/talent.reviews.sheets.$sheet"
import * as route269 from "@/routes/talent.reviews.sheets.$sheet.commands"
import * as route270 from "@/routes/talent.reviews.sheets.$sheet.history"
import * as route274 from "@/routes/talent.surveys"
import * as route273 from "@/routes/talent.surveys.$survey"
import * as route277 from "@/routes/work.plans.phases"
import * as route276 from "@/routes/work.plans.phases.$phase"
import * as route275 from "@/routes/work.plans.phases.$phase.impact"
import * as route279 from "@/routes/work.plans.reports"
import * as route278 from "@/routes/work.plans.reports.$report"
import * as route281 from "@/routes/work.projects"
import * as route280 from "@/routes/work.projects.$record"
import * as route283 from "@/routes/work.routines.definitions"
import * as route282 from "@/routes/work.routines.definitions.$slug"
import * as route285 from "@/routes/work.routines.runs"
import * as route284 from "@/routes/work.routines.runs.$run"
import * as route297 from "@/routes/work.tasks"
import * as route296 from "@/routes/work.tasks.$task"
import * as route286 from "@/routes/work.tasks.$task.accept"
import * as route287 from "@/routes/work.tasks.$task.approve"
import * as route288 from "@/routes/work.tasks.$task.cancel"
import * as route289 from "@/routes/work.tasks.$task.evidence.$attachmentId"
import * as route292 from "@/routes/work.tasks.$task.handovers"
import * as route290 from "@/routes/work.tasks.$task.handovers.accept"
import * as route291 from "@/routes/work.tasks.$task.handovers.decline"
import * as route293 from "@/routes/work.tasks.$task.history"
import * as route294 from "@/routes/work.tasks.$task.results"
import * as route295 from "@/routes/work.tasks.$task.return"

const routePart0 = createRouteApp()
  .get("/accounting/budgets", ...route2.GET)
  .post("/accounting/budgets", ...route2.POST)
  .delete("/accounting/budgets/:budget", ...route0.DELETE)
  .get("/accounting/budgets/:budget/variance", ...route1.GET)
  .get("/accounting/expenses", ...route3.GET)
  .post("/accounting/expenses", ...route3.POST)
  .get("/accounting/fixed-assets", ...route7.GET)
  .post("/accounting/fixed-assets", ...route7.POST)
  .get("/accounting/fixed-assets/property-tax", ...route5.GET)
  .get("/accounting/fixed-assets/runs", ...route6.GET)
  .post("/accounting/fixed-assets/runs", ...route6.POST)
  .get("/accounting/fixed-assets/:asset/schedule", ...route4.GET)
  .get("/accounting/invoices", ...route10.GET)
  .post("/accounting/invoices", ...route10.POST)
  .get("/accounting/invoices/payments", ...route8.GET)
  .post("/accounting/invoices/payments", ...route8.POST)
  .get("/accounting/invoices/receivables", ...route9.GET)
  .get("/accounting/journals/accounts", ...route11.GET)
  .post("/accounting/journals/accounts", ...route11.POST)
  .get("/accounting/journals/entries", ...route12.GET)
  .post("/accounting/journals/entries", ...route12.POST)
  .get("/accounting/journals/ledgers", ...route13.GET)
  .get("/accounting/journals/periods", ...route14.GET)
  .post("/accounting/journals/periods", ...route14.POST)
  .get("/accounting/journals/trial-balances", ...route15.GET)
  .post("/accounting/taxes/calculations", ...route16.POST)
  .post("/accounting/taxes/deductions", ...route17.POST)
  .get("/accounting/taxes/profiles", ...route18.GET)
  .post("/accounting/taxes/profiles", ...route18.POST)
  .get("/accounting/taxes/rules", ...route19.GET)
  .post("/app/collections", ...route24.POST)
  .post("/app/collections/exceptions", ...route20.POST)
  .post("/app/collections/grants", ...route21.POST)
  .post("/app/collections/inspect", ...route22.POST)
  .post("/app/collections/search", ...route23.POST)
  .get("/asset/bookings", ...route26.GET)
  .post("/asset/bookings", ...route26.POST)
  .delete("/asset/bookings/:booking", ...route25.DELETE)
  .get("/asset/equipment", ...route28.GET)
  .post("/asset/equipment", ...route28.POST)
  .delete("/asset/equipment/:equipment", ...route27.DELETE)
  .get("/asset/licenses", ...route32.GET)
  .post("/asset/licenses", ...route32.POST)
  .get("/asset/licenses/assignments", ...route31.GET)
  .post("/asset/licenses/assignments", ...route31.POST)
  .delete("/asset/licenses/assignments/:assignment", ...route30.DELETE)
  .delete("/asset/licenses/:license", ...route29.DELETE)
  .get("/attendance/leave", ...route33.GET)

const routePart1 = createRouteApp()
  .post("/attendance/leave", ...route33.POST)
  .get("/attendance/schedules", ...route34.GET)
  .post("/attendance/schedules", ...route34.POST)
  .get("/attendance/shifts", ...route35.GET)
  .post("/attendance/shifts", ...route35.POST)
  .get("/catalog/offerings", ...route37.GET)
  .post("/catalog/offerings", ...route37.POST)
  .delete("/catalog/offerings/:offering", ...route36.DELETE)
  .get("/commerce/activities", ...route38.GET)
  .post("/commerce/activities", ...route38.POST)
  .get("/commerce/contracts", ...route39.GET)
  .post("/commerce/contracts", ...route39.POST)
  .get("/commerce/opportunities", ...route40.GET)
  .post("/commerce/opportunities", ...route40.POST)
  .get("/commerce/orders", ...route41.GET)
  .post("/commerce/orders", ...route41.POST)
  .get("/commerce/purchases", ...route42.GET)
  .post("/commerce/purchases", ...route42.POST)
  .get("/commerce/quotations", ...route43.GET)
  .post("/commerce/quotations", ...route43.POST)
  .get("/commerce/targets", ...route47.GET)
  .post("/commerce/targets", ...route47.POST)
  .get("/commerce/targets/probabilities", ...route45.GET)
  .post("/commerce/targets/probabilities", ...route45.POST)
  .get("/commerce/targets/snapshots", ...route46.GET)
  .post("/commerce/targets/snapshots", ...route46.POST)
  .get("/commerce/targets/:target/outlook", ...route44.GET)
  .get("/company/account-directory", ...route48.GET)
  .get("/company/account-employee-links", ...route49.GET)
  .post("/company/account-employee-links", ...route49.POST)

const routePart2 = createRouteApp().get("/company/application-requests", ...route58.GET)

const routePart3 = createRouteApp().post("/company/application-requests", ...route58.POST)

const routePart4 = createRouteApp().get("/company/application-requests/admin", ...route55.GET)

const routePart5 = createRouteApp().get("/company/application-requests/inbox", ...route56.GET)

const routePart6 = createRouteApp().get("/company/application-requests/me", ...route57.GET)

const routePart7 = createRouteApp().get(
  "/company/application-requests/workflow-repairs",
  ...route59.GET,
)

const routePart8 = createRouteApp().get(
  "/company/application-requests/:applicationRequest",
  ...route54.GET,
)

const routePart9 = createRouteApp().put(
  "/company/application-requests/:applicationRequest",
  ...route54.PUT,
)

const routePart10 = createRouteApp().delete(
  "/company/application-requests/:applicationRequest",
  ...route54.DELETE,
)

const routePart11 = createRouteApp().post(
  "/company/application-requests/:applicationRequest/approve",
  ...route50.POST,
)

const routePart12 = createRouteApp().post(
  "/company/application-requests/:applicationRequest/reassign-workflow-step",
  ...route51.POST,
)

const routePart13 = createRouteApp().post(
  "/company/application-requests/:applicationRequest/reject",
  ...route52.POST,
)

const routePart14 = createRouteApp().post(
  "/company/application-requests/:applicationRequest/resubmit",
  ...route53.POST,
)

const routePart15 = createRouteApp().get("/company/application-templates", ...route62.GET)

const routePart16 = createRouteApp().post("/company/application-templates", ...route62.POST)

const routePart17 = createRouteApp().get("/company/application-templates/:code", ...route60.GET)

const routePart18 = createRouteApp().put("/company/application-templates/:code", ...route60.PUT)

const routePart19 = createRouteApp().delete(
  "/company/application-templates/:code",
  ...route60.DELETE,
)

const routePart20 = createRouteApp().get(
  "/company/application-templates/:code/workflow",
  ...route61.GET,
)

const routePart21 = createRouteApp().put(
  "/company/application-templates/:code/workflow",
  ...route61.PUT,
)

const routePart22 = createRouteApp().get("/company/approval-delegations", ...route64.GET)

const routePart23 = createRouteApp().post("/company/approval-delegations", ...route64.POST)

const routePart24 = createRouteApp().delete(
  "/company/approval-delegations/:approvalDelegation",
  ...route63.DELETE,
)

const routePart25 = createRouteApp()
  .get("/company/assignment-resource-adoptions", ...route65.GET)
  .post("/company/assignment-resource-adoptions", ...route65.POST)
  .post("/company/audit-event-exports", ...route66.POST)
  .get("/company/audit-events", ...route68.GET)
  .get("/company/audit-events/:eventId", ...route67.GET)
  .post("/company/authority-resolutions", ...route69.POST)
  .post("/company/bootstrap", ...route70.POST)
  .get("/company/capabilities", ...route71.GET)
  .get("/company/changes", ...route72.GET)
  .get("/company/current-profile", ...route73.GET)
  .get("/company/dashboard", ...route75.GET)
  .get("/company/dashboard/management", ...route74.GET)
  .get("/company/definition-resource-adoptions/:commandId", ...route76.GET)
  .get("/company/definitions", ...route77.GET)
  .post("/company/definitions", ...route77.POST)
  .get("/company/employee-directory", ...route79.GET)
  .get("/company/employee-directory/:code", ...route78.GET)
  .put("/company/employee-directory/:code", ...route78.PUT)
  .get("/company/employee-lifecycle/:code/events", ...route80.GET)
  .get("/company/employee-lifecycle/:code/state", ...route81.GET)
  .post("/company/employee-registrations", ...route82.POST)
  .post("/company/employee-resource-adoption-batches", ...route83.POST)
  .get("/company/employee-resource-adoptions", ...route84.GET)
  .post("/company/employee-resource-adoptions", ...route84.POST)
  .get("/company/employees", ...route85.GET)
  .post("/company/employees", ...route85.POST)
  .get("/company/employment-start-corrections", ...route86.GET)
  .post("/company/employment-start-corrections", ...route86.POST)
  .get("/company/employments", ...route87.GET)
  .post("/company/employments", ...route87.POST)
  .post("/company/external-identity-imports", ...route88.POST)
  .get("/company/features", ...route89.GET)
  .get("/company/grade-assignment-history", ...route90.GET)
  .get("/company/grade-award-archives/by-employee/:employeeId", ...route92.GET)
  .get("/company/grade-award-archives/:commandId", ...route91.GET)
  .get("/company/inbox/counts", ...route93.GET)
  .get("/company/legacy-personnel-action-records", ...route94.GET)
  .get("/company/my-direct-reports", ...route95.GET)
  .get("/company/my-organization-units", ...route96.GET)
  .get("/company/my-profile", ...route97.GET)
  .put("/company/my-profile", ...route97.PUT)
  .post("/company/notifications", ...route98.POST)
  .get("/company/officers", ...route99.GET)
  .post("/company/officers", ...route99.POST)
  .post("/company/organization-changes", ...route100.POST)
  .get("/company/organization-profile", ...route101.GET)
  .put("/company/organization-profile", ...route101.PUT)
  .get("/company/organization-resource-adoptions", ...route102.GET)

const routePart26 = createRouteApp()
  .post("/company/organization-resource-adoptions", ...route102.POST)
  .get("/company/organization-snapshots", ...route103.GET)
  .get("/company/organization-tree", ...route104.GET)
  .get("/company/organization-units", ...route107.GET)
  .post("/company/organization-units", ...route107.POST)
  .get("/company/organization-units/:code", ...route106.GET)
  .put("/company/organization-units/:code", ...route106.PUT)
  .delete("/company/organization-units/:code", ...route106.DELETE)
  .get("/company/organization-units/:code/members", ...route105.GET)
  .get("/company/people", ...route108.GET)
  .post("/company/people", ...route108.POST)
  .post("/company/personal-data-erasure-requests", ...route110.POST)
  .post(
    "/company/personal-data-erasure-requests/:personalDataErasureRequest/execute",
    ...route109.POST,
  )
  .get("/company/personnel-action-events", ...route111.GET)
  .post("/company/personnel-action-executions", ...route112.POST)

const routePart27 = createRouteApp().get("/company/personnel-action-requests", ...route113.GET)

const routePart28 = createRouteApp().post("/company/personnel-action-requests", ...route113.POST)

const routePart29 = createRouteApp()
  .get("/company/personnel-actions", ...route114.GET)
  .get("/company/personnel-annotations", ...route115.GET)
  .get("/company/profile", ...route116.GET)
  .post("/company/profile", ...route116.POST)
  .get("/company/reporting-lines/:employeeCode", ...route117.GET)
  .get("/company/resource-history/:type/:resource", ...route118.GET)
  .get("/company/responsibility-resource-adoptions", ...route119.GET)
  .post("/company/responsibility-resource-adoptions", ...route119.POST)
  .get("/company/workforce-connection-completions", ...route121.GET)
  .post("/company/workforce-connection-completions", ...route121.POST)
  .get("/compliance/incident-deadlines", ...route122.GET)
  .get("/compliance/incidents", ...route128.GET)
  .post("/compliance/incidents", ...route128.POST)
  .get("/compliance/incidents/:incident", ...route127.GET)
  .get("/compliance/incidents/:incident/entries", ...route123.GET)
  .post("/compliance/incidents/:incident/entries", ...route123.POST)
  .post("/compliance/incidents/:incident/judgments", ...route124.POST)
  .post("/compliance/incidents/:incident/reminders", ...route125.POST)
  .post("/compliance/incidents/:incident/reports", ...route126.POST)
  .get("/compliance/privacy-notices", ...route129.GET)
  .post("/compliance/privacy-notices", ...route129.POST)
  .get("/compliance/privacy-provisions", ...route130.GET)
  .post("/compliance/privacy-provisions", ...route130.POST)
  .get("/compliance/privacy-requests", ...route135.GET)
  .post("/compliance/privacy-requests", ...route135.POST)
  .get("/compliance/privacy-requests/:privacyRequest/actions", ...route131.GET)
  .post("/compliance/privacy-requests/:privacyRequest/actions", ...route131.POST)
  .post("/compliance/privacy-requests/:privacyRequest/disclosures", ...route132.POST)
  .post("/compliance/privacy-requests/:privacyRequest/erasures", ...route133.POST)
  .get("/compliance/privacy-requests/:privacyRequest/verifications", ...route134.GET)
  .post("/compliance/privacy-requests/:privacyRequest/verifications", ...route134.POST)
  .get("/compliance/whistleblowing-access-events", ...route136.GET)
  .get("/compliance/whistleblowing-designations", ...route137.GET)
  .post("/compliance/whistleblowing-designations", ...route137.POST)
  .post("/compliance/whistleblowing-entries", ...route138.POST)
  .get("/compliance/whistleblowing-exclusions", ...route139.GET)
  .post("/compliance/whistleblowing-exclusions", ...route139.POST)
  .post("/compliance/whistleblowing-follow-ups", ...route140.POST)
  .get("/compliance/whistleblowing-handlers", ...route141.GET)
  .get("/compliance/whistleblowing-notices", ...route142.GET)
  .post("/compliance/whistleblowing-notices", ...route142.POST)
  .get("/compliance/whistleblowing-report-contents", ...route143.GET)
  .post("/compliance/whistleblowing-report-revisions", ...route144.POST)
  .get("/compliance/whistleblowing-reports", ...route145.GET)
  .post("/compliance/whistleblowing-submissions", ...route146.POST)
  .get("/compliance/whistleblowing-summaries", ...route147.GET)
  .get("/external/affiliations", ...route150.GET)
  .post("/external/affiliations", ...route150.POST)

const routePart30 = createRouteApp()
  .get("/external/affiliations/:affiliation/notes", ...route148.GET)
  .post("/external/affiliations/:affiliation/notes", ...route148.POST)
  .get("/external/affiliations/:affiliation/roles", ...route149.GET)
  .post("/external/affiliations/:affiliation/roles", ...route149.POST)
  .get("/external/contacts", ...route151.GET)
  .post("/external/contacts", ...route151.POST)
  .get("/external/counterparties", ...route152.GET)
  .post("/external/counterparties", ...route152.POST)
  .get("/external/organizations", ...route157.GET)
  .post("/external/organizations", ...route157.POST)
  .post("/external/organizations/registrations", ...route156.POST)
  .get("/external/organizations/:organization/chart", ...route153.GET)
  .get("/external/organizations/:organization/departments", ...route154.GET)
  .post("/external/organizations/:organization/departments", ...route154.POST)
  .get("/external/organizations/:organization/notes", ...route155.GET)
  .post("/external/organizations/:organization/notes", ...route155.POST)
  .get("/external/people", ...route160.GET)
  .post("/external/people", ...route160.POST)
  .post("/external/people/registrations", ...route159.POST)
  .get("/external/people/:person/notes", ...route158.GET)
  .post("/external/people/:person/notes", ...route158.POST)
  .get("/goal/objectives", ...route166.GET)
  .post("/goal/objectives", ...route166.POST)
  .get("/goal/objectives/indicators", ...route163.GET)
  .post("/goal/objectives/indicators", ...route163.POST)
  .delete("/goal/objectives/indicators/:indicator", ...route162.DELETE)
  .get("/goal/objectives/measurements", ...route165.GET)
  .post("/goal/objectives/measurements", ...route165.POST)
  .delete("/goal/objectives/measurements/:measurement", ...route164.DELETE)
  .delete("/goal/objectives/:objective", ...route161.DELETE)
  .get("/governance/meetings", ...route171.GET)
  .post("/governance/meetings", ...route171.POST)
  .get("/governance/meetings/:meeting", ...route170.GET)
  .post("/governance/meetings/:meeting/minutes", ...route167.POST)
  .post("/governance/meetings/:meeting/resolutions", ...route168.POST)
  .post("/governance/meetings/:meeting/signatures", ...route169.POST)
  .get("/governance/regulations", ...route175.GET)
  .post("/governance/regulations", ...route175.POST)
  .get("/governance/regulations/effective", ...route174.GET)
  .get("/governance/regulations/:regulation/acknowledgments", ...route172.GET)
  .post("/governance/regulations/:regulation/acknowledgments", ...route172.POST)
  .get("/governance/regulations/:regulation/events", ...route173.GET)
  .post("/governance/regulations/:regulation/events", ...route173.POST)
  .get("/governance/resolution-articles", ...route176.GET)
  .post("/governance/resolution-articles", ...route176.POST)
  .get("/governance/resolution-inspections", ...route177.GET)
  .post("/governance/resolution-inspections", ...route177.POST)
  .get("/governance/shareholder-classes", ...route178.GET)

const routePart31 = createRouteApp()
  .post("/governance/shareholder-classes", ...route178.POST)
  .get("/governance/shareholder-inspections", ...route179.GET)
  .post("/governance/shareholder-inspections", ...route179.POST)
  .get("/governance/shareholder-movements", ...route180.GET)
  .post("/governance/shareholder-movements", ...route180.POST)
  .get("/governance/shareholder-register", ...route181.GET)
  .get("/governance/shareholders", ...route184.GET)
  .post("/governance/shareholders", ...route184.POST)
  .get("/governance/shareholders/:shareholder", ...route183.GET)
  .post("/governance/shareholders/:shareholder/links", ...route182.POST)
  .get("/governance/written-resolutions", ...route187.GET)
  .post("/governance/written-resolutions", ...route187.POST)
  .get("/governance/written-resolutions/:writtenResolution", ...route186.GET)
  .post("/governance/written-resolutions/:writtenResolution/consents", ...route185.POST)
  .get("/knowledge/announcements", ...route191.GET)
  .post("/knowledge/announcements", ...route191.POST)
  .delete("/knowledge/announcements/:announcement", ...route190.DELETE)
  .get("/knowledge/announcements/:announcement/acknowledgments", ...route188.GET)
  .post("/knowledge/announcements/:announcement/acknowledgments", ...route188.POST)
  .post("/knowledge/announcements/:announcement/reminders", ...route189.POST)
  .get("/knowledge/documents", ...route193.GET)
  .post("/knowledge/documents", ...route193.POST)
  .delete("/knowledge/documents/:document", ...route192.DELETE)
  .get("/support/inquiries", ...route199.GET)
  .post("/support/inquiries", ...route199.POST)
  .get("/support/inquiries/disclosure", ...route198.GET)
  .get("/support/inquiries/:inquiry/entries", ...route194.GET)
  .post("/support/inquiries/:inquiry/entries", ...route194.POST)
  .post("/support/inquiries/:inquiry/erasure", ...route195.POST)
  .get("/support/inquiries/:inquiry/harassment", ...route196.GET)
  .post("/support/inquiries/:inquiry/harassment", ...route196.POST)
  .get("/support/inquiries/:inquiry/links", ...route197.GET)
  .post("/support/inquiries/:inquiry/links", ...route197.POST)
  .get("/system/accounts", ...route207.GET)
  .post("/system/accounts", ...route207.POST)
  .get("/system/accounts/:accountId", ...route206.GET)
  .patch("/system/accounts/:accountId", ...route206.PATCH)
  .get("/system/accounts/:accountId/identities", ...route201.GET)
  .post("/system/accounts/:accountId/identities", ...route201.POST)
  .get("/system/accounts/:accountId/identities/:identityId", ...route200.GET)
  .delete("/system/accounts/:accountId/identities/:identityId", ...route200.DELETE)
  .post("/system/accounts/:accountId/passkey-enrollments", ...route202.POST)
  .patch("/system/accounts/:accountId/password-credentials", ...route203.PATCH)
  .get("/system/accounts/:accountId/role-bindings", ...route205.GET)
  .post("/system/accounts/:accountId/role-bindings", ...route205.POST)
  .delete("/system/accounts/:accountId/role-bindings/:bindingId", ...route204.DELETE)
  .post("/system/attachments", ...route212.POST)
  .post("/system/attachments/purge-unlinked", ...route211.POST)

const routePart32 = createRouteApp()
  .get("/system/attachments/:attachmentId", ...route210.GET)
  .get("/system/attachments/:attachmentId/preservations", ...route209.GET)
  .post("/system/attachments/:attachmentId/preservations", ...route209.POST)
  .post("/system/attachments/:attachmentId/preservations/:preservationId/release", ...route208.POST)
  .get("/system/audit-disclosure-policies", ...route213.GET)
  .post("/system/audit-disclosure-policies", ...route213.POST)
  .get("/system/audit-events", ...route215.GET)
  .get("/system/audit-events/:eventId", ...route214.GET)
  .post("/system/auth/password/reset", ...route216.POST)
  .patch("/system/auth/password/reset", ...route216.PATCH)
  .get("/system/batch-jobs", ...route217.GET)
  .post("/system/bootstrap", ...route218.POST)
  .get("/system/connectors", ...route225.GET)
  .post("/system/connectors", ...route225.POST)
  .patch("/system/connectors/:connectorId", ...route224.PATCH)
  .get("/system/dead-letters", ...route227.GET)
  .post("/system/dead-letters/:deadLetterId/requeue", ...route226.POST)
  .get("/system/deliveries", ...route229.GET)
  .post("/system/deliveries", ...route229.POST)
  .patch("/system/deliveries/:deliveryId", ...route228.PATCH)
  .get("/system/health", ...route230.GET)
  .patch("/system/inbox-messages/:messageId", ...route232.PATCH)
  .get("/system/integration-exchanges", ...route235.GET)
  .post("/system/integration-exchanges", ...route235.POST)
  .get("/system/integration-exchanges/:exchangeId", ...route234.GET)
  .patch("/system/integration-exchanges/:exchangeId", ...route234.PATCH)
  .get("/system/integration-exchanges/:exchangeId/reconciliations", ...route233.GET)
  .post("/system/integration-exchanges/:exchangeId/reconciliations", ...route233.POST)
  .post("/system/machine-sessions", ...route236.POST)
  .get("/system/notifications", ...route238.GET)
  .post("/system/notifications", ...route238.POST)
  .patch("/system/notifications", ...route238.PATCH)
  .get("/system/notifications/unread-count", ...route239.GET)
  .get("/system/notifications/:notification", ...route237.GET)
  .patch("/system/notifications/:notification", ...route237.PATCH)
  .delete("/system/notifications/:notification", ...route237.DELETE)
  .post("/system/passkey-recoveries", ...route241.POST)
  .get("/system/permission-definitions", ...route242.GET)
  .get("/system/preserved-records", ...route245.GET)
  .get("/system/preserved-records/:recordId/content", ...route243.GET)
  .get("/system/preserved-records/:recordId/dossier", ...route244.GET)
  .get("/system/principals", ...route249.GET)
  .post("/system/principals", ...route249.POST)
  .get("/system/principals/:principalId", ...route248.GET)
  .patch("/system/principals/:principalId", ...route248.PATCH)
  .get("/system/principals/:principalId/machine-credentials", ...route247.GET)
  .post("/system/principals/:principalId/machine-credentials", ...route247.POST)
  .delete("/system/principals/:principalId/machine-credentials/:credentialId", ...route246.DELETE)

const routePart33 = createRouteApp()
  .get("/system/proposals/:number/versions/:version", ...route250.GET)
  .get("/system/roles", ...route252.GET)
  .post("/system/roles", ...route252.POST)
  .get("/system/roles/:roleId", ...route251.GET)
  .patch("/system/roles/:roleId", ...route251.PATCH)
  .delete("/system/roles/:roleId", ...route251.DELETE)
  .post("/system/step-up-grants", ...route254.POST)
  .get("/talent/development", ...route257.GET)
  .post("/talent/development", ...route257.POST)
  .delete("/talent/development/:development", ...route256.DELETE)
  .get("/talent/meetings", ...route259.GET)
  .post("/talent/meetings", ...route259.POST)
  .delete("/talent/meetings/:meeting", ...route258.DELETE)
  .get("/talent/recognition", ...route261.GET)
  .post("/talent/recognition", ...route261.POST)
  .delete("/talent/recognition/:recognition", ...route260.DELETE)
  .get("/talent/recruitments/applications", ...route262.GET)
  .post("/talent/recruitments/applications", ...route262.POST)
  .get("/talent/recruitments/erasures", ...route263.GET)
  .post("/talent/recruitments/erasures", ...route263.POST)
  .get("/talent/recruitments/postings", ...route264.GET)
  .post("/talent/recruitments/postings", ...route264.POST)
  .get("/talent/responses", ...route266.GET)
  .post("/talent/responses", ...route266.POST)
  .delete("/talent/responses/:response", ...route265.DELETE)
  .get("/talent/reviews/cycles", ...route268.GET)
  .post("/talent/reviews/cycles", ...route268.POST)
  .get("/talent/reviews/cycles/:cycle", ...route267.GET)
  .get("/talent/reviews/sheets", ...route272.GET)
  .post("/talent/reviews/sheets", ...route272.POST)
  .get("/talent/reviews/sheets/:sheet", ...route271.GET)
  .post("/talent/reviews/sheets/:sheet/commands", ...route269.POST)
  .get("/talent/reviews/sheets/:sheet/history", ...route270.GET)
  .get("/talent/surveys", ...route274.GET)
  .post("/talent/surveys", ...route274.POST)
  .delete("/talent/surveys/:survey", ...route273.DELETE)
  .get("/work/plans/phases", ...route277.GET)
  .post("/work/plans/phases", ...route277.POST)
  .delete("/work/plans/phases/:phase", ...route276.DELETE)
  .get("/work/plans/phases/:phase/impact", ...route275.GET)
  .get("/work/plans/reports", ...route279.GET)
  .post("/work/plans/reports", ...route279.POST)
  .delete("/work/plans/reports/:report", ...route278.DELETE)
  .get("/work/projects", ...route281.GET)
  .post("/work/projects", ...route281.POST)
  .delete("/work/projects/:record", ...route280.DELETE)
  .get("/work/routines/definitions", ...route283.GET)
  .post("/work/routines/definitions", ...route283.POST)

const routePart34 = createRouteApp()
  .delete("/work/routines/definitions/:slug", ...route282.DELETE)
  .get("/work/routines/runs", ...route285.GET)
  .post("/work/routines/runs", ...route285.POST)
  .delete("/work/routines/runs/:run", ...route284.DELETE)
  .get("/work/tasks", ...route297.GET)
  .post("/work/tasks", ...route297.POST)
  .get("/work/tasks/:task", ...route296.GET)
  .delete("/work/tasks/:task", ...route296.DELETE)
  .post("/work/tasks/:task/accept", ...route286.POST)
  .post("/work/tasks/:task/approve", ...route287.POST)
  .post("/work/tasks/:task/cancel", ...route288.POST)
  .get("/work/tasks/:task/evidence/:attachmentId", ...route289.GET)
  .post("/work/tasks/:task/handovers", ...route292.POST)
  .post("/work/tasks/:task/handovers/accept", ...route290.POST)
  .post("/work/tasks/:task/handovers/decline", ...route291.POST)
  .get("/work/tasks/:task/history", ...route293.GET)
  .post("/work/tasks/:task/results", ...route294.POST)
  .post("/work/tasks/:task/return", ...route295.POST)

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
  .route("/", routePart33)
  .route("/", routePart34)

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
type ApiClientPart33 = ReturnType<typeof hc<typeof routePart33>>
type ApiClientPart34 = ReturnType<typeof hc<typeof routePart34>>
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
  ApiClientPart32 &
  ApiClientPart33 &
  ApiClientPart34
