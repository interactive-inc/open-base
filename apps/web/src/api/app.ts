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
import * as route34 from "@/routes/asset.vehicles"
import * as route33 from "@/routes/asset.vehicles.$vehicle"
import * as route35 from "@/routes/attendance.leave"
import * as route36 from "@/routes/attendance.schedules"
import * as route37 from "@/routes/attendance.shifts"
import * as route39 from "@/routes/catalog.offerings"
import * as route38 from "@/routes/catalog.offerings.$offering"
import * as route41 from "@/routes/commerce.activities"
import * as route40 from "@/routes/commerce.activities.$activity"
import * as route42 from "@/routes/commerce.contracts"
import * as route44 from "@/routes/commerce.inventory.items"
import * as route43 from "@/routes/commerce.inventory.items.$item"
import * as route46 from "@/routes/commerce.inventory.locations"
import * as route45 from "@/routes/commerce.inventory.locations.$location"
import * as route47 from "@/routes/commerce.inventory.movements"
import * as route48 from "@/routes/commerce.inventory.on-hand"
import * as route49 from "@/routes/commerce.inventory.stocktakes"
import * as route50 from "@/routes/commerce.inventory.valuation"
import * as route52 from "@/routes/commerce.opportunities"
import * as route51 from "@/routes/commerce.opportunities.$opportunity"
import * as route53 from "@/routes/commerce.orders"
import * as route54 from "@/routes/commerce.purchases"
import * as route55 from "@/routes/commerce.quotations"
import * as route62 from "@/routes/commerce.targets"
import * as route57 from "@/routes/commerce.targets.$target"
import * as route56 from "@/routes/commerce.targets.$target.outlook"
import * as route59 from "@/routes/commerce.targets.probabilities"
import * as route58 from "@/routes/commerce.targets.probabilities.$probability"
import * as route61 from "@/routes/commerce.targets.snapshots"
import * as route60 from "@/routes/commerce.targets.snapshots.$snapshot"
import * as route63 from "@/routes/company.account-directory"
import * as route64 from "@/routes/company.account-employee-links"
import * as route73 from "@/routes/company.application-requests"
import * as route69 from "@/routes/company.application-requests.$applicationRequest"
import * as route65 from "@/routes/company.application-requests.$applicationRequest.approve"
import * as route66 from "@/routes/company.application-requests.$applicationRequest.reassign-workflow-step"
import * as route67 from "@/routes/company.application-requests.$applicationRequest.reject"
import * as route68 from "@/routes/company.application-requests.$applicationRequest.resubmit"
import * as route70 from "@/routes/company.application-requests.admin"
import * as route71 from "@/routes/company.application-requests.inbox"
import * as route72 from "@/routes/company.application-requests.me"
import * as route74 from "@/routes/company.application-requests.workflow-repairs"
import * as route77 from "@/routes/company.application-templates"
import * as route75 from "@/routes/company.application-templates.$code"
import * as route76 from "@/routes/company.application-templates.$code.workflow"
import * as route79 from "@/routes/company.approval-delegations"
import * as route78 from "@/routes/company.approval-delegations.$approvalDelegation"
import * as route80 from "@/routes/company.assignment-resource-adoptions"
import * as route81 from "@/routes/company.audit-event-exports"
import * as route83 from "@/routes/company.audit-events"
import * as route82 from "@/routes/company.audit-events.$eventId"
import * as route84 from "@/routes/company.authority-resolutions"
import * as route85 from "@/routes/company.bootstrap"
import * as route86 from "@/routes/company.capabilities"
import * as route87 from "@/routes/company.changes"
import * as route88 from "@/routes/company.current-profile"
import * as route90 from "@/routes/company.dashboard"
import * as route89 from "@/routes/company.dashboard.management"
import * as route91 from "@/routes/company.definition-resource-adoptions.$commandId"
import * as route92 from "@/routes/company.definitions"
import * as route94 from "@/routes/company.employee-directory"
import * as route93 from "@/routes/company.employee-directory.$code"
import * as route95 from "@/routes/company.employee-lifecycle.$code.events"
import * as route96 from "@/routes/company.employee-lifecycle.$code.state"
import * as route97 from "@/routes/company.employee-registrations"
import * as route98 from "@/routes/company.employee-resource-adoption-batches"
import * as route99 from "@/routes/company.employee-resource-adoptions"
import * as route100 from "@/routes/company.employees"
import * as route101 from "@/routes/company.employment-start-corrections"
import * as route102 from "@/routes/company.employments"
import * as route103 from "@/routes/company.external-identity-imports"
import * as route104 from "@/routes/company.features"
import * as route105 from "@/routes/company.grade-assignment-history"
import * as route106 from "@/routes/company.grade-award-archives.$commandId"
import * as route107 from "@/routes/company.grade-award-archives.by-employee.$employeeId"
import * as route108 from "@/routes/company.inbox.counts"
import * as route109 from "@/routes/company.legacy-personnel-action-records"
import * as route110 from "@/routes/company.my-direct-reports"
import * as route111 from "@/routes/company.my-organization-units"
import * as route112 from "@/routes/company.my-profile"
import * as route113 from "@/routes/company.notifications"
import * as route114 from "@/routes/company.officers"
import * as route115 from "@/routes/company.organization-changes"
import * as route116 from "@/routes/company.organization-profile"
import * as route117 from "@/routes/company.organization-resource-adoptions"
import * as route118 from "@/routes/company.organization-snapshots"
import * as route119 from "@/routes/company.organization-tree"
import * as route122 from "@/routes/company.organization-units"
import * as route121 from "@/routes/company.organization-units.$code"
import * as route120 from "@/routes/company.organization-units.$code.members"
import * as route123 from "@/routes/company.people"
import * as route125 from "@/routes/company.personal-data-erasure-requests"
import * as route124 from "@/routes/company.personal-data-erasure-requests.$personalDataErasureRequest.execute"
import * as route126 from "@/routes/company.personnel-action-events"
import * as route127 from "@/routes/company.personnel-action-executions"
import * as route128 from "@/routes/company.personnel-action-requests"
import * as route129 from "@/routes/company.personnel-actions"
import * as route130 from "@/routes/company.personnel-annotations"
import * as route131 from "@/routes/company.profile"
import * as route132 from "@/routes/company.reporting-lines.$employeeCode"
import * as route133 from "@/routes/company.resource-history.$type.$resource"
import * as route134 from "@/routes/company.responsibility-resource-adoptions"
import * as route136 from "@/routes/company.workforce-connection-completions"
import * as route137 from "@/routes/compliance.incident-deadlines"
import * as route143 from "@/routes/compliance.incidents"
import * as route142 from "@/routes/compliance.incidents.$incident"
import * as route138 from "@/routes/compliance.incidents.$incident.entries"
import * as route139 from "@/routes/compliance.incidents.$incident.judgments"
import * as route140 from "@/routes/compliance.incidents.$incident.reminders"
import * as route141 from "@/routes/compliance.incidents.$incident.reports"
import * as route144 from "@/routes/compliance.privacy-notices"
import * as route145 from "@/routes/compliance.privacy-provisions"
import * as route150 from "@/routes/compliance.privacy-requests"
import * as route146 from "@/routes/compliance.privacy-requests.$privacyRequest.actions"
import * as route147 from "@/routes/compliance.privacy-requests.$privacyRequest.disclosures"
import * as route148 from "@/routes/compliance.privacy-requests.$privacyRequest.erasures"
import * as route149 from "@/routes/compliance.privacy-requests.$privacyRequest.verifications"
import * as route151 from "@/routes/compliance.whistleblowing-access-events"
import * as route152 from "@/routes/compliance.whistleblowing-designations"
import * as route153 from "@/routes/compliance.whistleblowing-entries"
import * as route154 from "@/routes/compliance.whistleblowing-exclusions"
import * as route155 from "@/routes/compliance.whistleblowing-follow-ups"
import * as route156 from "@/routes/compliance.whistleblowing-handlers"
import * as route157 from "@/routes/compliance.whistleblowing-notices"
import * as route158 from "@/routes/compliance.whistleblowing-report-contents"
import * as route159 from "@/routes/compliance.whistleblowing-report-revisions"
import * as route160 from "@/routes/compliance.whistleblowing-reports"
import * as route161 from "@/routes/compliance.whistleblowing-submissions"
import * as route162 from "@/routes/compliance.whistleblowing-summaries"
import * as route168 from "@/routes/external.affiliations"
import * as route167 from "@/routes/external.affiliations.$affiliation"
import * as route164 from "@/routes/external.affiliations.$affiliation.notes"
import * as route163 from "@/routes/external.affiliations.$affiliation.notes.$note"
import * as route166 from "@/routes/external.affiliations.$affiliation.roles"
import * as route165 from "@/routes/external.affiliations.$affiliation.roles.$role"
import * as route170 from "@/routes/external.contacts"
import * as route169 from "@/routes/external.contacts.$contact"
import * as route172 from "@/routes/external.counterparties"
import * as route171 from "@/routes/external.counterparties.$counterparty"
import * as route180 from "@/routes/external.organizations"
import * as route178 from "@/routes/external.organizations.$organization"
import * as route173 from "@/routes/external.organizations.$organization.chart"
import * as route175 from "@/routes/external.organizations.$organization.departments"
import * as route174 from "@/routes/external.organizations.$organization.departments.$department"
import * as route177 from "@/routes/external.organizations.$organization.notes"
import * as route176 from "@/routes/external.organizations.$organization.notes.$note"
import * as route179 from "@/routes/external.organizations.registrations"
import * as route185 from "@/routes/external.people"
import * as route183 from "@/routes/external.people.$person"
import * as route182 from "@/routes/external.people.$person.notes"
import * as route181 from "@/routes/external.people.$person.notes.$note"
import * as route184 from "@/routes/external.people.registrations"
import * as route191 from "@/routes/goal.objectives"
import * as route186 from "@/routes/goal.objectives.$objective"
import * as route188 from "@/routes/goal.objectives.indicators"
import * as route187 from "@/routes/goal.objectives.indicators.$indicator"
import * as route190 from "@/routes/goal.objectives.measurements"
import * as route189 from "@/routes/goal.objectives.measurements.$measurement"
import * as route196 from "@/routes/governance.meetings"
import * as route195 from "@/routes/governance.meetings.$meeting"
import * as route192 from "@/routes/governance.meetings.$meeting.minutes"
import * as route193 from "@/routes/governance.meetings.$meeting.resolutions"
import * as route194 from "@/routes/governance.meetings.$meeting.signatures"
import * as route200 from "@/routes/governance.regulations"
import * as route197 from "@/routes/governance.regulations.$regulation.acknowledgments"
import * as route198 from "@/routes/governance.regulations.$regulation.events"
import * as route199 from "@/routes/governance.regulations.effective"
import * as route201 from "@/routes/governance.resolution-articles"
import * as route202 from "@/routes/governance.resolution-inspections"
import * as route203 from "@/routes/governance.shareholder-classes"
import * as route204 from "@/routes/governance.shareholder-inspections"
import * as route205 from "@/routes/governance.shareholder-movements"
import * as route206 from "@/routes/governance.shareholder-register"
import * as route209 from "@/routes/governance.shareholders"
import * as route208 from "@/routes/governance.shareholders.$shareholder"
import * as route207 from "@/routes/governance.shareholders.$shareholder.links"
import * as route212 from "@/routes/governance.written-resolutions"
import * as route211 from "@/routes/governance.written-resolutions.$writtenResolution"
import * as route210 from "@/routes/governance.written-resolutions.$writtenResolution.consents"
import * as route216 from "@/routes/knowledge.announcements"
import * as route215 from "@/routes/knowledge.announcements.$announcement"
import * as route213 from "@/routes/knowledge.announcements.$announcement.acknowledgments"
import * as route214 from "@/routes/knowledge.announcements.$announcement.reminders"
import * as route218 from "@/routes/knowledge.documents"
import * as route217 from "@/routes/knowledge.documents.$document"
import * as route220 from "@/routes/safety.accidents"
import * as route219 from "@/routes/safety.accidents.reports"
import * as route222 from "@/routes/safety.committees"
import * as route221 from "@/routes/safety.committees.meetings"
import * as route223 from "@/routes/safety.driving.alcohol-checks"
import * as route224 from "@/routes/safety.driving.detectors"
import * as route225 from "@/routes/safety.driving.logs"
import * as route226 from "@/routes/safety.driving.maintenances"
import * as route227 from "@/routes/safety.driving.managers"
import * as route228 from "@/routes/safety.health.access-events"
import * as route229 from "@/routes/safety.health.designations"
import * as route231 from "@/routes/safety.health.records"
import * as route230 from "@/routes/safety.health.records.$record"
import * as route237 from "@/routes/support.inquiries"
import * as route232 from "@/routes/support.inquiries.$inquiry.entries"
import * as route233 from "@/routes/support.inquiries.$inquiry.erasure"
import * as route234 from "@/routes/support.inquiries.$inquiry.harassment"
import * as route235 from "@/routes/support.inquiries.$inquiry.links"
import * as route236 from "@/routes/support.inquiries.disclosure"
import * as route245 from "@/routes/system.accounts"
import * as route244 from "@/routes/system.accounts.$accountId"
import * as route239 from "@/routes/system.accounts.$accountId.identities"
import * as route238 from "@/routes/system.accounts.$accountId.identities.$identityId"
import * as route240 from "@/routes/system.accounts.$accountId.passkey-enrollments"
import * as route241 from "@/routes/system.accounts.$accountId.password-credentials"
import * as route243 from "@/routes/system.accounts.$accountId.role-bindings"
import * as route242 from "@/routes/system.accounts.$accountId.role-bindings.$bindingId"
import * as route250 from "@/routes/system.attachments"
import * as route248 from "@/routes/system.attachments.$attachmentId"
import * as route247 from "@/routes/system.attachments.$attachmentId.preservations"
import * as route246 from "@/routes/system.attachments.$attachmentId.preservations.$preservationId.release"
import * as route249 from "@/routes/system.attachments.purge-unlinked"
import * as route251 from "@/routes/system.audit-disclosure-policies"
import * as route253 from "@/routes/system.audit-events"
import * as route252 from "@/routes/system.audit-events.$eventId"
import * as route254 from "@/routes/system.auth.password.reset"
import * as route255 from "@/routes/system.batch-jobs"
import * as route256 from "@/routes/system.bootstrap"
import * as route263 from "@/routes/system.connectors"
import * as route262 from "@/routes/system.connectors.$connectorId"
import * as route265 from "@/routes/system.dead-letters"
import * as route264 from "@/routes/system.dead-letters.$deadLetterId.requeue"
import * as route267 from "@/routes/system.deliveries"
import * as route266 from "@/routes/system.deliveries.$deliveryId"
import * as route268 from "@/routes/system.health"
import * as route270 from "@/routes/system.inbox-messages.$messageId"
import * as route273 from "@/routes/system.integration-exchanges"
import * as route272 from "@/routes/system.integration-exchanges.$exchangeId"
import * as route271 from "@/routes/system.integration-exchanges.$exchangeId.reconciliations"
import * as route274 from "@/routes/system.machine-sessions"
import * as route276 from "@/routes/system.notifications"
import * as route275 from "@/routes/system.notifications.$notification"
import * as route277 from "@/routes/system.notifications.unread-count"
import * as route279 from "@/routes/system.passkey-recoveries"
import * as route280 from "@/routes/system.permission-definitions"
import * as route283 from "@/routes/system.preserved-records"
import * as route281 from "@/routes/system.preserved-records.$recordId.content"
import * as route282 from "@/routes/system.preserved-records.$recordId.dossier"
import * as route287 from "@/routes/system.principals"
import * as route286 from "@/routes/system.principals.$principalId"
import * as route285 from "@/routes/system.principals.$principalId.machine-credentials"
import * as route284 from "@/routes/system.principals.$principalId.machine-credentials.$credentialId"
import * as route288 from "@/routes/system.proposals.$number.versions.$version"
import * as route290 from "@/routes/system.roles"
import * as route289 from "@/routes/system.roles.$roleId"
import * as route292 from "@/routes/system.step-up-grants"
import * as route294 from "@/routes/talent.development"
import * as route293 from "@/routes/talent.development.$development"
import * as route296 from "@/routes/talent.meetings"
import * as route295 from "@/routes/talent.meetings.$meeting"
import * as route298 from "@/routes/talent.recognition"
import * as route297 from "@/routes/talent.recognition.$recognition"
import * as route299 from "@/routes/talent.recruitments.applications"
import * as route300 from "@/routes/talent.recruitments.erasures"
import * as route301 from "@/routes/talent.recruitments.postings"
import * as route303 from "@/routes/talent.responses"
import * as route302 from "@/routes/talent.responses.$response"
import * as route305 from "@/routes/talent.reviews.cycles"
import * as route304 from "@/routes/talent.reviews.cycles.$cycle"
import * as route309 from "@/routes/talent.reviews.sheets"
import * as route308 from "@/routes/talent.reviews.sheets.$sheet"
import * as route306 from "@/routes/talent.reviews.sheets.$sheet.commands"
import * as route307 from "@/routes/talent.reviews.sheets.$sheet.history"
import * as route311 from "@/routes/talent.surveys"
import * as route310 from "@/routes/talent.surveys.$survey"
import * as route314 from "@/routes/work.plans.phases"
import * as route313 from "@/routes/work.plans.phases.$phase"
import * as route312 from "@/routes/work.plans.phases.$phase.impact"
import * as route316 from "@/routes/work.plans.reports"
import * as route315 from "@/routes/work.plans.reports.$report"
import * as route318 from "@/routes/work.projects"
import * as route317 from "@/routes/work.projects.$record"
import * as route321 from "@/routes/work.routines.definitions"
import * as route320 from "@/routes/work.routines.definitions.$slug"
import * as route319 from "@/routes/work.routines.definitions.$slug.replacement"
import * as route323 from "@/routes/work.routines.runs"
import * as route322 from "@/routes/work.routines.runs.$run"
import * as route335 from "@/routes/work.tasks"
import * as route334 from "@/routes/work.tasks.$task"
import * as route324 from "@/routes/work.tasks.$task.accept"
import * as route325 from "@/routes/work.tasks.$task.approve"
import * as route326 from "@/routes/work.tasks.$task.cancel"
import * as route327 from "@/routes/work.tasks.$task.evidence.$attachmentId"
import * as route330 from "@/routes/work.tasks.$task.handovers"
import * as route328 from "@/routes/work.tasks.$task.handovers.accept"
import * as route329 from "@/routes/work.tasks.$task.handovers.decline"
import * as route331 from "@/routes/work.tasks.$task.history"
import * as route332 from "@/routes/work.tasks.$task.results"
import * as route333 from "@/routes/work.tasks.$task.return"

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
  .get("/asset/vehicles", ...route34.GET)

const routePart1 = createRouteApp()
  .post("/asset/vehicles", ...route34.POST)
  .delete("/asset/vehicles/:vehicle", ...route33.DELETE)
  .get("/attendance/leave", ...route35.GET)
  .post("/attendance/leave", ...route35.POST)
  .get("/attendance/schedules", ...route36.GET)
  .post("/attendance/schedules", ...route36.POST)
  .get("/attendance/shifts", ...route37.GET)
  .post("/attendance/shifts", ...route37.POST)
  .get("/catalog/offerings", ...route39.GET)
  .post("/catalog/offerings", ...route39.POST)
  .delete("/catalog/offerings/:offering", ...route38.DELETE)
  .get("/commerce/activities", ...route41.GET)
  .post("/commerce/activities", ...route41.POST)
  .delete("/commerce/activities/:activity", ...route40.DELETE)
  .get("/commerce/contracts", ...route42.GET)
  .post("/commerce/contracts", ...route42.POST)
  .get("/commerce/inventory/items", ...route44.GET)
  .post("/commerce/inventory/items", ...route44.POST)
  .delete("/commerce/inventory/items/:item", ...route43.DELETE)
  .get("/commerce/inventory/locations", ...route46.GET)
  .post("/commerce/inventory/locations", ...route46.POST)
  .delete("/commerce/inventory/locations/:location", ...route45.DELETE)
  .get("/commerce/inventory/movements", ...route47.GET)
  .post("/commerce/inventory/movements", ...route47.POST)
  .get("/commerce/inventory/on-hand", ...route48.GET)
  .get("/commerce/inventory/stocktakes", ...route49.GET)
  .post("/commerce/inventory/stocktakes", ...route49.POST)
  .get("/commerce/inventory/valuation", ...route50.GET)
  .get("/commerce/opportunities", ...route52.GET)
  .post("/commerce/opportunities", ...route52.POST)
  .delete("/commerce/opportunities/:opportunity", ...route51.DELETE)
  .get("/commerce/orders", ...route53.GET)
  .post("/commerce/orders", ...route53.POST)
  .get("/commerce/purchases", ...route54.GET)
  .post("/commerce/purchases", ...route54.POST)
  .get("/commerce/quotations", ...route55.GET)
  .post("/commerce/quotations", ...route55.POST)
  .get("/commerce/targets", ...route62.GET)
  .post("/commerce/targets", ...route62.POST)
  .get("/commerce/targets/probabilities", ...route59.GET)
  .post("/commerce/targets/probabilities", ...route59.POST)
  .delete("/commerce/targets/probabilities/:probability", ...route58.DELETE)
  .get("/commerce/targets/snapshots", ...route61.GET)
  .post("/commerce/targets/snapshots", ...route61.POST)
  .delete("/commerce/targets/snapshots/:snapshot", ...route60.DELETE)
  .delete("/commerce/targets/:target", ...route57.DELETE)
  .get("/commerce/targets/:target/outlook", ...route56.GET)
  .get("/company/account-directory", ...route63.GET)

const routePart2 = createRouteApp()
  .get("/company/account-employee-links", ...route64.GET)
  .post("/company/account-employee-links", ...route64.POST)

const routePart3 = createRouteApp().get("/company/application-requests", ...route73.GET)

const routePart4 = createRouteApp().post("/company/application-requests", ...route73.POST)

const routePart5 = createRouteApp().get("/company/application-requests/admin", ...route70.GET)

const routePart6 = createRouteApp().get("/company/application-requests/inbox", ...route71.GET)

const routePart7 = createRouteApp().get("/company/application-requests/me", ...route72.GET)

const routePart8 = createRouteApp().get(
  "/company/application-requests/workflow-repairs",
  ...route74.GET,
)

const routePart9 = createRouteApp().get(
  "/company/application-requests/:applicationRequest",
  ...route69.GET,
)

const routePart10 = createRouteApp().put(
  "/company/application-requests/:applicationRequest",
  ...route69.PUT,
)

const routePart11 = createRouteApp().delete(
  "/company/application-requests/:applicationRequest",
  ...route69.DELETE,
)

const routePart12 = createRouteApp().post(
  "/company/application-requests/:applicationRequest/approve",
  ...route65.POST,
)

const routePart13 = createRouteApp().post(
  "/company/application-requests/:applicationRequest/reassign-workflow-step",
  ...route66.POST,
)

const routePart14 = createRouteApp().post(
  "/company/application-requests/:applicationRequest/reject",
  ...route67.POST,
)

const routePart15 = createRouteApp().post(
  "/company/application-requests/:applicationRequest/resubmit",
  ...route68.POST,
)

const routePart16 = createRouteApp().get("/company/application-templates", ...route77.GET)

const routePart17 = createRouteApp().post("/company/application-templates", ...route77.POST)

const routePart18 = createRouteApp().get("/company/application-templates/:code", ...route75.GET)

const routePart19 = createRouteApp().put("/company/application-templates/:code", ...route75.PUT)

const routePart20 = createRouteApp().delete(
  "/company/application-templates/:code",
  ...route75.DELETE,
)

const routePart21 = createRouteApp().get(
  "/company/application-templates/:code/workflow",
  ...route76.GET,
)

const routePart22 = createRouteApp().put(
  "/company/application-templates/:code/workflow",
  ...route76.PUT,
)

const routePart23 = createRouteApp().get("/company/approval-delegations", ...route79.GET)

const routePart24 = createRouteApp().post("/company/approval-delegations", ...route79.POST)

const routePart25 = createRouteApp().delete(
  "/company/approval-delegations/:approvalDelegation",
  ...route78.DELETE,
)

const routePart26 = createRouteApp()
  .get("/company/assignment-resource-adoptions", ...route80.GET)
  .post("/company/assignment-resource-adoptions", ...route80.POST)
  .post("/company/audit-event-exports", ...route81.POST)
  .get("/company/audit-events", ...route83.GET)
  .get("/company/audit-events/:eventId", ...route82.GET)
  .post("/company/authority-resolutions", ...route84.POST)
  .post("/company/bootstrap", ...route85.POST)
  .get("/company/capabilities", ...route86.GET)
  .get("/company/changes", ...route87.GET)
  .get("/company/current-profile", ...route88.GET)
  .get("/company/dashboard", ...route90.GET)
  .get("/company/dashboard/management", ...route89.GET)
  .get("/company/definition-resource-adoptions/:commandId", ...route91.GET)
  .get("/company/definitions", ...route92.GET)
  .post("/company/definitions", ...route92.POST)
  .get("/company/employee-directory", ...route94.GET)
  .get("/company/employee-directory/:code", ...route93.GET)
  .put("/company/employee-directory/:code", ...route93.PUT)
  .get("/company/employee-lifecycle/:code/events", ...route95.GET)
  .get("/company/employee-lifecycle/:code/state", ...route96.GET)
  .post("/company/employee-registrations", ...route97.POST)
  .post("/company/employee-resource-adoption-batches", ...route98.POST)
  .get("/company/employee-resource-adoptions", ...route99.GET)
  .post("/company/employee-resource-adoptions", ...route99.POST)
  .get("/company/employees", ...route100.GET)
  .post("/company/employees", ...route100.POST)
  .get("/company/employment-start-corrections", ...route101.GET)
  .post("/company/employment-start-corrections", ...route101.POST)
  .get("/company/employments", ...route102.GET)
  .post("/company/employments", ...route102.POST)
  .post("/company/external-identity-imports", ...route103.POST)
  .get("/company/features", ...route104.GET)
  .get("/company/grade-assignment-history", ...route105.GET)
  .get("/company/grade-award-archives/by-employee/:employeeId", ...route107.GET)
  .get("/company/grade-award-archives/:commandId", ...route106.GET)
  .get("/company/inbox/counts", ...route108.GET)
  .get("/company/legacy-personnel-action-records", ...route109.GET)
  .get("/company/my-direct-reports", ...route110.GET)
  .get("/company/my-organization-units", ...route111.GET)
  .get("/company/my-profile", ...route112.GET)
  .put("/company/my-profile", ...route112.PUT)
  .post("/company/notifications", ...route113.POST)
  .get("/company/officers", ...route114.GET)
  .post("/company/officers", ...route114.POST)
  .post("/company/organization-changes", ...route115.POST)
  .get("/company/organization-profile", ...route116.GET)
  .put("/company/organization-profile", ...route116.PUT)
  .get("/company/organization-resource-adoptions", ...route117.GET)

const routePart27 = createRouteApp()
  .post("/company/organization-resource-adoptions", ...route117.POST)
  .get("/company/organization-snapshots", ...route118.GET)
  .get("/company/organization-tree", ...route119.GET)
  .get("/company/organization-units", ...route122.GET)
  .post("/company/organization-units", ...route122.POST)
  .get("/company/organization-units/:code", ...route121.GET)
  .put("/company/organization-units/:code", ...route121.PUT)
  .delete("/company/organization-units/:code", ...route121.DELETE)
  .get("/company/organization-units/:code/members", ...route120.GET)
  .get("/company/people", ...route123.GET)
  .post("/company/people", ...route123.POST)
  .post("/company/personal-data-erasure-requests", ...route125.POST)
  .post(
    "/company/personal-data-erasure-requests/:personalDataErasureRequest/execute",
    ...route124.POST,
  )
  .get("/company/personnel-action-events", ...route126.GET)
  .post("/company/personnel-action-executions", ...route127.POST)

const routePart28 = createRouteApp().get("/company/personnel-action-requests", ...route128.GET)

const routePart29 = createRouteApp().post("/company/personnel-action-requests", ...route128.POST)

const routePart30 = createRouteApp()
  .get("/company/personnel-actions", ...route129.GET)
  .get("/company/personnel-annotations", ...route130.GET)
  .get("/company/profile", ...route131.GET)
  .post("/company/profile", ...route131.POST)
  .get("/company/reporting-lines/:employeeCode", ...route132.GET)
  .get("/company/resource-history/:type/:resource", ...route133.GET)
  .get("/company/responsibility-resource-adoptions", ...route134.GET)
  .post("/company/responsibility-resource-adoptions", ...route134.POST)
  .get("/company/workforce-connection-completions", ...route136.GET)
  .post("/company/workforce-connection-completions", ...route136.POST)
  .get("/compliance/incident-deadlines", ...route137.GET)
  .get("/compliance/incidents", ...route143.GET)
  .post("/compliance/incidents", ...route143.POST)
  .get("/compliance/incidents/:incident", ...route142.GET)
  .get("/compliance/incidents/:incident/entries", ...route138.GET)
  .post("/compliance/incidents/:incident/entries", ...route138.POST)
  .post("/compliance/incidents/:incident/judgments", ...route139.POST)
  .post("/compliance/incidents/:incident/reminders", ...route140.POST)
  .post("/compliance/incidents/:incident/reports", ...route141.POST)
  .get("/compliance/privacy-notices", ...route144.GET)
  .post("/compliance/privacy-notices", ...route144.POST)
  .get("/compliance/privacy-provisions", ...route145.GET)
  .post("/compliance/privacy-provisions", ...route145.POST)
  .get("/compliance/privacy-requests", ...route150.GET)
  .post("/compliance/privacy-requests", ...route150.POST)
  .get("/compliance/privacy-requests/:privacyRequest/actions", ...route146.GET)
  .post("/compliance/privacy-requests/:privacyRequest/actions", ...route146.POST)
  .post("/compliance/privacy-requests/:privacyRequest/disclosures", ...route147.POST)
  .post("/compliance/privacy-requests/:privacyRequest/erasures", ...route148.POST)
  .get("/compliance/privacy-requests/:privacyRequest/verifications", ...route149.GET)
  .post("/compliance/privacy-requests/:privacyRequest/verifications", ...route149.POST)
  .get("/compliance/whistleblowing-access-events", ...route151.GET)
  .get("/compliance/whistleblowing-designations", ...route152.GET)
  .post("/compliance/whistleblowing-designations", ...route152.POST)
  .post("/compliance/whistleblowing-entries", ...route153.POST)
  .get("/compliance/whistleblowing-exclusions", ...route154.GET)
  .post("/compliance/whistleblowing-exclusions", ...route154.POST)
  .post("/compliance/whistleblowing-follow-ups", ...route155.POST)
  .get("/compliance/whistleblowing-handlers", ...route156.GET)
  .get("/compliance/whistleblowing-notices", ...route157.GET)
  .post("/compliance/whistleblowing-notices", ...route157.POST)
  .get("/compliance/whistleblowing-report-contents", ...route158.GET)
  .post("/compliance/whistleblowing-report-revisions", ...route159.POST)
  .get("/compliance/whistleblowing-reports", ...route160.GET)
  .post("/compliance/whistleblowing-submissions", ...route161.POST)
  .get("/compliance/whistleblowing-summaries", ...route162.GET)
  .get("/external/affiliations", ...route168.GET)
  .post("/external/affiliations", ...route168.POST)

const routePart31 = createRouteApp()
  .delete("/external/affiliations/:affiliation", ...route167.DELETE)
  .get("/external/affiliations/:affiliation/notes", ...route164.GET)
  .post("/external/affiliations/:affiliation/notes", ...route164.POST)
  .delete("/external/affiliations/:affiliation/notes/:note", ...route163.DELETE)
  .get("/external/affiliations/:affiliation/roles", ...route166.GET)
  .post("/external/affiliations/:affiliation/roles", ...route166.POST)
  .delete("/external/affiliations/:affiliation/roles/:role", ...route165.DELETE)
  .get("/external/contacts", ...route170.GET)
  .post("/external/contacts", ...route170.POST)
  .delete("/external/contacts/:contact", ...route169.DELETE)
  .get("/external/counterparties", ...route172.GET)
  .post("/external/counterparties", ...route172.POST)
  .delete("/external/counterparties/:counterparty", ...route171.DELETE)
  .get("/external/organizations", ...route180.GET)
  .post("/external/organizations", ...route180.POST)
  .post("/external/organizations/registrations", ...route179.POST)
  .delete("/external/organizations/:organization", ...route178.DELETE)
  .get("/external/organizations/:organization/chart", ...route173.GET)
  .get("/external/organizations/:organization/departments", ...route175.GET)
  .post("/external/organizations/:organization/departments", ...route175.POST)
  .delete("/external/organizations/:organization/departments/:department", ...route174.DELETE)
  .get("/external/organizations/:organization/notes", ...route177.GET)
  .post("/external/organizations/:organization/notes", ...route177.POST)
  .delete("/external/organizations/:organization/notes/:note", ...route176.DELETE)
  .get("/external/people", ...route185.GET)
  .post("/external/people", ...route185.POST)
  .post("/external/people/registrations", ...route184.POST)
  .delete("/external/people/:person", ...route183.DELETE)
  .get("/external/people/:person/notes", ...route182.GET)
  .post("/external/people/:person/notes", ...route182.POST)
  .delete("/external/people/:person/notes/:note", ...route181.DELETE)
  .get("/goal/objectives", ...route191.GET)
  .post("/goal/objectives", ...route191.POST)
  .get("/goal/objectives/indicators", ...route188.GET)
  .post("/goal/objectives/indicators", ...route188.POST)
  .delete("/goal/objectives/indicators/:indicator", ...route187.DELETE)
  .get("/goal/objectives/measurements", ...route190.GET)
  .post("/goal/objectives/measurements", ...route190.POST)
  .delete("/goal/objectives/measurements/:measurement", ...route189.DELETE)
  .delete("/goal/objectives/:objective", ...route186.DELETE)
  .get("/governance/meetings", ...route196.GET)
  .post("/governance/meetings", ...route196.POST)
  .get("/governance/meetings/:meeting", ...route195.GET)
  .post("/governance/meetings/:meeting/minutes", ...route192.POST)
  .post("/governance/meetings/:meeting/resolutions", ...route193.POST)
  .post("/governance/meetings/:meeting/signatures", ...route194.POST)
  .get("/governance/regulations", ...route200.GET)
  .post("/governance/regulations", ...route200.POST)

const routePart32 = createRouteApp()
  .get("/governance/regulations/effective", ...route199.GET)
  .get("/governance/regulations/:regulation/acknowledgments", ...route197.GET)
  .post("/governance/regulations/:regulation/acknowledgments", ...route197.POST)
  .get("/governance/regulations/:regulation/events", ...route198.GET)
  .post("/governance/regulations/:regulation/events", ...route198.POST)
  .get("/governance/resolution-articles", ...route201.GET)
  .post("/governance/resolution-articles", ...route201.POST)
  .get("/governance/resolution-inspections", ...route202.GET)
  .post("/governance/resolution-inspections", ...route202.POST)
  .get("/governance/shareholder-classes", ...route203.GET)
  .post("/governance/shareholder-classes", ...route203.POST)
  .get("/governance/shareholder-inspections", ...route204.GET)
  .post("/governance/shareholder-inspections", ...route204.POST)
  .get("/governance/shareholder-movements", ...route205.GET)
  .post("/governance/shareholder-movements", ...route205.POST)
  .get("/governance/shareholder-register", ...route206.GET)
  .get("/governance/shareholders", ...route209.GET)
  .post("/governance/shareholders", ...route209.POST)
  .get("/governance/shareholders/:shareholder", ...route208.GET)
  .post("/governance/shareholders/:shareholder/links", ...route207.POST)
  .get("/governance/written-resolutions", ...route212.GET)
  .post("/governance/written-resolutions", ...route212.POST)
  .get("/governance/written-resolutions/:writtenResolution", ...route211.GET)
  .post("/governance/written-resolutions/:writtenResolution/consents", ...route210.POST)
  .get("/knowledge/announcements", ...route216.GET)
  .post("/knowledge/announcements", ...route216.POST)
  .delete("/knowledge/announcements/:announcement", ...route215.DELETE)
  .get("/knowledge/announcements/:announcement/acknowledgments", ...route213.GET)
  .post("/knowledge/announcements/:announcement/acknowledgments", ...route213.POST)
  .post("/knowledge/announcements/:announcement/reminders", ...route214.POST)
  .get("/knowledge/documents", ...route218.GET)
  .post("/knowledge/documents", ...route218.POST)
  .delete("/knowledge/documents/:document", ...route217.DELETE)
  .get("/safety/accidents", ...route220.GET)
  .post("/safety/accidents", ...route220.POST)
  .get("/safety/accidents/reports", ...route219.GET)
  .post("/safety/accidents/reports", ...route219.POST)
  .get("/safety/committees", ...route222.GET)
  .post("/safety/committees", ...route222.POST)
  .get("/safety/committees/meetings", ...route221.GET)
  .post("/safety/committees/meetings", ...route221.POST)
  .get("/safety/driving/alcohol-checks", ...route223.GET)
  .post("/safety/driving/alcohol-checks", ...route223.POST)
  .get("/safety/driving/detectors", ...route224.GET)
  .post("/safety/driving/detectors", ...route224.POST)
  .get("/safety/driving/logs", ...route225.GET)
  .post("/safety/driving/logs", ...route225.POST)
  .get("/safety/driving/maintenances", ...route226.GET)

const routePart33 = createRouteApp()
  .post("/safety/driving/maintenances", ...route226.POST)
  .get("/safety/driving/managers", ...route227.GET)
  .post("/safety/driving/managers", ...route227.POST)
  .get("/safety/health/access-events", ...route228.GET)
  .get("/safety/health/designations", ...route229.GET)
  .post("/safety/health/designations", ...route229.POST)
  .get("/safety/health/records", ...route231.GET)
  .post("/safety/health/records", ...route231.POST)
  .get("/safety/health/records/:record", ...route230.GET)
  .get("/support/inquiries", ...route237.GET)
  .post("/support/inquiries", ...route237.POST)
  .get("/support/inquiries/disclosure", ...route236.GET)
  .get("/support/inquiries/:inquiry/entries", ...route232.GET)
  .post("/support/inquiries/:inquiry/entries", ...route232.POST)
  .post("/support/inquiries/:inquiry/erasure", ...route233.POST)
  .get("/support/inquiries/:inquiry/harassment", ...route234.GET)
  .post("/support/inquiries/:inquiry/harassment", ...route234.POST)
  .get("/support/inquiries/:inquiry/links", ...route235.GET)
  .post("/support/inquiries/:inquiry/links", ...route235.POST)
  .get("/system/accounts", ...route245.GET)
  .post("/system/accounts", ...route245.POST)
  .get("/system/accounts/:accountId", ...route244.GET)
  .patch("/system/accounts/:accountId", ...route244.PATCH)
  .get("/system/accounts/:accountId/identities", ...route239.GET)
  .post("/system/accounts/:accountId/identities", ...route239.POST)
  .get("/system/accounts/:accountId/identities/:identityId", ...route238.GET)
  .delete("/system/accounts/:accountId/identities/:identityId", ...route238.DELETE)
  .post("/system/accounts/:accountId/passkey-enrollments", ...route240.POST)
  .patch("/system/accounts/:accountId/password-credentials", ...route241.PATCH)
  .get("/system/accounts/:accountId/role-bindings", ...route243.GET)
  .post("/system/accounts/:accountId/role-bindings", ...route243.POST)
  .delete("/system/accounts/:accountId/role-bindings/:bindingId", ...route242.DELETE)
  .post("/system/attachments", ...route250.POST)
  .post("/system/attachments/purge-unlinked", ...route249.POST)
  .get("/system/attachments/:attachmentId", ...route248.GET)
  .get("/system/attachments/:attachmentId/preservations", ...route247.GET)
  .post("/system/attachments/:attachmentId/preservations", ...route247.POST)
  .post("/system/attachments/:attachmentId/preservations/:preservationId/release", ...route246.POST)
  .get("/system/audit-disclosure-policies", ...route251.GET)
  .post("/system/audit-disclosure-policies", ...route251.POST)
  .get("/system/audit-events", ...route253.GET)
  .get("/system/audit-events/:eventId", ...route252.GET)
  .post("/system/auth/password/reset", ...route254.POST)
  .patch("/system/auth/password/reset", ...route254.PATCH)
  .get("/system/batch-jobs", ...route255.GET)
  .post("/system/bootstrap", ...route256.POST)
  .get("/system/connectors", ...route263.GET)
  .post("/system/connectors", ...route263.POST)

const routePart34 = createRouteApp()
  .patch("/system/connectors/:connectorId", ...route262.PATCH)
  .get("/system/dead-letters", ...route265.GET)
  .post("/system/dead-letters/:deadLetterId/requeue", ...route264.POST)
  .get("/system/deliveries", ...route267.GET)
  .post("/system/deliveries", ...route267.POST)
  .patch("/system/deliveries/:deliveryId", ...route266.PATCH)
  .get("/system/health", ...route268.GET)
  .patch("/system/inbox-messages/:messageId", ...route270.PATCH)
  .get("/system/integration-exchanges", ...route273.GET)
  .post("/system/integration-exchanges", ...route273.POST)
  .get("/system/integration-exchanges/:exchangeId", ...route272.GET)
  .patch("/system/integration-exchanges/:exchangeId", ...route272.PATCH)
  .get("/system/integration-exchanges/:exchangeId/reconciliations", ...route271.GET)
  .post("/system/integration-exchanges/:exchangeId/reconciliations", ...route271.POST)
  .post("/system/machine-sessions", ...route274.POST)
  .get("/system/notifications", ...route276.GET)
  .post("/system/notifications", ...route276.POST)
  .patch("/system/notifications", ...route276.PATCH)
  .get("/system/notifications/unread-count", ...route277.GET)
  .get("/system/notifications/:notification", ...route275.GET)
  .patch("/system/notifications/:notification", ...route275.PATCH)
  .delete("/system/notifications/:notification", ...route275.DELETE)
  .post("/system/passkey-recoveries", ...route279.POST)
  .get("/system/permission-definitions", ...route280.GET)
  .get("/system/preserved-records", ...route283.GET)
  .get("/system/preserved-records/:recordId/content", ...route281.GET)
  .get("/system/preserved-records/:recordId/dossier", ...route282.GET)
  .get("/system/principals", ...route287.GET)
  .post("/system/principals", ...route287.POST)
  .get("/system/principals/:principalId", ...route286.GET)
  .patch("/system/principals/:principalId", ...route286.PATCH)
  .get("/system/principals/:principalId/machine-credentials", ...route285.GET)
  .post("/system/principals/:principalId/machine-credentials", ...route285.POST)
  .delete("/system/principals/:principalId/machine-credentials/:credentialId", ...route284.DELETE)
  .get("/system/proposals/:number/versions/:version", ...route288.GET)
  .get("/system/roles", ...route290.GET)
  .post("/system/roles", ...route290.POST)
  .get("/system/roles/:roleId", ...route289.GET)
  .patch("/system/roles/:roleId", ...route289.PATCH)
  .delete("/system/roles/:roleId", ...route289.DELETE)
  .post("/system/step-up-grants", ...route292.POST)
  .get("/talent/development", ...route294.GET)
  .post("/talent/development", ...route294.POST)
  .delete("/talent/development/:development", ...route293.DELETE)
  .get("/talent/meetings", ...route296.GET)
  .post("/talent/meetings", ...route296.POST)
  .delete("/talent/meetings/:meeting", ...route295.DELETE)
  .get("/talent/recognition", ...route298.GET)

const routePart35 = createRouteApp()
  .post("/talent/recognition", ...route298.POST)
  .delete("/talent/recognition/:recognition", ...route297.DELETE)
  .get("/talent/recruitments/applications", ...route299.GET)
  .post("/talent/recruitments/applications", ...route299.POST)
  .get("/talent/recruitments/erasures", ...route300.GET)
  .post("/talent/recruitments/erasures", ...route300.POST)
  .get("/talent/recruitments/postings", ...route301.GET)
  .post("/talent/recruitments/postings", ...route301.POST)
  .get("/talent/responses", ...route303.GET)
  .post("/talent/responses", ...route303.POST)
  .delete("/talent/responses/:response", ...route302.DELETE)
  .get("/talent/reviews/cycles", ...route305.GET)
  .post("/talent/reviews/cycles", ...route305.POST)
  .get("/talent/reviews/cycles/:cycle", ...route304.GET)
  .get("/talent/reviews/sheets", ...route309.GET)
  .post("/talent/reviews/sheets", ...route309.POST)
  .get("/talent/reviews/sheets/:sheet", ...route308.GET)
  .post("/talent/reviews/sheets/:sheet/commands", ...route306.POST)
  .get("/talent/reviews/sheets/:sheet/history", ...route307.GET)
  .get("/talent/surveys", ...route311.GET)
  .post("/talent/surveys", ...route311.POST)
  .delete("/talent/surveys/:survey", ...route310.DELETE)
  .get("/work/plans/phases", ...route314.GET)
  .post("/work/plans/phases", ...route314.POST)
  .delete("/work/plans/phases/:phase", ...route313.DELETE)
  .get("/work/plans/phases/:phase/impact", ...route312.GET)
  .get("/work/plans/reports", ...route316.GET)
  .post("/work/plans/reports", ...route316.POST)
  .delete("/work/plans/reports/:report", ...route315.DELETE)
  .get("/work/projects", ...route318.GET)
  .post("/work/projects", ...route318.POST)
  .delete("/work/projects/:record", ...route317.DELETE)
  .get("/work/routines/definitions", ...route321.GET)
  .post("/work/routines/definitions", ...route321.POST)
  .delete("/work/routines/definitions/:slug", ...route320.DELETE)
  .post("/work/routines/definitions/:slug/replacement", ...route319.POST)
  .get("/work/routines/runs", ...route323.GET)
  .post("/work/routines/runs", ...route323.POST)
  .delete("/work/routines/runs/:run", ...route322.DELETE)
  .get("/work/tasks", ...route335.GET)
  .post("/work/tasks", ...route335.POST)
  .get("/work/tasks/:task", ...route334.GET)
  .delete("/work/tasks/:task", ...route334.DELETE)
  .post("/work/tasks/:task/accept", ...route324.POST)
  .post("/work/tasks/:task/approve", ...route325.POST)
  .post("/work/tasks/:task/cancel", ...route326.POST)
  .get("/work/tasks/:task/evidence/:attachmentId", ...route327.GET)
  .post("/work/tasks/:task/handovers", ...route330.POST)

const routePart36 = createRouteApp()
  .post("/work/tasks/:task/handovers/accept", ...route328.POST)
  .post("/work/tasks/:task/handovers/decline", ...route329.POST)
  .get("/work/tasks/:task/history", ...route331.GET)
  .post("/work/tasks/:task/results", ...route332.POST)
  .post("/work/tasks/:task/return", ...route333.POST)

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
  .route("/", routePart35)
  .route("/", routePart36)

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
type ApiClientPart35 = ReturnType<typeof hc<typeof routePart35>>
type ApiClientPart36 = ReturnType<typeof hc<typeof routePart36>>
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
  ApiClientPart34 &
  ApiClientPart35 &
  ApiClientPart36
