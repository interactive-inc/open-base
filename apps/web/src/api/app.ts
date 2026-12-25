// このファイルは `pnpm run gen:app` が生成する。手で編集しない。
// ルートを足すときはsrc/routesへ置き、生成器を再実行する。
// middleware・エラーハンドラは手書きの api/app-base.ts が持つ。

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
import * as route43 from "@/routes/commerce.activities"
import * as route40 from "@/routes/commerce.activities.$activity"
import * as route41 from "@/routes/commerce.activities.counts"
import * as route42 from "@/routes/commerce.activities.summaries"
import * as route44 from "@/routes/commerce.contracts"
import * as route46 from "@/routes/commerce.inventory.items"
import * as route45 from "@/routes/commerce.inventory.items.$item"
import * as route48 from "@/routes/commerce.inventory.locations"
import * as route47 from "@/routes/commerce.inventory.locations.$location"
import * as route49 from "@/routes/commerce.inventory.movements"
import * as route50 from "@/routes/commerce.inventory.on-hand"
import * as route51 from "@/routes/commerce.inventory.stocktakes"
import * as route52 from "@/routes/commerce.inventory.valuation"
import * as route56 from "@/routes/commerce.opportunities"
import * as route53 from "@/routes/commerce.opportunities.$opportunity"
import * as route55 from "@/routes/commerce.opportunities.stages"
import * as route54 from "@/routes/commerce.opportunities.stages.$stage"
import * as route57 from "@/routes/commerce.orders"
import * as route58 from "@/routes/commerce.purchases"
import * as route59 from "@/routes/commerce.quotations"
import * as route64 from "@/routes/commerce.targets"
import * as route61 from "@/routes/commerce.targets.$target"
import * as route60 from "@/routes/commerce.targets.$target.outlook"
import * as route63 from "@/routes/commerce.targets.snapshots"
import * as route62 from "@/routes/commerce.targets.snapshots.$snapshot"
import * as route65 from "@/routes/company.account-directory"
import * as route66 from "@/routes/company.account-employee-links"
import * as route75 from "@/routes/company.application-requests"
import * as route71 from "@/routes/company.application-requests.$applicationRequest"
import * as route67 from "@/routes/company.application-requests.$applicationRequest.approve"
import * as route68 from "@/routes/company.application-requests.$applicationRequest.reassign-workflow-step"
import * as route69 from "@/routes/company.application-requests.$applicationRequest.reject"
import * as route70 from "@/routes/company.application-requests.$applicationRequest.resubmit"
import * as route72 from "@/routes/company.application-requests.admin"
import * as route73 from "@/routes/company.application-requests.inbox"
import * as route74 from "@/routes/company.application-requests.me"
import * as route76 from "@/routes/company.application-requests.workflow-repairs"
import * as route79 from "@/routes/company.application-templates"
import * as route77 from "@/routes/company.application-templates.$code"
import * as route78 from "@/routes/company.application-templates.$code.workflow"
import * as route81 from "@/routes/company.approval-delegations"
import * as route80 from "@/routes/company.approval-delegations.$approvalDelegation"
import * as route82 from "@/routes/company.audit-event-exports"
import * as route84 from "@/routes/company.audit-events"
import * as route83 from "@/routes/company.audit-events.$eventId"
import * as route85 from "@/routes/company.authority-resolutions"
import * as route86 from "@/routes/company.bootstrap"
import * as route87 from "@/routes/company.capabilities"
import * as route88 from "@/routes/company.changes"
import * as route89 from "@/routes/company.current-profile"
import * as route91 from "@/routes/company.dashboard"
import * as route90 from "@/routes/company.dashboard.management"
import * as route92 from "@/routes/company.definitions"
import * as route94 from "@/routes/company.employee-directory"
import * as route93 from "@/routes/company.employee-directory.$code"
import * as route95 from "@/routes/company.employee-lifecycle.$code.events"
import * as route96 from "@/routes/company.employee-lifecycle.$code.state"
import * as route97 from "@/routes/company.employee-registrations"
import * as route98 from "@/routes/company.employees"
import * as route99 from "@/routes/company.employment-start-corrections"
import * as route100 from "@/routes/company.employments"
import * as route101 from "@/routes/company.external-identity-imports"
import * as route102 from "@/routes/company.features"
import * as route103 from "@/routes/company.grade-assignment-history"
import * as route104 from "@/routes/company.inbox.counts"
import * as route105 from "@/routes/company.my-direct-reports"
import * as route106 from "@/routes/company.my-organization-units"
import * as route107 from "@/routes/company.my-profile"
import * as route108 from "@/routes/company.my-unit-access"
import * as route109 from "@/routes/company.notifications"
import * as route110 from "@/routes/company.officers"
import * as route111 from "@/routes/company.organization-changes"
import * as route112 from "@/routes/company.organization-profile"
import * as route113 from "@/routes/company.organization-snapshots"
import * as route114 from "@/routes/company.organization-tree"
import * as route117 from "@/routes/company.organization-units"
import * as route116 from "@/routes/company.organization-units.$code"
import * as route115 from "@/routes/company.organization-units.$code.members"
import * as route118 from "@/routes/company.people"
import * as route119 from "@/routes/company.person-external-accounts"
import * as route121 from "@/routes/company.personal-data-erasure-requests"
import * as route120 from "@/routes/company.personal-data-erasure-requests.$personalDataErasureRequest.execute"
import * as route122 from "@/routes/company.personnel-action-events"
import * as route123 from "@/routes/company.personnel-action-executions"
import * as route124 from "@/routes/company.personnel-action-requests"
import * as route125 from "@/routes/company.personnel-actions"
import * as route126 from "@/routes/company.personnel-annotations"
import * as route127 from "@/routes/company.profile"
import * as route128 from "@/routes/company.reporting-lines.$employeeCode"
import * as route129 from "@/routes/company.resource-history.$type.$resource"
import * as route130 from "@/routes/company.unit-roles"
import * as route135 from "@/routes/company.units"
import * as route134 from "@/routes/company.units.$unit"
import * as route131 from "@/routes/company.units.$unit.members.$account"
import * as route132 from "@/routes/company.units.$unit.privacy"
import * as route133 from "@/routes/company.units.$unit.roles.$role"
import * as route136 from "@/routes/compliance.incident-deadlines"
import * as route142 from "@/routes/compliance.incidents"
import * as route141 from "@/routes/compliance.incidents.$incident"
import * as route137 from "@/routes/compliance.incidents.$incident.entries"
import * as route138 from "@/routes/compliance.incidents.$incident.judgments"
import * as route139 from "@/routes/compliance.incidents.$incident.reminders"
import * as route140 from "@/routes/compliance.incidents.$incident.reports"
import * as route143 from "@/routes/compliance.privacy-notices"
import * as route144 from "@/routes/compliance.privacy-provisions"
import * as route149 from "@/routes/compliance.privacy-requests"
import * as route145 from "@/routes/compliance.privacy-requests.$privacyRequest.actions"
import * as route146 from "@/routes/compliance.privacy-requests.$privacyRequest.disclosures"
import * as route147 from "@/routes/compliance.privacy-requests.$privacyRequest.erasures"
import * as route148 from "@/routes/compliance.privacy-requests.$privacyRequest.verifications"
import * as route150 from "@/routes/compliance.whistleblowing-access-events"
import * as route151 from "@/routes/compliance.whistleblowing-designations"
import * as route152 from "@/routes/compliance.whistleblowing-entries"
import * as route153 from "@/routes/compliance.whistleblowing-exclusions"
import * as route154 from "@/routes/compliance.whistleblowing-follow-ups"
import * as route155 from "@/routes/compliance.whistleblowing-handlers"
import * as route156 from "@/routes/compliance.whistleblowing-notices"
import * as route157 from "@/routes/compliance.whistleblowing-report-contents"
import * as route158 from "@/routes/compliance.whistleblowing-report-revisions"
import * as route159 from "@/routes/compliance.whistleblowing-reports"
import * as route160 from "@/routes/compliance.whistleblowing-submissions"
import * as route161 from "@/routes/compliance.whistleblowing-summaries"
import * as route167 from "@/routes/external.affiliations"
import * as route166 from "@/routes/external.affiliations.$affiliation"
import * as route163 from "@/routes/external.affiliations.$affiliation.notes"
import * as route162 from "@/routes/external.affiliations.$affiliation.notes.$note"
import * as route165 from "@/routes/external.affiliations.$affiliation.roles"
import * as route164 from "@/routes/external.affiliations.$affiliation.roles.$role"
import * as route169 from "@/routes/external.bank-accounts"
import * as route168 from "@/routes/external.bank-accounts.$bankAccount"
import * as route171 from "@/routes/external.contacts"
import * as route170 from "@/routes/external.contacts.$contact"
import * as route173 from "@/routes/external.counterparties"
import * as route172 from "@/routes/external.counterparties.$counterparty"
import * as route175 from "@/routes/external.credit-limits"
import * as route174 from "@/routes/external.credit-limits.effective"
import * as route183 from "@/routes/external.organizations"
import * as route181 from "@/routes/external.organizations.$organization"
import * as route176 from "@/routes/external.organizations.$organization.chart"
import * as route178 from "@/routes/external.organizations.$organization.departments"
import * as route177 from "@/routes/external.organizations.$organization.departments.$department"
import * as route180 from "@/routes/external.organizations.$organization.notes"
import * as route179 from "@/routes/external.organizations.$organization.notes.$note"
import * as route182 from "@/routes/external.organizations.registrations"
import * as route188 from "@/routes/external.people"
import * as route186 from "@/routes/external.people.$person"
import * as route185 from "@/routes/external.people.$person.notes"
import * as route184 from "@/routes/external.people.$person.notes.$note"
import * as route187 from "@/routes/external.people.registrations"
import * as route190 from "@/routes/external.screenings"
import * as route189 from "@/routes/external.screenings.$screening"
import * as route196 from "@/routes/goal.objectives"
import * as route191 from "@/routes/goal.objectives.$objective"
import * as route193 from "@/routes/goal.objectives.indicators"
import * as route192 from "@/routes/goal.objectives.indicators.$indicator"
import * as route195 from "@/routes/goal.objectives.measurements"
import * as route194 from "@/routes/goal.objectives.measurements.$measurement"
import * as route201 from "@/routes/governance.meetings"
import * as route200 from "@/routes/governance.meetings.$meeting"
import * as route197 from "@/routes/governance.meetings.$meeting.minutes"
import * as route198 from "@/routes/governance.meetings.$meeting.resolutions"
import * as route199 from "@/routes/governance.meetings.$meeting.signatures"
import * as route205 from "@/routes/governance.regulations"
import * as route202 from "@/routes/governance.regulations.$regulation.acknowledgments"
import * as route203 from "@/routes/governance.regulations.$regulation.events"
import * as route204 from "@/routes/governance.regulations.effective"
import * as route206 from "@/routes/governance.resolution-articles"
import * as route207 from "@/routes/governance.resolution-inspections"
import * as route208 from "@/routes/governance.shareholder-classes"
import * as route209 from "@/routes/governance.shareholder-inspections"
import * as route210 from "@/routes/governance.shareholder-movements"
import * as route211 from "@/routes/governance.shareholder-register"
import * as route214 from "@/routes/governance.shareholders"
import * as route213 from "@/routes/governance.shareholders.$shareholder"
import * as route212 from "@/routes/governance.shareholders.$shareholder.links"
import * as route217 from "@/routes/governance.written-resolutions"
import * as route216 from "@/routes/governance.written-resolutions.$writtenResolution"
import * as route215 from "@/routes/governance.written-resolutions.$writtenResolution.consents"
import * as route221 from "@/routes/knowledge.announcements"
import * as route220 from "@/routes/knowledge.announcements.$announcement"
import * as route218 from "@/routes/knowledge.announcements.$announcement.acknowledgments"
import * as route219 from "@/routes/knowledge.announcements.$announcement.reminders"
import * as route223 from "@/routes/knowledge.documents"
import * as route222 from "@/routes/knowledge.documents.$document"
import * as route229 from "@/routes/marketing.campaigns"
import * as route225 from "@/routes/marketing.campaigns.$campaign"
import * as route224 from "@/routes/marketing.campaigns.$campaign.members.$type.$record"
import * as route227 from "@/routes/marketing.campaigns.members"
import * as route226 from "@/routes/marketing.campaigns.members.additions"
import * as route228 from "@/routes/marketing.campaigns.summaries"
import * as route231 from "@/routes/marketing.leads"
import * as route230 from "@/routes/marketing.leads.$lead"
import * as route233 from "@/routes/safety.accidents"
import * as route232 from "@/routes/safety.accidents.reports"
import * as route235 from "@/routes/safety.committees"
import * as route234 from "@/routes/safety.committees.meetings"
import * as route236 from "@/routes/safety.driving.alcohol-checks"
import * as route237 from "@/routes/safety.driving.detectors"
import * as route238 from "@/routes/safety.driving.logs"
import * as route239 from "@/routes/safety.driving.maintenances"
import * as route240 from "@/routes/safety.driving.managers"
import * as route241 from "@/routes/safety.health.access-events"
import * as route242 from "@/routes/safety.health.designations"
import * as route244 from "@/routes/safety.health.records"
import * as route243 from "@/routes/safety.health.records.$record"
import * as route250 from "@/routes/support.inquiries"
import * as route245 from "@/routes/support.inquiries.$inquiry.entries"
import * as route246 from "@/routes/support.inquiries.$inquiry.erasure"
import * as route247 from "@/routes/support.inquiries.$inquiry.harassment"
import * as route248 from "@/routes/support.inquiries.$inquiry.links"
import * as route249 from "@/routes/support.inquiries.disclosure"
import * as route258 from "@/routes/system.accounts"
import * as route257 from "@/routes/system.accounts.$accountId"
import * as route252 from "@/routes/system.accounts.$accountId.identities"
import * as route251 from "@/routes/system.accounts.$accountId.identities.$identityId"
import * as route253 from "@/routes/system.accounts.$accountId.passkey-enrollments"
import * as route254 from "@/routes/system.accounts.$accountId.password-credentials"
import * as route256 from "@/routes/system.accounts.$accountId.role-bindings"
import * as route255 from "@/routes/system.accounts.$accountId.role-bindings.$bindingId"
import * as route263 from "@/routes/system.attachments"
import * as route261 from "@/routes/system.attachments.$attachmentId"
import * as route260 from "@/routes/system.attachments.$attachmentId.preservations"
import * as route259 from "@/routes/system.attachments.$attachmentId.preservations.$preservationId.release"
import * as route262 from "@/routes/system.attachments.purge-unlinked"
import * as route264 from "@/routes/system.audit-disclosure-policies"
import * as route266 from "@/routes/system.audit-events"
import * as route265 from "@/routes/system.audit-events.$eventId"
import * as route267 from "@/routes/system.auth.password.reset"
import * as route268 from "@/routes/system.batch-jobs"
import * as route269 from "@/routes/system.bootstrap"
import * as route271 from "@/routes/system.connectors"
import * as route270 from "@/routes/system.connectors.$connectorId"
import * as route272 from "@/routes/system.health"
import * as route273 from "@/routes/system.machine-sessions"
import * as route275 from "@/routes/system.notifications"
import * as route274 from "@/routes/system.notifications.$notification"
import * as route276 from "@/routes/system.notifications.unread-count"
import * as route277 from "@/routes/system.passkey-recoveries"
import * as route278 from "@/routes/system.permission-definitions"
import * as route282 from "@/routes/system.principals"
import * as route281 from "@/routes/system.principals.$principalId"
import * as route280 from "@/routes/system.principals.$principalId.machine-credentials"
import * as route279 from "@/routes/system.principals.$principalId.machine-credentials.$credentialId"
import * as route283 from "@/routes/system.proposals.$number.versions.$version"
import * as route285 from "@/routes/system.roles"
import * as route284 from "@/routes/system.roles.$roleId"
import * as route286 from "@/routes/system.step-up-grants"
import * as route288 from "@/routes/talent.development"
import * as route287 from "@/routes/talent.development.$development"
import * as route290 from "@/routes/talent.meetings"
import * as route289 from "@/routes/talent.meetings.$meeting"
import * as route292 from "@/routes/talent.recognition"
import * as route291 from "@/routes/talent.recognition.$recognition"
import * as route293 from "@/routes/talent.recruitments.applications"
import * as route294 from "@/routes/talent.recruitments.erasures"
import * as route295 from "@/routes/talent.recruitments.postings"
import * as route297 from "@/routes/talent.responses"
import * as route296 from "@/routes/talent.responses.$response"
import * as route299 from "@/routes/talent.reviews.cycles"
import * as route298 from "@/routes/talent.reviews.cycles.$cycle"
import * as route303 from "@/routes/talent.reviews.sheets"
import * as route302 from "@/routes/talent.reviews.sheets.$sheet"
import * as route300 from "@/routes/talent.reviews.sheets.$sheet.commands"
import * as route301 from "@/routes/talent.reviews.sheets.$sheet.history"
import * as route305 from "@/routes/talent.surveys"
import * as route304 from "@/routes/talent.surveys.$survey"
import * as route308 from "@/routes/work.plans.phases"
import * as route307 from "@/routes/work.plans.phases.$phase"
import * as route306 from "@/routes/work.plans.phases.$phase.impact"
import * as route310 from "@/routes/work.plans.reports"
import * as route309 from "@/routes/work.plans.reports.$report"
import * as route312 from "@/routes/work.projects"
import * as route311 from "@/routes/work.projects.$record"
import * as route315 from "@/routes/work.routines.definitions"
import * as route314 from "@/routes/work.routines.definitions.$slug"
import * as route313 from "@/routes/work.routines.definitions.$slug.replacement"
import * as route317 from "@/routes/work.routines.runs"
import * as route316 from "@/routes/work.routines.runs.$run"
import * as route329 from "@/routes/work.tasks"
import * as route328 from "@/routes/work.tasks.$task"
import * as route318 from "@/routes/work.tasks.$task.accept"
import * as route319 from "@/routes/work.tasks.$task.approve"
import * as route320 from "@/routes/work.tasks.$task.cancel"
import * as route321 from "@/routes/work.tasks.$task.evidence.$attachmentId"
import * as route324 from "@/routes/work.tasks.$task.handovers"
import * as route322 from "@/routes/work.tasks.$task.handovers.accept"
import * as route323 from "@/routes/work.tasks.$task.handovers.decline"
import * as route325 from "@/routes/work.tasks.$task.history"
import * as route326 from "@/routes/work.tasks.$task.results"
import * as route327 from "@/routes/work.tasks.$task.return"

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
  .get("/commerce/activities", ...route43.GET)
  .post("/commerce/activities", ...route43.POST)
  .get("/commerce/activities/counts", ...route41.GET)
  .get("/commerce/activities/summaries", ...route42.GET)
  .delete("/commerce/activities/:activity", ...route40.DELETE)
  .get("/commerce/contracts", ...route44.GET)
  .post("/commerce/contracts", ...route44.POST)
  .get("/commerce/inventory/items", ...route46.GET)
  .post("/commerce/inventory/items", ...route46.POST)
  .delete("/commerce/inventory/items/:item", ...route45.DELETE)
  .get("/commerce/inventory/locations", ...route48.GET)
  .post("/commerce/inventory/locations", ...route48.POST)
  .delete("/commerce/inventory/locations/:location", ...route47.DELETE)
  .get("/commerce/inventory/movements", ...route49.GET)
  .post("/commerce/inventory/movements", ...route49.POST)
  .get("/commerce/inventory/on-hand", ...route50.GET)
  .get("/commerce/inventory/stocktakes", ...route51.GET)
  .post("/commerce/inventory/stocktakes", ...route51.POST)
  .get("/commerce/inventory/valuation", ...route52.GET)
  .get("/commerce/opportunities", ...route56.GET)
  .post("/commerce/opportunities", ...route56.POST)
  .get("/commerce/opportunities/stages", ...route55.GET)
  .post("/commerce/opportunities/stages", ...route55.POST)
  .delete("/commerce/opportunities/stages/:stage", ...route54.DELETE)
  .delete("/commerce/opportunities/:opportunity", ...route53.DELETE)
  .get("/commerce/orders", ...route57.GET)
  .post("/commerce/orders", ...route57.POST)
  .get("/commerce/purchases", ...route58.GET)
  .post("/commerce/purchases", ...route58.POST)
  .get("/commerce/quotations", ...route59.GET)
  .post("/commerce/quotations", ...route59.POST)
  .get("/commerce/targets", ...route64.GET)
  .post("/commerce/targets", ...route64.POST)
  .get("/commerce/targets/snapshots", ...route63.GET)
  .post("/commerce/targets/snapshots", ...route63.POST)
  .delete("/commerce/targets/snapshots/:snapshot", ...route62.DELETE)
  .delete("/commerce/targets/:target", ...route61.DELETE)

const routePart2 = createRouteApp()
  .get("/commerce/targets/:target/outlook", ...route60.GET)
  .get("/company/account-directory", ...route65.GET)
  .get("/company/account-employee-links", ...route66.GET)
  .post("/company/account-employee-links", ...route66.POST)

const routePart3 = createRouteApp().get("/company/application-requests", ...route75.GET)

const routePart4 = createRouteApp().post("/company/application-requests", ...route75.POST)

const routePart5 = createRouteApp().get("/company/application-requests/admin", ...route72.GET)

const routePart6 = createRouteApp().get("/company/application-requests/inbox", ...route73.GET)

const routePart7 = createRouteApp().get("/company/application-requests/me", ...route74.GET)

const routePart8 = createRouteApp().get(
  "/company/application-requests/workflow-repairs",
  ...route76.GET,
)

const routePart9 = createRouteApp().get(
  "/company/application-requests/:applicationRequest",
  ...route71.GET,
)

const routePart10 = createRouteApp().put(
  "/company/application-requests/:applicationRequest",
  ...route71.PUT,
)

const routePart11 = createRouteApp().delete(
  "/company/application-requests/:applicationRequest",
  ...route71.DELETE,
)

const routePart12 = createRouteApp().post(
  "/company/application-requests/:applicationRequest/approve",
  ...route67.POST,
)

const routePart13 = createRouteApp().post(
  "/company/application-requests/:applicationRequest/reassign-workflow-step",
  ...route68.POST,
)

const routePart14 = createRouteApp().post(
  "/company/application-requests/:applicationRequest/reject",
  ...route69.POST,
)

const routePart15 = createRouteApp().post(
  "/company/application-requests/:applicationRequest/resubmit",
  ...route70.POST,
)

const routePart16 = createRouteApp().get("/company/application-templates", ...route79.GET)

const routePart17 = createRouteApp().post("/company/application-templates", ...route79.POST)

const routePart18 = createRouteApp().get("/company/application-templates/:code", ...route77.GET)

const routePart19 = createRouteApp().put("/company/application-templates/:code", ...route77.PUT)

const routePart20 = createRouteApp().delete(
  "/company/application-templates/:code",
  ...route77.DELETE,
)

const routePart21 = createRouteApp().get(
  "/company/application-templates/:code/workflow",
  ...route78.GET,
)

const routePart22 = createRouteApp().put(
  "/company/application-templates/:code/workflow",
  ...route78.PUT,
)

const routePart23 = createRouteApp().get("/company/approval-delegations", ...route81.GET)

const routePart24 = createRouteApp().post("/company/approval-delegations", ...route81.POST)

const routePart25 = createRouteApp().delete(
  "/company/approval-delegations/:approvalDelegation",
  ...route80.DELETE,
)

const routePart26 = createRouteApp()
  .post("/company/audit-event-exports", ...route82.POST)
  .get("/company/audit-events", ...route84.GET)
  .get("/company/audit-events/:eventId", ...route83.GET)
  .post("/company/authority-resolutions", ...route85.POST)
  .post("/company/bootstrap", ...route86.POST)
  .get("/company/capabilities", ...route87.GET)
  .get("/company/changes", ...route88.GET)
  .get("/company/current-profile", ...route89.GET)
  .get("/company/dashboard", ...route91.GET)
  .get("/company/dashboard/management", ...route90.GET)
  .get("/company/definitions", ...route92.GET)
  .post("/company/definitions", ...route92.POST)
  .get("/company/employee-directory", ...route94.GET)
  .get("/company/employee-directory/:code", ...route93.GET)
  .put("/company/employee-directory/:code", ...route93.PUT)
  .get("/company/employee-lifecycle/:code/events", ...route95.GET)
  .get("/company/employee-lifecycle/:code/state", ...route96.GET)
  .post("/company/employee-registrations", ...route97.POST)
  .get("/company/employees", ...route98.GET)
  .post("/company/employees", ...route98.POST)
  .get("/company/employment-start-corrections", ...route99.GET)
  .post("/company/employment-start-corrections", ...route99.POST)
  .get("/company/employments", ...route100.GET)
  .post("/company/employments", ...route100.POST)
  .post("/company/external-identity-imports", ...route101.POST)
  .get("/company/features", ...route102.GET)
  .get("/company/grade-assignment-history", ...route103.GET)
  .get("/company/inbox/counts", ...route104.GET)
  .get("/company/my-direct-reports", ...route105.GET)
  .get("/company/my-organization-units", ...route106.GET)
  .get("/company/my-profile", ...route107.GET)
  .put("/company/my-profile", ...route107.PUT)
  .get("/company/my-unit-access", ...route108.GET)
  .post("/company/notifications", ...route109.POST)
  .get("/company/officers", ...route110.GET)
  .post("/company/officers", ...route110.POST)
  .post("/company/organization-changes", ...route111.POST)
  .get("/company/organization-profile", ...route112.GET)
  .put("/company/organization-profile", ...route112.PUT)
  .get("/company/organization-snapshots", ...route113.GET)
  .get("/company/organization-tree", ...route114.GET)
  .get("/company/organization-units", ...route117.GET)
  .post("/company/organization-units", ...route117.POST)
  .get("/company/organization-units/:code", ...route116.GET)
  .put("/company/organization-units/:code", ...route116.PUT)
  .delete("/company/organization-units/:code", ...route116.DELETE)
  .get("/company/organization-units/:code/members", ...route115.GET)
  .get("/company/people", ...route118.GET)

const routePart27 = createRouteApp()
  .post("/company/people", ...route118.POST)
  .get("/company/person-external-accounts", ...route119.GET)
  .post("/company/person-external-accounts", ...route119.POST)
  .post("/company/personal-data-erasure-requests", ...route121.POST)
  .post(
    "/company/personal-data-erasure-requests/:personalDataErasureRequest/execute",
    ...route120.POST,
  )
  .get("/company/personnel-action-events", ...route122.GET)
  .post("/company/personnel-action-executions", ...route123.POST)

const routePart28 = createRouteApp().get("/company/personnel-action-requests", ...route124.GET)

const routePart29 = createRouteApp().post("/company/personnel-action-requests", ...route124.POST)

const routePart30 = createRouteApp()
  .get("/company/personnel-actions", ...route125.GET)
  .get("/company/personnel-annotations", ...route126.GET)
  .get("/company/profile", ...route127.GET)
  .post("/company/profile", ...route127.POST)
  .get("/company/reporting-lines/:employeeCode", ...route128.GET)
  .get("/company/resource-history/:type/:resource", ...route129.GET)
  .get("/company/unit-roles", ...route130.GET)
  .get("/company/units", ...route135.GET)
  .post("/company/units", ...route135.POST)
  .get("/company/units/:unit", ...route134.GET)
  .put("/company/units/:unit", ...route134.PUT)
  .put("/company/units/:unit/members/:account", ...route131.PUT)
  .delete("/company/units/:unit/members/:account", ...route131.DELETE)
  .put("/company/units/:unit/privacy", ...route132.PUT)
  .put("/company/units/:unit/roles/:role", ...route133.PUT)
  .delete("/company/units/:unit/roles/:role", ...route133.DELETE)
  .get("/compliance/incident-deadlines", ...route136.GET)
  .get("/compliance/incidents", ...route142.GET)
  .post("/compliance/incidents", ...route142.POST)
  .get("/compliance/incidents/:incident", ...route141.GET)
  .get("/compliance/incidents/:incident/entries", ...route137.GET)
  .post("/compliance/incidents/:incident/entries", ...route137.POST)
  .post("/compliance/incidents/:incident/judgments", ...route138.POST)
  .post("/compliance/incidents/:incident/reminders", ...route139.POST)
  .post("/compliance/incidents/:incident/reports", ...route140.POST)
  .get("/compliance/privacy-notices", ...route143.GET)
  .post("/compliance/privacy-notices", ...route143.POST)
  .get("/compliance/privacy-provisions", ...route144.GET)
  .post("/compliance/privacy-provisions", ...route144.POST)
  .get("/compliance/privacy-requests", ...route149.GET)
  .post("/compliance/privacy-requests", ...route149.POST)
  .get("/compliance/privacy-requests/:privacyRequest/actions", ...route145.GET)
  .post("/compliance/privacy-requests/:privacyRequest/actions", ...route145.POST)
  .post("/compliance/privacy-requests/:privacyRequest/disclosures", ...route146.POST)
  .post("/compliance/privacy-requests/:privacyRequest/erasures", ...route147.POST)
  .get("/compliance/privacy-requests/:privacyRequest/verifications", ...route148.GET)
  .post("/compliance/privacy-requests/:privacyRequest/verifications", ...route148.POST)
  .get("/compliance/whistleblowing-access-events", ...route150.GET)
  .get("/compliance/whistleblowing-designations", ...route151.GET)
  .post("/compliance/whistleblowing-designations", ...route151.POST)
  .post("/compliance/whistleblowing-entries", ...route152.POST)
  .get("/compliance/whistleblowing-exclusions", ...route153.GET)
  .post("/compliance/whistleblowing-exclusions", ...route153.POST)
  .post("/compliance/whistleblowing-follow-ups", ...route154.POST)
  .get("/compliance/whistleblowing-handlers", ...route155.GET)
  .get("/compliance/whistleblowing-notices", ...route156.GET)
  .post("/compliance/whistleblowing-notices", ...route156.POST)
  .get("/compliance/whistleblowing-report-contents", ...route157.GET)

const routePart31 = createRouteApp()
  .post("/compliance/whistleblowing-report-revisions", ...route158.POST)
  .get("/compliance/whistleblowing-reports", ...route159.GET)
  .post("/compliance/whistleblowing-submissions", ...route160.POST)
  .get("/compliance/whistleblowing-summaries", ...route161.GET)
  .get("/external/affiliations", ...route167.GET)
  .post("/external/affiliations", ...route167.POST)
  .delete("/external/affiliations/:affiliation", ...route166.DELETE)
  .get("/external/affiliations/:affiliation/notes", ...route163.GET)
  .post("/external/affiliations/:affiliation/notes", ...route163.POST)
  .delete("/external/affiliations/:affiliation/notes/:note", ...route162.DELETE)
  .get("/external/affiliations/:affiliation/roles", ...route165.GET)
  .post("/external/affiliations/:affiliation/roles", ...route165.POST)
  .delete("/external/affiliations/:affiliation/roles/:role", ...route164.DELETE)
  .get("/external/bank-accounts", ...route169.GET)
  .post("/external/bank-accounts", ...route169.POST)
  .delete("/external/bank-accounts/:bankAccount", ...route168.DELETE)
  .get("/external/contacts", ...route171.GET)
  .post("/external/contacts", ...route171.POST)
  .delete("/external/contacts/:contact", ...route170.DELETE)
  .get("/external/counterparties", ...route173.GET)
  .post("/external/counterparties", ...route173.POST)
  .delete("/external/counterparties/:counterparty", ...route172.DELETE)
  .get("/external/credit-limits", ...route175.GET)
  .post("/external/credit-limits", ...route175.POST)
  .get("/external/credit-limits/effective", ...route174.GET)
  .get("/external/organizations", ...route183.GET)
  .post("/external/organizations", ...route183.POST)
  .post("/external/organizations/registrations", ...route182.POST)
  .delete("/external/organizations/:organization", ...route181.DELETE)
  .get("/external/organizations/:organization/chart", ...route176.GET)
  .get("/external/organizations/:organization/departments", ...route178.GET)
  .post("/external/organizations/:organization/departments", ...route178.POST)
  .delete("/external/organizations/:organization/departments/:department", ...route177.DELETE)
  .get("/external/organizations/:organization/notes", ...route180.GET)
  .post("/external/organizations/:organization/notes", ...route180.POST)
  .delete("/external/organizations/:organization/notes/:note", ...route179.DELETE)
  .get("/external/people", ...route188.GET)
  .post("/external/people", ...route188.POST)
  .post("/external/people/registrations", ...route187.POST)
  .delete("/external/people/:person", ...route186.DELETE)
  .get("/external/people/:person/notes", ...route185.GET)
  .post("/external/people/:person/notes", ...route185.POST)
  .delete("/external/people/:person/notes/:note", ...route184.DELETE)
  .get("/external/screenings", ...route190.GET)
  .post("/external/screenings", ...route190.POST)
  .delete("/external/screenings/:screening", ...route189.DELETE)
  .get("/goal/objectives", ...route196.GET)
  .post("/goal/objectives", ...route196.POST)

const routePart32 = createRouteApp()
  .get("/goal/objectives/indicators", ...route193.GET)
  .post("/goal/objectives/indicators", ...route193.POST)
  .delete("/goal/objectives/indicators/:indicator", ...route192.DELETE)
  .get("/goal/objectives/measurements", ...route195.GET)
  .post("/goal/objectives/measurements", ...route195.POST)
  .delete("/goal/objectives/measurements/:measurement", ...route194.DELETE)
  .delete("/goal/objectives/:objective", ...route191.DELETE)
  .get("/governance/meetings", ...route201.GET)
  .post("/governance/meetings", ...route201.POST)
  .get("/governance/meetings/:meeting", ...route200.GET)
  .post("/governance/meetings/:meeting/minutes", ...route197.POST)
  .post("/governance/meetings/:meeting/resolutions", ...route198.POST)
  .post("/governance/meetings/:meeting/signatures", ...route199.POST)
  .get("/governance/regulations", ...route205.GET)
  .post("/governance/regulations", ...route205.POST)
  .get("/governance/regulations/effective", ...route204.GET)
  .get("/governance/regulations/:regulation/acknowledgments", ...route202.GET)
  .post("/governance/regulations/:regulation/acknowledgments", ...route202.POST)
  .get("/governance/regulations/:regulation/events", ...route203.GET)
  .post("/governance/regulations/:regulation/events", ...route203.POST)
  .get("/governance/resolution-articles", ...route206.GET)
  .post("/governance/resolution-articles", ...route206.POST)
  .get("/governance/resolution-inspections", ...route207.GET)
  .post("/governance/resolution-inspections", ...route207.POST)
  .get("/governance/shareholder-classes", ...route208.GET)
  .post("/governance/shareholder-classes", ...route208.POST)
  .get("/governance/shareholder-inspections", ...route209.GET)
  .post("/governance/shareholder-inspections", ...route209.POST)
  .get("/governance/shareholder-movements", ...route210.GET)
  .post("/governance/shareholder-movements", ...route210.POST)
  .get("/governance/shareholder-register", ...route211.GET)
  .get("/governance/shareholders", ...route214.GET)
  .post("/governance/shareholders", ...route214.POST)
  .get("/governance/shareholders/:shareholder", ...route213.GET)
  .post("/governance/shareholders/:shareholder/links", ...route212.POST)
  .get("/governance/written-resolutions", ...route217.GET)
  .post("/governance/written-resolutions", ...route217.POST)
  .get("/governance/written-resolutions/:writtenResolution", ...route216.GET)
  .post("/governance/written-resolutions/:writtenResolution/consents", ...route215.POST)
  .get("/knowledge/announcements", ...route221.GET)
  .post("/knowledge/announcements", ...route221.POST)
  .delete("/knowledge/announcements/:announcement", ...route220.DELETE)
  .get("/knowledge/announcements/:announcement/acknowledgments", ...route218.GET)
  .post("/knowledge/announcements/:announcement/acknowledgments", ...route218.POST)
  .post("/knowledge/announcements/:announcement/reminders", ...route219.POST)
  .get("/knowledge/documents", ...route223.GET)
  .post("/knowledge/documents", ...route223.POST)
  .delete("/knowledge/documents/:document", ...route222.DELETE)

const routePart33 = createRouteApp()
  .get("/marketing/campaigns", ...route229.GET)
  .post("/marketing/campaigns", ...route229.POST)
  .get("/marketing/campaigns/members", ...route227.GET)
  .post("/marketing/campaigns/members", ...route227.POST)
  .post("/marketing/campaigns/members/additions", ...route226.POST)
  .get("/marketing/campaigns/summaries", ...route228.GET)
  .delete("/marketing/campaigns/:campaign", ...route225.DELETE)
  .delete("/marketing/campaigns/:campaign/members/:type/:record", ...route224.DELETE)
  .get("/marketing/leads", ...route231.GET)
  .post("/marketing/leads", ...route231.POST)
  .delete("/marketing/leads/:lead", ...route230.DELETE)
  .get("/safety/accidents", ...route233.GET)
  .post("/safety/accidents", ...route233.POST)
  .get("/safety/accidents/reports", ...route232.GET)
  .post("/safety/accidents/reports", ...route232.POST)
  .get("/safety/committees", ...route235.GET)
  .post("/safety/committees", ...route235.POST)
  .get("/safety/committees/meetings", ...route234.GET)
  .post("/safety/committees/meetings", ...route234.POST)
  .get("/safety/driving/alcohol-checks", ...route236.GET)
  .post("/safety/driving/alcohol-checks", ...route236.POST)
  .get("/safety/driving/detectors", ...route237.GET)
  .post("/safety/driving/detectors", ...route237.POST)
  .get("/safety/driving/logs", ...route238.GET)
  .post("/safety/driving/logs", ...route238.POST)
  .get("/safety/driving/maintenances", ...route239.GET)
  .post("/safety/driving/maintenances", ...route239.POST)
  .get("/safety/driving/managers", ...route240.GET)
  .post("/safety/driving/managers", ...route240.POST)
  .get("/safety/health/access-events", ...route241.GET)
  .get("/safety/health/designations", ...route242.GET)
  .post("/safety/health/designations", ...route242.POST)
  .get("/safety/health/records", ...route244.GET)
  .post("/safety/health/records", ...route244.POST)
  .get("/safety/health/records/:record", ...route243.GET)
  .get("/support/inquiries", ...route250.GET)
  .post("/support/inquiries", ...route250.POST)
  .get("/support/inquiries/disclosure", ...route249.GET)
  .get("/support/inquiries/:inquiry/entries", ...route245.GET)
  .post("/support/inquiries/:inquiry/entries", ...route245.POST)
  .post("/support/inquiries/:inquiry/erasure", ...route246.POST)
  .get("/support/inquiries/:inquiry/harassment", ...route247.GET)
  .post("/support/inquiries/:inquiry/harassment", ...route247.POST)
  .get("/support/inquiries/:inquiry/links", ...route248.GET)
  .post("/support/inquiries/:inquiry/links", ...route248.POST)
  .get("/system/accounts", ...route258.GET)
  .post("/system/accounts", ...route258.POST)
  .get("/system/accounts/:accountId", ...route257.GET)

const routePart34 = createRouteApp()
  .patch("/system/accounts/:accountId", ...route257.PATCH)
  .get("/system/accounts/:accountId/identities", ...route252.GET)
  .post("/system/accounts/:accountId/identities", ...route252.POST)
  .get("/system/accounts/:accountId/identities/:identityId", ...route251.GET)
  .delete("/system/accounts/:accountId/identities/:identityId", ...route251.DELETE)
  .post("/system/accounts/:accountId/passkey-enrollments", ...route253.POST)
  .patch("/system/accounts/:accountId/password-credentials", ...route254.PATCH)
  .get("/system/accounts/:accountId/role-bindings", ...route256.GET)
  .post("/system/accounts/:accountId/role-bindings", ...route256.POST)
  .delete("/system/accounts/:accountId/role-bindings/:bindingId", ...route255.DELETE)
  .post("/system/attachments", ...route263.POST)
  .post("/system/attachments/purge-unlinked", ...route262.POST)
  .get("/system/attachments/:attachmentId", ...route261.GET)
  .get("/system/attachments/:attachmentId/preservations", ...route260.GET)
  .post("/system/attachments/:attachmentId/preservations", ...route260.POST)
  .post("/system/attachments/:attachmentId/preservations/:preservationId/release", ...route259.POST)
  .get("/system/audit-disclosure-policies", ...route264.GET)
  .post("/system/audit-disclosure-policies", ...route264.POST)
  .get("/system/audit-events", ...route266.GET)
  .get("/system/audit-events/:eventId", ...route265.GET)
  .post("/system/auth/password/reset", ...route267.POST)
  .patch("/system/auth/password/reset", ...route267.PATCH)
  .get("/system/batch-jobs", ...route268.GET)
  .post("/system/bootstrap", ...route269.POST)
  .get("/system/connectors", ...route271.GET)
  .post("/system/connectors", ...route271.POST)
  .patch("/system/connectors/:connectorId", ...route270.PATCH)
  .get("/system/health", ...route272.GET)
  .post("/system/machine-sessions", ...route273.POST)
  .get("/system/notifications", ...route275.GET)
  .post("/system/notifications", ...route275.POST)
  .patch("/system/notifications", ...route275.PATCH)
  .get("/system/notifications/unread-count", ...route276.GET)
  .get("/system/notifications/:notification", ...route274.GET)
  .patch("/system/notifications/:notification", ...route274.PATCH)
  .delete("/system/notifications/:notification", ...route274.DELETE)
  .post("/system/passkey-recoveries", ...route277.POST)
  .get("/system/permission-definitions", ...route278.GET)
  .get("/system/principals", ...route282.GET)
  .post("/system/principals", ...route282.POST)
  .get("/system/principals/:principalId", ...route281.GET)
  .patch("/system/principals/:principalId", ...route281.PATCH)
  .get("/system/principals/:principalId/machine-credentials", ...route280.GET)
  .post("/system/principals/:principalId/machine-credentials", ...route280.POST)
  .delete("/system/principals/:principalId/machine-credentials/:credentialId", ...route279.DELETE)
  .get("/system/proposals/:number/versions/:version", ...route283.GET)
  .get("/system/roles", ...route285.GET)
  .post("/system/roles", ...route285.POST)

const routePart35 = createRouteApp()
  .get("/system/roles/:roleId", ...route284.GET)
  .patch("/system/roles/:roleId", ...route284.PATCH)
  .delete("/system/roles/:roleId", ...route284.DELETE)
  .post("/system/step-up-grants", ...route286.POST)
  .get("/talent/development", ...route288.GET)
  .post("/talent/development", ...route288.POST)
  .delete("/talent/development/:development", ...route287.DELETE)
  .get("/talent/meetings", ...route290.GET)
  .post("/talent/meetings", ...route290.POST)
  .delete("/talent/meetings/:meeting", ...route289.DELETE)
  .get("/talent/recognition", ...route292.GET)
  .post("/talent/recognition", ...route292.POST)
  .delete("/talent/recognition/:recognition", ...route291.DELETE)
  .get("/talent/recruitments/applications", ...route293.GET)
  .post("/talent/recruitments/applications", ...route293.POST)
  .get("/talent/recruitments/erasures", ...route294.GET)
  .post("/talent/recruitments/erasures", ...route294.POST)
  .get("/talent/recruitments/postings", ...route295.GET)
  .post("/talent/recruitments/postings", ...route295.POST)
  .get("/talent/responses", ...route297.GET)
  .post("/talent/responses", ...route297.POST)
  .delete("/talent/responses/:response", ...route296.DELETE)
  .get("/talent/reviews/cycles", ...route299.GET)
  .post("/talent/reviews/cycles", ...route299.POST)
  .get("/talent/reviews/cycles/:cycle", ...route298.GET)
  .get("/talent/reviews/sheets", ...route303.GET)
  .post("/talent/reviews/sheets", ...route303.POST)
  .get("/talent/reviews/sheets/:sheet", ...route302.GET)
  .post("/talent/reviews/sheets/:sheet/commands", ...route300.POST)
  .get("/talent/reviews/sheets/:sheet/history", ...route301.GET)
  .get("/talent/surveys", ...route305.GET)
  .post("/talent/surveys", ...route305.POST)
  .delete("/talent/surveys/:survey", ...route304.DELETE)
  .get("/work/plans/phases", ...route308.GET)
  .post("/work/plans/phases", ...route308.POST)
  .delete("/work/plans/phases/:phase", ...route307.DELETE)
  .get("/work/plans/phases/:phase/impact", ...route306.GET)
  .get("/work/plans/reports", ...route310.GET)
  .post("/work/plans/reports", ...route310.POST)
  .delete("/work/plans/reports/:report", ...route309.DELETE)
  .get("/work/projects", ...route312.GET)
  .post("/work/projects", ...route312.POST)
  .delete("/work/projects/:record", ...route311.DELETE)
  .get("/work/routines/definitions", ...route315.GET)
  .post("/work/routines/definitions", ...route315.POST)
  .delete("/work/routines/definitions/:slug", ...route314.DELETE)
  .post("/work/routines/definitions/:slug/replacement", ...route313.POST)
  .get("/work/routines/runs", ...route317.GET)

const routePart36 = createRouteApp()
  .post("/work/routines/runs", ...route317.POST)
  .delete("/work/routines/runs/:run", ...route316.DELETE)
  .get("/work/tasks", ...route329.GET)
  .post("/work/tasks", ...route329.POST)
  .get("/work/tasks/:task", ...route328.GET)
  .delete("/work/tasks/:task", ...route328.DELETE)
  .post("/work/tasks/:task/accept", ...route318.POST)
  .post("/work/tasks/:task/approve", ...route319.POST)
  .post("/work/tasks/:task/cancel", ...route320.POST)
  .get("/work/tasks/:task/evidence/:attachmentId", ...route321.GET)
  .post("/work/tasks/:task/handovers", ...route324.POST)
  .post("/work/tasks/:task/handovers/accept", ...route322.POST)
  .post("/work/tasks/:task/handovers/decline", ...route323.POST)
  .get("/work/tasks/:task/history", ...route325.GET)
  .post("/work/tasks/:task/results", ...route326.POST)
  .post("/work/tasks/:task/return", ...route327.POST)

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
