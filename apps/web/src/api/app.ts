// このファイルは `pnpm run gen:app` が生成する。手で編集しない。
// ルートを足すときはsrc/routesへ置き、生成器を再実行する。
// middleware・エラーハンドラは手書きの api/app-base.ts が持つ。

import { hc } from "hono/client"
import { createAppBase } from "@/api/app-base"
import { createRouteApp } from "@/api/http/create-route-app"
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
import * as route39 from "@/routes/commerce.activities"
import * as route38 from "@/routes/commerce.activities.$activity"
import * as route40 from "@/routes/commerce.contracts"
import * as route42 from "@/routes/commerce.opportunities"
import * as route41 from "@/routes/commerce.opportunities.$opportunity"
import * as route43 from "@/routes/commerce.orders"
import * as route44 from "@/routes/commerce.purchases"
import * as route45 from "@/routes/commerce.quotations"
import * as route52 from "@/routes/commerce.targets"
import * as route47 from "@/routes/commerce.targets.$target"
import * as route46 from "@/routes/commerce.targets.$target.outlook"
import * as route49 from "@/routes/commerce.targets.probabilities"
import * as route48 from "@/routes/commerce.targets.probabilities.$probability"
import * as route51 from "@/routes/commerce.targets.snapshots"
import * as route50 from "@/routes/commerce.targets.snapshots.$snapshot"
import * as route53 from "@/routes/company.account-directory"
import * as route54 from "@/routes/company.account-employee-links"
import * as route63 from "@/routes/company.application-requests"
import * as route59 from "@/routes/company.application-requests.$applicationRequest"
import * as route55 from "@/routes/company.application-requests.$applicationRequest.approve"
import * as route56 from "@/routes/company.application-requests.$applicationRequest.reassign-workflow-step"
import * as route57 from "@/routes/company.application-requests.$applicationRequest.reject"
import * as route58 from "@/routes/company.application-requests.$applicationRequest.resubmit"
import * as route60 from "@/routes/company.application-requests.admin"
import * as route61 from "@/routes/company.application-requests.inbox"
import * as route62 from "@/routes/company.application-requests.me"
import * as route64 from "@/routes/company.application-requests.workflow-repairs"
import * as route67 from "@/routes/company.application-templates"
import * as route65 from "@/routes/company.application-templates.$code"
import * as route66 from "@/routes/company.application-templates.$code.workflow"
import * as route69 from "@/routes/company.approval-delegations"
import * as route68 from "@/routes/company.approval-delegations.$approvalDelegation"
import * as route70 from "@/routes/company.assignment-resource-adoptions"
import * as route71 from "@/routes/company.audit-event-exports"
import * as route73 from "@/routes/company.audit-events"
import * as route72 from "@/routes/company.audit-events.$eventId"
import * as route74 from "@/routes/company.authority-resolutions"
import * as route75 from "@/routes/company.bootstrap"
import * as route76 from "@/routes/company.capabilities"
import * as route77 from "@/routes/company.changes"
import * as route78 from "@/routes/company.current-profile"
import * as route80 from "@/routes/company.dashboard"
import * as route79 from "@/routes/company.dashboard.management"
import * as route81 from "@/routes/company.definition-resource-adoptions.$commandId"
import * as route82 from "@/routes/company.definitions"
import * as route84 from "@/routes/company.employee-directory"
import * as route83 from "@/routes/company.employee-directory.$code"
import * as route85 from "@/routes/company.employee-lifecycle.$code.events"
import * as route86 from "@/routes/company.employee-lifecycle.$code.state"
import * as route87 from "@/routes/company.employee-registrations"
import * as route88 from "@/routes/company.employee-resource-adoption-batches"
import * as route89 from "@/routes/company.employee-resource-adoptions"
import * as route90 from "@/routes/company.employees"
import * as route91 from "@/routes/company.employment-start-corrections"
import * as route92 from "@/routes/company.employments"
import * as route93 from "@/routes/company.external-identity-imports"
import * as route94 from "@/routes/company.features"
import * as route95 from "@/routes/company.grade-assignment-history"
import * as route96 from "@/routes/company.grade-award-archives.$commandId"
import * as route97 from "@/routes/company.grade-award-archives.by-employee.$employeeId"
import * as route98 from "@/routes/company.inbox.counts"
import * as route99 from "@/routes/company.legacy-personnel-action-records"
import * as route100 from "@/routes/company.my-direct-reports"
import * as route101 from "@/routes/company.my-organization-units"
import * as route102 from "@/routes/company.my-profile"
import * as route103 from "@/routes/company.notifications"
import * as route104 from "@/routes/company.officers"
import * as route105 from "@/routes/company.organization-changes"
import * as route106 from "@/routes/company.organization-profile"
import * as route107 from "@/routes/company.organization-resource-adoptions"
import * as route108 from "@/routes/company.organization-snapshots"
import * as route109 from "@/routes/company.organization-tree"
import * as route112 from "@/routes/company.organization-units"
import * as route111 from "@/routes/company.organization-units.$code"
import * as route110 from "@/routes/company.organization-units.$code.members"
import * as route113 from "@/routes/company.people"
import * as route115 from "@/routes/company.personal-data-erasure-requests"
import * as route114 from "@/routes/company.personal-data-erasure-requests.$personalDataErasureRequest.execute"
import * as route116 from "@/routes/company.personnel-action-events"
import * as route117 from "@/routes/company.personnel-action-executions"
import * as route118 from "@/routes/company.personnel-action-requests"
import * as route119 from "@/routes/company.personnel-actions"
import * as route120 from "@/routes/company.personnel-annotations"
import * as route121 from "@/routes/company.profile"
import * as route122 from "@/routes/company.reporting-lines.$employeeCode"
import * as route123 from "@/routes/company.resource-history.$type.$resource"
import * as route124 from "@/routes/company.responsibility-resource-adoptions"
import * as route126 from "@/routes/company.workforce-connection-completions"
import * as route127 from "@/routes/compliance.incident-deadlines"
import * as route133 from "@/routes/compliance.incidents"
import * as route132 from "@/routes/compliance.incidents.$incident"
import * as route128 from "@/routes/compliance.incidents.$incident.entries"
import * as route129 from "@/routes/compliance.incidents.$incident.judgments"
import * as route130 from "@/routes/compliance.incidents.$incident.reminders"
import * as route131 from "@/routes/compliance.incidents.$incident.reports"
import * as route134 from "@/routes/compliance.privacy-notices"
import * as route135 from "@/routes/compliance.privacy-provisions"
import * as route140 from "@/routes/compliance.privacy-requests"
import * as route136 from "@/routes/compliance.privacy-requests.$privacyRequest.actions"
import * as route137 from "@/routes/compliance.privacy-requests.$privacyRequest.disclosures"
import * as route138 from "@/routes/compliance.privacy-requests.$privacyRequest.erasures"
import * as route139 from "@/routes/compliance.privacy-requests.$privacyRequest.verifications"
import * as route141 from "@/routes/compliance.whistleblowing-access-events"
import * as route142 from "@/routes/compliance.whistleblowing-designations"
import * as route143 from "@/routes/compliance.whistleblowing-entries"
import * as route144 from "@/routes/compliance.whistleblowing-exclusions"
import * as route145 from "@/routes/compliance.whistleblowing-follow-ups"
import * as route146 from "@/routes/compliance.whistleblowing-handlers"
import * as route147 from "@/routes/compliance.whistleblowing-notices"
import * as route148 from "@/routes/compliance.whistleblowing-report-contents"
import * as route149 from "@/routes/compliance.whistleblowing-report-revisions"
import * as route150 from "@/routes/compliance.whistleblowing-reports"
import * as route151 from "@/routes/compliance.whistleblowing-submissions"
import * as route152 from "@/routes/compliance.whistleblowing-summaries"
import * as route158 from "@/routes/external.affiliations"
import * as route157 from "@/routes/external.affiliations.$affiliation"
import * as route154 from "@/routes/external.affiliations.$affiliation.notes"
import * as route153 from "@/routes/external.affiliations.$affiliation.notes.$note"
import * as route156 from "@/routes/external.affiliations.$affiliation.roles"
import * as route155 from "@/routes/external.affiliations.$affiliation.roles.$role"
import * as route160 from "@/routes/external.contacts"
import * as route159 from "@/routes/external.contacts.$contact"
import * as route162 from "@/routes/external.counterparties"
import * as route161 from "@/routes/external.counterparties.$counterparty"
import * as route170 from "@/routes/external.organizations"
import * as route168 from "@/routes/external.organizations.$organization"
import * as route163 from "@/routes/external.organizations.$organization.chart"
import * as route165 from "@/routes/external.organizations.$organization.departments"
import * as route164 from "@/routes/external.organizations.$organization.departments.$department"
import * as route167 from "@/routes/external.organizations.$organization.notes"
import * as route166 from "@/routes/external.organizations.$organization.notes.$note"
import * as route169 from "@/routes/external.organizations.registrations"
import * as route175 from "@/routes/external.people"
import * as route173 from "@/routes/external.people.$person"
import * as route172 from "@/routes/external.people.$person.notes"
import * as route171 from "@/routes/external.people.$person.notes.$note"
import * as route174 from "@/routes/external.people.registrations"
import * as route181 from "@/routes/goal.objectives"
import * as route176 from "@/routes/goal.objectives.$objective"
import * as route178 from "@/routes/goal.objectives.indicators"
import * as route177 from "@/routes/goal.objectives.indicators.$indicator"
import * as route180 from "@/routes/goal.objectives.measurements"
import * as route179 from "@/routes/goal.objectives.measurements.$measurement"
import * as route186 from "@/routes/governance.meetings"
import * as route185 from "@/routes/governance.meetings.$meeting"
import * as route182 from "@/routes/governance.meetings.$meeting.minutes"
import * as route183 from "@/routes/governance.meetings.$meeting.resolutions"
import * as route184 from "@/routes/governance.meetings.$meeting.signatures"
import * as route190 from "@/routes/governance.regulations"
import * as route187 from "@/routes/governance.regulations.$regulation.acknowledgments"
import * as route188 from "@/routes/governance.regulations.$regulation.events"
import * as route189 from "@/routes/governance.regulations.effective"
import * as route191 from "@/routes/governance.resolution-articles"
import * as route192 from "@/routes/governance.resolution-inspections"
import * as route193 from "@/routes/governance.shareholder-classes"
import * as route194 from "@/routes/governance.shareholder-inspections"
import * as route195 from "@/routes/governance.shareholder-movements"
import * as route196 from "@/routes/governance.shareholder-register"
import * as route199 from "@/routes/governance.shareholders"
import * as route198 from "@/routes/governance.shareholders.$shareholder"
import * as route197 from "@/routes/governance.shareholders.$shareholder.links"
import * as route202 from "@/routes/governance.written-resolutions"
import * as route201 from "@/routes/governance.written-resolutions.$writtenResolution"
import * as route200 from "@/routes/governance.written-resolutions.$writtenResolution.consents"
import * as route206 from "@/routes/knowledge.announcements"
import * as route205 from "@/routes/knowledge.announcements.$announcement"
import * as route203 from "@/routes/knowledge.announcements.$announcement.acknowledgments"
import * as route204 from "@/routes/knowledge.announcements.$announcement.reminders"
import * as route208 from "@/routes/knowledge.documents"
import * as route207 from "@/routes/knowledge.documents.$document"
import * as route214 from "@/routes/support.inquiries"
import * as route209 from "@/routes/support.inquiries.$inquiry.entries"
import * as route210 from "@/routes/support.inquiries.$inquiry.erasure"
import * as route211 from "@/routes/support.inquiries.$inquiry.harassment"
import * as route212 from "@/routes/support.inquiries.$inquiry.links"
import * as route213 from "@/routes/support.inquiries.disclosure"
import * as route222 from "@/routes/system.accounts"
import * as route221 from "@/routes/system.accounts.$accountId"
import * as route216 from "@/routes/system.accounts.$accountId.identities"
import * as route215 from "@/routes/system.accounts.$accountId.identities.$identityId"
import * as route217 from "@/routes/system.accounts.$accountId.passkey-enrollments"
import * as route218 from "@/routes/system.accounts.$accountId.password-credentials"
import * as route220 from "@/routes/system.accounts.$accountId.role-bindings"
import * as route219 from "@/routes/system.accounts.$accountId.role-bindings.$bindingId"
import * as route227 from "@/routes/system.attachments"
import * as route225 from "@/routes/system.attachments.$attachmentId"
import * as route224 from "@/routes/system.attachments.$attachmentId.preservations"
import * as route223 from "@/routes/system.attachments.$attachmentId.preservations.$preservationId.release"
import * as route226 from "@/routes/system.attachments.purge-unlinked"
import * as route228 from "@/routes/system.audit-disclosure-policies"
import * as route230 from "@/routes/system.audit-events"
import * as route229 from "@/routes/system.audit-events.$eventId"
import * as route231 from "@/routes/system.auth.password.reset"
import * as route232 from "@/routes/system.batch-jobs"
import * as route233 from "@/routes/system.bootstrap"
import * as route240 from "@/routes/system.connectors"
import * as route239 from "@/routes/system.connectors.$connectorId"
import * as route242 from "@/routes/system.dead-letters"
import * as route241 from "@/routes/system.dead-letters.$deadLetterId.requeue"
import * as route244 from "@/routes/system.deliveries"
import * as route243 from "@/routes/system.deliveries.$deliveryId"
import * as route245 from "@/routes/system.health"
import * as route247 from "@/routes/system.inbox-messages.$messageId"
import * as route250 from "@/routes/system.integration-exchanges"
import * as route249 from "@/routes/system.integration-exchanges.$exchangeId"
import * as route248 from "@/routes/system.integration-exchanges.$exchangeId.reconciliations"
import * as route251 from "@/routes/system.machine-sessions"
import * as route253 from "@/routes/system.notifications"
import * as route252 from "@/routes/system.notifications.$notification"
import * as route254 from "@/routes/system.notifications.unread-count"
import * as route256 from "@/routes/system.passkey-recoveries"
import * as route257 from "@/routes/system.permission-definitions"
import * as route260 from "@/routes/system.preserved-records"
import * as route258 from "@/routes/system.preserved-records.$recordId.content"
import * as route259 from "@/routes/system.preserved-records.$recordId.dossier"
import * as route264 from "@/routes/system.principals"
import * as route263 from "@/routes/system.principals.$principalId"
import * as route262 from "@/routes/system.principals.$principalId.machine-credentials"
import * as route261 from "@/routes/system.principals.$principalId.machine-credentials.$credentialId"
import * as route265 from "@/routes/system.proposals.$number.versions.$version"
import * as route267 from "@/routes/system.roles"
import * as route266 from "@/routes/system.roles.$roleId"
import * as route269 from "@/routes/system.step-up-grants"
import * as route271 from "@/routes/talent.development"
import * as route270 from "@/routes/talent.development.$development"
import * as route273 from "@/routes/talent.meetings"
import * as route272 from "@/routes/talent.meetings.$meeting"
import * as route275 from "@/routes/talent.recognition"
import * as route274 from "@/routes/talent.recognition.$recognition"
import * as route276 from "@/routes/talent.recruitments.applications"
import * as route277 from "@/routes/talent.recruitments.erasures"
import * as route278 from "@/routes/talent.recruitments.postings"
import * as route280 from "@/routes/talent.responses"
import * as route279 from "@/routes/talent.responses.$response"
import * as route282 from "@/routes/talent.reviews.cycles"
import * as route281 from "@/routes/talent.reviews.cycles.$cycle"
import * as route286 from "@/routes/talent.reviews.sheets"
import * as route285 from "@/routes/talent.reviews.sheets.$sheet"
import * as route283 from "@/routes/talent.reviews.sheets.$sheet.commands"
import * as route284 from "@/routes/talent.reviews.sheets.$sheet.history"
import * as route288 from "@/routes/talent.surveys"
import * as route287 from "@/routes/talent.surveys.$survey"
import * as route291 from "@/routes/work.plans.phases"
import * as route290 from "@/routes/work.plans.phases.$phase"
import * as route289 from "@/routes/work.plans.phases.$phase.impact"
import * as route293 from "@/routes/work.plans.reports"
import * as route292 from "@/routes/work.plans.reports.$report"
import * as route295 from "@/routes/work.projects"
import * as route294 from "@/routes/work.projects.$record"
import * as route298 from "@/routes/work.routines.definitions"
import * as route297 from "@/routes/work.routines.definitions.$slug"
import * as route296 from "@/routes/work.routines.definitions.$slug.replacement"
import * as route300 from "@/routes/work.routines.runs"
import * as route299 from "@/routes/work.routines.runs.$run"
import * as route312 from "@/routes/work.tasks"
import * as route311 from "@/routes/work.tasks.$task"
import * as route301 from "@/routes/work.tasks.$task.accept"
import * as route302 from "@/routes/work.tasks.$task.approve"
import * as route303 from "@/routes/work.tasks.$task.cancel"
import * as route304 from "@/routes/work.tasks.$task.evidence.$attachmentId"
import * as route307 from "@/routes/work.tasks.$task.handovers"
import * as route305 from "@/routes/work.tasks.$task.handovers.accept"
import * as route306 from "@/routes/work.tasks.$task.handovers.decline"
import * as route308 from "@/routes/work.tasks.$task.history"
import * as route309 from "@/routes/work.tasks.$task.results"
import * as route310 from "@/routes/work.tasks.$task.return"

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
  .get("/commerce/activities", ...route39.GET)
  .post("/commerce/activities", ...route39.POST)
  .delete("/commerce/activities/:activity", ...route38.DELETE)
  .get("/commerce/contracts", ...route40.GET)
  .post("/commerce/contracts", ...route40.POST)
  .get("/commerce/opportunities", ...route42.GET)
  .post("/commerce/opportunities", ...route42.POST)
  .delete("/commerce/opportunities/:opportunity", ...route41.DELETE)
  .get("/commerce/orders", ...route43.GET)
  .post("/commerce/orders", ...route43.POST)
  .get("/commerce/purchases", ...route44.GET)
  .post("/commerce/purchases", ...route44.POST)
  .get("/commerce/quotations", ...route45.GET)
  .post("/commerce/quotations", ...route45.POST)
  .get("/commerce/targets", ...route52.GET)
  .post("/commerce/targets", ...route52.POST)
  .get("/commerce/targets/probabilities", ...route49.GET)
  .post("/commerce/targets/probabilities", ...route49.POST)
  .delete("/commerce/targets/probabilities/:probability", ...route48.DELETE)
  .get("/commerce/targets/snapshots", ...route51.GET)
  .post("/commerce/targets/snapshots", ...route51.POST)
  .delete("/commerce/targets/snapshots/:snapshot", ...route50.DELETE)
  .delete("/commerce/targets/:target", ...route47.DELETE)
  .get("/commerce/targets/:target/outlook", ...route46.GET)
  .get("/company/account-directory", ...route53.GET)
  .get("/company/account-employee-links", ...route54.GET)
  .post("/company/account-employee-links", ...route54.POST)

const routePart2 = createRouteApp().get("/company/application-requests", ...route63.GET)

const routePart3 = createRouteApp().post("/company/application-requests", ...route63.POST)

const routePart4 = createRouteApp().get("/company/application-requests/admin", ...route60.GET)

const routePart5 = createRouteApp().get("/company/application-requests/inbox", ...route61.GET)

const routePart6 = createRouteApp().get("/company/application-requests/me", ...route62.GET)

const routePart7 = createRouteApp().get(
  "/company/application-requests/workflow-repairs",
  ...route64.GET,
)

const routePart8 = createRouteApp().get(
  "/company/application-requests/:applicationRequest",
  ...route59.GET,
)

const routePart9 = createRouteApp().put(
  "/company/application-requests/:applicationRequest",
  ...route59.PUT,
)

const routePart10 = createRouteApp().delete(
  "/company/application-requests/:applicationRequest",
  ...route59.DELETE,
)

const routePart11 = createRouteApp().post(
  "/company/application-requests/:applicationRequest/approve",
  ...route55.POST,
)

const routePart12 = createRouteApp().post(
  "/company/application-requests/:applicationRequest/reassign-workflow-step",
  ...route56.POST,
)

const routePart13 = createRouteApp().post(
  "/company/application-requests/:applicationRequest/reject",
  ...route57.POST,
)

const routePart14 = createRouteApp().post(
  "/company/application-requests/:applicationRequest/resubmit",
  ...route58.POST,
)

const routePart15 = createRouteApp().get("/company/application-templates", ...route67.GET)

const routePart16 = createRouteApp().post("/company/application-templates", ...route67.POST)

const routePart17 = createRouteApp().get("/company/application-templates/:code", ...route65.GET)

const routePart18 = createRouteApp().put("/company/application-templates/:code", ...route65.PUT)

const routePart19 = createRouteApp().delete(
  "/company/application-templates/:code",
  ...route65.DELETE,
)

const routePart20 = createRouteApp().get(
  "/company/application-templates/:code/workflow",
  ...route66.GET,
)

const routePart21 = createRouteApp().put(
  "/company/application-templates/:code/workflow",
  ...route66.PUT,
)

const routePart22 = createRouteApp().get("/company/approval-delegations", ...route69.GET)

const routePart23 = createRouteApp().post("/company/approval-delegations", ...route69.POST)

const routePart24 = createRouteApp().delete(
  "/company/approval-delegations/:approvalDelegation",
  ...route68.DELETE,
)

const routePart25 = createRouteApp()
  .get("/company/assignment-resource-adoptions", ...route70.GET)
  .post("/company/assignment-resource-adoptions", ...route70.POST)
  .post("/company/audit-event-exports", ...route71.POST)
  .get("/company/audit-events", ...route73.GET)
  .get("/company/audit-events/:eventId", ...route72.GET)
  .post("/company/authority-resolutions", ...route74.POST)
  .post("/company/bootstrap", ...route75.POST)
  .get("/company/capabilities", ...route76.GET)
  .get("/company/changes", ...route77.GET)
  .get("/company/current-profile", ...route78.GET)
  .get("/company/dashboard", ...route80.GET)
  .get("/company/dashboard/management", ...route79.GET)
  .get("/company/definition-resource-adoptions/:commandId", ...route81.GET)
  .get("/company/definitions", ...route82.GET)
  .post("/company/definitions", ...route82.POST)
  .get("/company/employee-directory", ...route84.GET)
  .get("/company/employee-directory/:code", ...route83.GET)
  .put("/company/employee-directory/:code", ...route83.PUT)
  .get("/company/employee-lifecycle/:code/events", ...route85.GET)
  .get("/company/employee-lifecycle/:code/state", ...route86.GET)
  .post("/company/employee-registrations", ...route87.POST)
  .post("/company/employee-resource-adoption-batches", ...route88.POST)
  .get("/company/employee-resource-adoptions", ...route89.GET)
  .post("/company/employee-resource-adoptions", ...route89.POST)
  .get("/company/employees", ...route90.GET)
  .post("/company/employees", ...route90.POST)
  .get("/company/employment-start-corrections", ...route91.GET)
  .post("/company/employment-start-corrections", ...route91.POST)
  .get("/company/employments", ...route92.GET)
  .post("/company/employments", ...route92.POST)
  .post("/company/external-identity-imports", ...route93.POST)
  .get("/company/features", ...route94.GET)
  .get("/company/grade-assignment-history", ...route95.GET)
  .get("/company/grade-award-archives/by-employee/:employeeId", ...route97.GET)
  .get("/company/grade-award-archives/:commandId", ...route96.GET)
  .get("/company/inbox/counts", ...route98.GET)
  .get("/company/legacy-personnel-action-records", ...route99.GET)
  .get("/company/my-direct-reports", ...route100.GET)
  .get("/company/my-organization-units", ...route101.GET)
  .get("/company/my-profile", ...route102.GET)
  .put("/company/my-profile", ...route102.PUT)
  .post("/company/notifications", ...route103.POST)
  .get("/company/officers", ...route104.GET)
  .post("/company/officers", ...route104.POST)
  .post("/company/organization-changes", ...route105.POST)
  .get("/company/organization-profile", ...route106.GET)
  .put("/company/organization-profile", ...route106.PUT)
  .get("/company/organization-resource-adoptions", ...route107.GET)

const routePart26 = createRouteApp()
  .post("/company/organization-resource-adoptions", ...route107.POST)
  .get("/company/organization-snapshots", ...route108.GET)
  .get("/company/organization-tree", ...route109.GET)
  .get("/company/organization-units", ...route112.GET)
  .post("/company/organization-units", ...route112.POST)
  .get("/company/organization-units/:code", ...route111.GET)
  .put("/company/organization-units/:code", ...route111.PUT)
  .delete("/company/organization-units/:code", ...route111.DELETE)
  .get("/company/organization-units/:code/members", ...route110.GET)
  .get("/company/people", ...route113.GET)
  .post("/company/people", ...route113.POST)
  .post("/company/personal-data-erasure-requests", ...route115.POST)
  .post(
    "/company/personal-data-erasure-requests/:personalDataErasureRequest/execute",
    ...route114.POST,
  )
  .get("/company/personnel-action-events", ...route116.GET)
  .post("/company/personnel-action-executions", ...route117.POST)

const routePart27 = createRouteApp().get("/company/personnel-action-requests", ...route118.GET)

const routePart28 = createRouteApp().post("/company/personnel-action-requests", ...route118.POST)

const routePart29 = createRouteApp()
  .get("/company/personnel-actions", ...route119.GET)
  .get("/company/personnel-annotations", ...route120.GET)
  .get("/company/profile", ...route121.GET)
  .post("/company/profile", ...route121.POST)
  .get("/company/reporting-lines/:employeeCode", ...route122.GET)
  .get("/company/resource-history/:type/:resource", ...route123.GET)
  .get("/company/responsibility-resource-adoptions", ...route124.GET)
  .post("/company/responsibility-resource-adoptions", ...route124.POST)
  .get("/company/workforce-connection-completions", ...route126.GET)
  .post("/company/workforce-connection-completions", ...route126.POST)
  .get("/compliance/incident-deadlines", ...route127.GET)
  .get("/compliance/incidents", ...route133.GET)
  .post("/compliance/incidents", ...route133.POST)
  .get("/compliance/incidents/:incident", ...route132.GET)
  .get("/compliance/incidents/:incident/entries", ...route128.GET)
  .post("/compliance/incidents/:incident/entries", ...route128.POST)
  .post("/compliance/incidents/:incident/judgments", ...route129.POST)
  .post("/compliance/incidents/:incident/reminders", ...route130.POST)
  .post("/compliance/incidents/:incident/reports", ...route131.POST)
  .get("/compliance/privacy-notices", ...route134.GET)
  .post("/compliance/privacy-notices", ...route134.POST)
  .get("/compliance/privacy-provisions", ...route135.GET)
  .post("/compliance/privacy-provisions", ...route135.POST)
  .get("/compliance/privacy-requests", ...route140.GET)
  .post("/compliance/privacy-requests", ...route140.POST)
  .get("/compliance/privacy-requests/:privacyRequest/actions", ...route136.GET)
  .post("/compliance/privacy-requests/:privacyRequest/actions", ...route136.POST)
  .post("/compliance/privacy-requests/:privacyRequest/disclosures", ...route137.POST)
  .post("/compliance/privacy-requests/:privacyRequest/erasures", ...route138.POST)
  .get("/compliance/privacy-requests/:privacyRequest/verifications", ...route139.GET)
  .post("/compliance/privacy-requests/:privacyRequest/verifications", ...route139.POST)
  .get("/compliance/whistleblowing-access-events", ...route141.GET)
  .get("/compliance/whistleblowing-designations", ...route142.GET)
  .post("/compliance/whistleblowing-designations", ...route142.POST)
  .post("/compliance/whistleblowing-entries", ...route143.POST)
  .get("/compliance/whistleblowing-exclusions", ...route144.GET)
  .post("/compliance/whistleblowing-exclusions", ...route144.POST)
  .post("/compliance/whistleblowing-follow-ups", ...route145.POST)
  .get("/compliance/whistleblowing-handlers", ...route146.GET)
  .get("/compliance/whistleblowing-notices", ...route147.GET)
  .post("/compliance/whistleblowing-notices", ...route147.POST)
  .get("/compliance/whistleblowing-report-contents", ...route148.GET)
  .post("/compliance/whistleblowing-report-revisions", ...route149.POST)
  .get("/compliance/whistleblowing-reports", ...route150.GET)
  .post("/compliance/whistleblowing-submissions", ...route151.POST)
  .get("/compliance/whistleblowing-summaries", ...route152.GET)
  .get("/external/affiliations", ...route158.GET)
  .post("/external/affiliations", ...route158.POST)

const routePart30 = createRouteApp()
  .delete("/external/affiliations/:affiliation", ...route157.DELETE)
  .get("/external/affiliations/:affiliation/notes", ...route154.GET)
  .post("/external/affiliations/:affiliation/notes", ...route154.POST)
  .delete("/external/affiliations/:affiliation/notes/:note", ...route153.DELETE)
  .get("/external/affiliations/:affiliation/roles", ...route156.GET)
  .post("/external/affiliations/:affiliation/roles", ...route156.POST)
  .delete("/external/affiliations/:affiliation/roles/:role", ...route155.DELETE)
  .get("/external/contacts", ...route160.GET)
  .post("/external/contacts", ...route160.POST)
  .delete("/external/contacts/:contact", ...route159.DELETE)
  .get("/external/counterparties", ...route162.GET)
  .post("/external/counterparties", ...route162.POST)
  .delete("/external/counterparties/:counterparty", ...route161.DELETE)
  .get("/external/organizations", ...route170.GET)
  .post("/external/organizations", ...route170.POST)
  .post("/external/organizations/registrations", ...route169.POST)
  .delete("/external/organizations/:organization", ...route168.DELETE)
  .get("/external/organizations/:organization/chart", ...route163.GET)
  .get("/external/organizations/:organization/departments", ...route165.GET)
  .post("/external/organizations/:organization/departments", ...route165.POST)
  .delete("/external/organizations/:organization/departments/:department", ...route164.DELETE)
  .get("/external/organizations/:organization/notes", ...route167.GET)
  .post("/external/organizations/:organization/notes", ...route167.POST)
  .delete("/external/organizations/:organization/notes/:note", ...route166.DELETE)
  .get("/external/people", ...route175.GET)
  .post("/external/people", ...route175.POST)
  .post("/external/people/registrations", ...route174.POST)
  .delete("/external/people/:person", ...route173.DELETE)
  .get("/external/people/:person/notes", ...route172.GET)
  .post("/external/people/:person/notes", ...route172.POST)
  .delete("/external/people/:person/notes/:note", ...route171.DELETE)
  .get("/goal/objectives", ...route181.GET)
  .post("/goal/objectives", ...route181.POST)
  .get("/goal/objectives/indicators", ...route178.GET)
  .post("/goal/objectives/indicators", ...route178.POST)
  .delete("/goal/objectives/indicators/:indicator", ...route177.DELETE)
  .get("/goal/objectives/measurements", ...route180.GET)
  .post("/goal/objectives/measurements", ...route180.POST)
  .delete("/goal/objectives/measurements/:measurement", ...route179.DELETE)
  .delete("/goal/objectives/:objective", ...route176.DELETE)
  .get("/governance/meetings", ...route186.GET)
  .post("/governance/meetings", ...route186.POST)
  .get("/governance/meetings/:meeting", ...route185.GET)
  .post("/governance/meetings/:meeting/minutes", ...route182.POST)
  .post("/governance/meetings/:meeting/resolutions", ...route183.POST)
  .post("/governance/meetings/:meeting/signatures", ...route184.POST)
  .get("/governance/regulations", ...route190.GET)
  .post("/governance/regulations", ...route190.POST)

const routePart31 = createRouteApp()
  .get("/governance/regulations/effective", ...route189.GET)
  .get("/governance/regulations/:regulation/acknowledgments", ...route187.GET)
  .post("/governance/regulations/:regulation/acknowledgments", ...route187.POST)
  .get("/governance/regulations/:regulation/events", ...route188.GET)
  .post("/governance/regulations/:regulation/events", ...route188.POST)
  .get("/governance/resolution-articles", ...route191.GET)
  .post("/governance/resolution-articles", ...route191.POST)
  .get("/governance/resolution-inspections", ...route192.GET)
  .post("/governance/resolution-inspections", ...route192.POST)
  .get("/governance/shareholder-classes", ...route193.GET)
  .post("/governance/shareholder-classes", ...route193.POST)
  .get("/governance/shareholder-inspections", ...route194.GET)
  .post("/governance/shareholder-inspections", ...route194.POST)
  .get("/governance/shareholder-movements", ...route195.GET)
  .post("/governance/shareholder-movements", ...route195.POST)
  .get("/governance/shareholder-register", ...route196.GET)
  .get("/governance/shareholders", ...route199.GET)
  .post("/governance/shareholders", ...route199.POST)
  .get("/governance/shareholders/:shareholder", ...route198.GET)
  .post("/governance/shareholders/:shareholder/links", ...route197.POST)
  .get("/governance/written-resolutions", ...route202.GET)
  .post("/governance/written-resolutions", ...route202.POST)
  .get("/governance/written-resolutions/:writtenResolution", ...route201.GET)
  .post("/governance/written-resolutions/:writtenResolution/consents", ...route200.POST)
  .get("/knowledge/announcements", ...route206.GET)
  .post("/knowledge/announcements", ...route206.POST)
  .delete("/knowledge/announcements/:announcement", ...route205.DELETE)
  .get("/knowledge/announcements/:announcement/acknowledgments", ...route203.GET)
  .post("/knowledge/announcements/:announcement/acknowledgments", ...route203.POST)
  .post("/knowledge/announcements/:announcement/reminders", ...route204.POST)
  .get("/knowledge/documents", ...route208.GET)
  .post("/knowledge/documents", ...route208.POST)
  .delete("/knowledge/documents/:document", ...route207.DELETE)
  .get("/support/inquiries", ...route214.GET)
  .post("/support/inquiries", ...route214.POST)
  .get("/support/inquiries/disclosure", ...route213.GET)
  .get("/support/inquiries/:inquiry/entries", ...route209.GET)
  .post("/support/inquiries/:inquiry/entries", ...route209.POST)
  .post("/support/inquiries/:inquiry/erasure", ...route210.POST)
  .get("/support/inquiries/:inquiry/harassment", ...route211.GET)
  .post("/support/inquiries/:inquiry/harassment", ...route211.POST)
  .get("/support/inquiries/:inquiry/links", ...route212.GET)
  .post("/support/inquiries/:inquiry/links", ...route212.POST)
  .get("/system/accounts", ...route222.GET)
  .post("/system/accounts", ...route222.POST)
  .get("/system/accounts/:accountId", ...route221.GET)
  .patch("/system/accounts/:accountId", ...route221.PATCH)
  .get("/system/accounts/:accountId/identities", ...route216.GET)

const routePart32 = createRouteApp()
  .post("/system/accounts/:accountId/identities", ...route216.POST)
  .get("/system/accounts/:accountId/identities/:identityId", ...route215.GET)
  .delete("/system/accounts/:accountId/identities/:identityId", ...route215.DELETE)
  .post("/system/accounts/:accountId/passkey-enrollments", ...route217.POST)
  .patch("/system/accounts/:accountId/password-credentials", ...route218.PATCH)
  .get("/system/accounts/:accountId/role-bindings", ...route220.GET)
  .post("/system/accounts/:accountId/role-bindings", ...route220.POST)
  .delete("/system/accounts/:accountId/role-bindings/:bindingId", ...route219.DELETE)
  .post("/system/attachments", ...route227.POST)
  .post("/system/attachments/purge-unlinked", ...route226.POST)
  .get("/system/attachments/:attachmentId", ...route225.GET)
  .get("/system/attachments/:attachmentId/preservations", ...route224.GET)
  .post("/system/attachments/:attachmentId/preservations", ...route224.POST)
  .post("/system/attachments/:attachmentId/preservations/:preservationId/release", ...route223.POST)
  .get("/system/audit-disclosure-policies", ...route228.GET)
  .post("/system/audit-disclosure-policies", ...route228.POST)
  .get("/system/audit-events", ...route230.GET)
  .get("/system/audit-events/:eventId", ...route229.GET)
  .post("/system/auth/password/reset", ...route231.POST)
  .patch("/system/auth/password/reset", ...route231.PATCH)
  .get("/system/batch-jobs", ...route232.GET)
  .post("/system/bootstrap", ...route233.POST)
  .get("/system/connectors", ...route240.GET)
  .post("/system/connectors", ...route240.POST)
  .patch("/system/connectors/:connectorId", ...route239.PATCH)
  .get("/system/dead-letters", ...route242.GET)
  .post("/system/dead-letters/:deadLetterId/requeue", ...route241.POST)
  .get("/system/deliveries", ...route244.GET)
  .post("/system/deliveries", ...route244.POST)
  .patch("/system/deliveries/:deliveryId", ...route243.PATCH)
  .get("/system/health", ...route245.GET)
  .patch("/system/inbox-messages/:messageId", ...route247.PATCH)
  .get("/system/integration-exchanges", ...route250.GET)
  .post("/system/integration-exchanges", ...route250.POST)
  .get("/system/integration-exchanges/:exchangeId", ...route249.GET)
  .patch("/system/integration-exchanges/:exchangeId", ...route249.PATCH)
  .get("/system/integration-exchanges/:exchangeId/reconciliations", ...route248.GET)
  .post("/system/integration-exchanges/:exchangeId/reconciliations", ...route248.POST)
  .post("/system/machine-sessions", ...route251.POST)
  .get("/system/notifications", ...route253.GET)
  .post("/system/notifications", ...route253.POST)
  .patch("/system/notifications", ...route253.PATCH)
  .get("/system/notifications/unread-count", ...route254.GET)
  .get("/system/notifications/:notification", ...route252.GET)
  .patch("/system/notifications/:notification", ...route252.PATCH)
  .delete("/system/notifications/:notification", ...route252.DELETE)
  .post("/system/passkey-recoveries", ...route256.POST)
  .get("/system/permission-definitions", ...route257.GET)

const routePart33 = createRouteApp()
  .get("/system/preserved-records", ...route260.GET)
  .get("/system/preserved-records/:recordId/content", ...route258.GET)
  .get("/system/preserved-records/:recordId/dossier", ...route259.GET)
  .get("/system/principals", ...route264.GET)
  .post("/system/principals", ...route264.POST)
  .get("/system/principals/:principalId", ...route263.GET)
  .patch("/system/principals/:principalId", ...route263.PATCH)
  .get("/system/principals/:principalId/machine-credentials", ...route262.GET)
  .post("/system/principals/:principalId/machine-credentials", ...route262.POST)
  .delete("/system/principals/:principalId/machine-credentials/:credentialId", ...route261.DELETE)
  .get("/system/proposals/:number/versions/:version", ...route265.GET)
  .get("/system/roles", ...route267.GET)
  .post("/system/roles", ...route267.POST)
  .get("/system/roles/:roleId", ...route266.GET)
  .patch("/system/roles/:roleId", ...route266.PATCH)
  .delete("/system/roles/:roleId", ...route266.DELETE)
  .post("/system/step-up-grants", ...route269.POST)
  .get("/talent/development", ...route271.GET)
  .post("/talent/development", ...route271.POST)
  .delete("/talent/development/:development", ...route270.DELETE)
  .get("/talent/meetings", ...route273.GET)
  .post("/talent/meetings", ...route273.POST)
  .delete("/talent/meetings/:meeting", ...route272.DELETE)
  .get("/talent/recognition", ...route275.GET)
  .post("/talent/recognition", ...route275.POST)
  .delete("/talent/recognition/:recognition", ...route274.DELETE)
  .get("/talent/recruitments/applications", ...route276.GET)
  .post("/talent/recruitments/applications", ...route276.POST)
  .get("/talent/recruitments/erasures", ...route277.GET)
  .post("/talent/recruitments/erasures", ...route277.POST)
  .get("/talent/recruitments/postings", ...route278.GET)
  .post("/talent/recruitments/postings", ...route278.POST)
  .get("/talent/responses", ...route280.GET)
  .post("/talent/responses", ...route280.POST)
  .delete("/talent/responses/:response", ...route279.DELETE)
  .get("/talent/reviews/cycles", ...route282.GET)
  .post("/talent/reviews/cycles", ...route282.POST)
  .get("/talent/reviews/cycles/:cycle", ...route281.GET)
  .get("/talent/reviews/sheets", ...route286.GET)
  .post("/talent/reviews/sheets", ...route286.POST)
  .get("/talent/reviews/sheets/:sheet", ...route285.GET)
  .post("/talent/reviews/sheets/:sheet/commands", ...route283.POST)
  .get("/talent/reviews/sheets/:sheet/history", ...route284.GET)
  .get("/talent/surveys", ...route288.GET)
  .post("/talent/surveys", ...route288.POST)
  .delete("/talent/surveys/:survey", ...route287.DELETE)
  .get("/work/plans/phases", ...route291.GET)
  .post("/work/plans/phases", ...route291.POST)

const routePart34 = createRouteApp()
  .delete("/work/plans/phases/:phase", ...route290.DELETE)
  .get("/work/plans/phases/:phase/impact", ...route289.GET)
  .get("/work/plans/reports", ...route293.GET)
  .post("/work/plans/reports", ...route293.POST)
  .delete("/work/plans/reports/:report", ...route292.DELETE)
  .get("/work/projects", ...route295.GET)
  .post("/work/projects", ...route295.POST)
  .delete("/work/projects/:record", ...route294.DELETE)
  .get("/work/routines/definitions", ...route298.GET)
  .post("/work/routines/definitions", ...route298.POST)
  .delete("/work/routines/definitions/:slug", ...route297.DELETE)
  .post("/work/routines/definitions/:slug/replacement", ...route296.POST)
  .get("/work/routines/runs", ...route300.GET)
  .post("/work/routines/runs", ...route300.POST)
  .delete("/work/routines/runs/:run", ...route299.DELETE)
  .get("/work/tasks", ...route312.GET)
  .post("/work/tasks", ...route312.POST)
  .get("/work/tasks/:task", ...route311.GET)
  .delete("/work/tasks/:task", ...route311.DELETE)
  .post("/work/tasks/:task/accept", ...route301.POST)
  .post("/work/tasks/:task/approve", ...route302.POST)
  .post("/work/tasks/:task/cancel", ...route303.POST)
  .get("/work/tasks/:task/evidence/:attachmentId", ...route304.GET)
  .post("/work/tasks/:task/handovers", ...route307.POST)
  .post("/work/tasks/:task/handovers/accept", ...route305.POST)
  .post("/work/tasks/:task/handovers/decline", ...route306.POST)
  .get("/work/tasks/:task/history", ...route308.GET)
  .post("/work/tasks/:task/results", ...route309.POST)
  .post("/work/tasks/:task/return", ...route310.POST)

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
