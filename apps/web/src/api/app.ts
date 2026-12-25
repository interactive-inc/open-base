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
import * as route41 from "@/routes/catalog.price-lists"
import * as route40 from "@/routes/catalog.price-lists.$priceList"
import * as route45 from "@/routes/commerce.activities"
import * as route42 from "@/routes/commerce.activities.$activity"
import * as route43 from "@/routes/commerce.activities.counts"
import * as route44 from "@/routes/commerce.activities.summaries"
import * as route46 from "@/routes/commerce.contracts"
import * as route48 from "@/routes/commerce.inventory.items"
import * as route47 from "@/routes/commerce.inventory.items.$item"
import * as route50 from "@/routes/commerce.inventory.locations"
import * as route49 from "@/routes/commerce.inventory.locations.$location"
import * as route51 from "@/routes/commerce.inventory.movements"
import * as route52 from "@/routes/commerce.inventory.on-hand"
import * as route53 from "@/routes/commerce.inventory.stocktakes"
import * as route54 from "@/routes/commerce.inventory.valuation"
import * as route58 from "@/routes/commerce.opportunities"
import * as route55 from "@/routes/commerce.opportunities.$opportunity"
import * as route57 from "@/routes/commerce.opportunities.stages"
import * as route56 from "@/routes/commerce.opportunities.stages.$stage"
import * as route59 from "@/routes/commerce.orders"
import * as route60 from "@/routes/commerce.purchases"
import * as route61 from "@/routes/commerce.quotations"
import * as route66 from "@/routes/commerce.targets"
import * as route63 from "@/routes/commerce.targets.$target"
import * as route62 from "@/routes/commerce.targets.$target.outlook"
import * as route65 from "@/routes/commerce.targets.snapshots"
import * as route64 from "@/routes/commerce.targets.snapshots.$snapshot"
import * as route67 from "@/routes/company.account-directory"
import * as route68 from "@/routes/company.account-employee-links"
import * as route77 from "@/routes/company.application-requests"
import * as route73 from "@/routes/company.application-requests.$applicationRequest"
import * as route69 from "@/routes/company.application-requests.$applicationRequest.approve"
import * as route70 from "@/routes/company.application-requests.$applicationRequest.reassign-workflow-step"
import * as route71 from "@/routes/company.application-requests.$applicationRequest.reject"
import * as route72 from "@/routes/company.application-requests.$applicationRequest.resubmit"
import * as route74 from "@/routes/company.application-requests.admin"
import * as route75 from "@/routes/company.application-requests.inbox"
import * as route76 from "@/routes/company.application-requests.me"
import * as route78 from "@/routes/company.application-requests.workflow-repairs"
import * as route81 from "@/routes/company.application-templates"
import * as route79 from "@/routes/company.application-templates.$code"
import * as route80 from "@/routes/company.application-templates.$code.workflow"
import * as route83 from "@/routes/company.approval-delegations"
import * as route82 from "@/routes/company.approval-delegations.$approvalDelegation"
import * as route84 from "@/routes/company.audit-event-exports"
import * as route86 from "@/routes/company.audit-events"
import * as route85 from "@/routes/company.audit-events.$eventId"
import * as route87 from "@/routes/company.authority-resolutions"
import * as route88 from "@/routes/company.bootstrap"
import * as route89 from "@/routes/company.capabilities"
import * as route90 from "@/routes/company.changes"
import * as route91 from "@/routes/company.current-profile"
import * as route93 from "@/routes/company.dashboard"
import * as route92 from "@/routes/company.dashboard.management"
import * as route94 from "@/routes/company.definitions"
import * as route96 from "@/routes/company.employee-directory"
import * as route95 from "@/routes/company.employee-directory.$code"
import * as route97 from "@/routes/company.employee-lifecycle.$code.events"
import * as route98 from "@/routes/company.employee-lifecycle.$code.state"
import * as route99 from "@/routes/company.employee-registrations"
import * as route100 from "@/routes/company.employees"
import * as route101 from "@/routes/company.employment-start-corrections"
import * as route102 from "@/routes/company.employments"
import * as route103 from "@/routes/company.external-identity-imports"
import * as route104 from "@/routes/company.features"
import * as route105 from "@/routes/company.grade-assignment-history"
import * as route106 from "@/routes/company.inbox.counts"
import * as route107 from "@/routes/company.my-direct-reports"
import * as route108 from "@/routes/company.my-organization-units"
import * as route109 from "@/routes/company.my-profile"
import * as route110 from "@/routes/company.my-unit-access"
import * as route111 from "@/routes/company.notifications"
import * as route112 from "@/routes/company.officers"
import * as route113 from "@/routes/company.organization-changes"
import * as route114 from "@/routes/company.organization-profile"
import * as route115 from "@/routes/company.organization-snapshots"
import * as route116 from "@/routes/company.organization-tree"
import * as route119 from "@/routes/company.organization-units"
import * as route118 from "@/routes/company.organization-units.$code"
import * as route117 from "@/routes/company.organization-units.$code.members"
import * as route120 from "@/routes/company.people"
import * as route121 from "@/routes/company.person-external-accounts"
import * as route123 from "@/routes/company.personal-data-erasure-requests"
import * as route122 from "@/routes/company.personal-data-erasure-requests.$personalDataErasureRequest.execute"
import * as route124 from "@/routes/company.personnel-action-events"
import * as route125 from "@/routes/company.personnel-action-executions"
import * as route126 from "@/routes/company.personnel-action-requests"
import * as route127 from "@/routes/company.personnel-actions"
import * as route128 from "@/routes/company.personnel-annotations"
import * as route129 from "@/routes/company.profile"
import * as route130 from "@/routes/company.reporting-lines.$employeeCode"
import * as route131 from "@/routes/company.resource-history.$type.$resource"
import * as route132 from "@/routes/company.unit-roles"
import * as route137 from "@/routes/company.units"
import * as route136 from "@/routes/company.units.$unit"
import * as route133 from "@/routes/company.units.$unit.members.$account"
import * as route134 from "@/routes/company.units.$unit.privacy"
import * as route135 from "@/routes/company.units.$unit.roles.$role"
import * as route138 from "@/routes/compliance.incident-deadlines"
import * as route144 from "@/routes/compliance.incidents"
import * as route143 from "@/routes/compliance.incidents.$incident"
import * as route139 from "@/routes/compliance.incidents.$incident.entries"
import * as route140 from "@/routes/compliance.incidents.$incident.judgments"
import * as route141 from "@/routes/compliance.incidents.$incident.reminders"
import * as route142 from "@/routes/compliance.incidents.$incident.reports"
import * as route145 from "@/routes/compliance.privacy-notices"
import * as route146 from "@/routes/compliance.privacy-provisions"
import * as route151 from "@/routes/compliance.privacy-requests"
import * as route147 from "@/routes/compliance.privacy-requests.$privacyRequest.actions"
import * as route148 from "@/routes/compliance.privacy-requests.$privacyRequest.disclosures"
import * as route149 from "@/routes/compliance.privacy-requests.$privacyRequest.erasures"
import * as route150 from "@/routes/compliance.privacy-requests.$privacyRequest.verifications"
import * as route152 from "@/routes/compliance.whistleblowing-access-events"
import * as route153 from "@/routes/compliance.whistleblowing-designations"
import * as route154 from "@/routes/compliance.whistleblowing-entries"
import * as route155 from "@/routes/compliance.whistleblowing-exclusions"
import * as route156 from "@/routes/compliance.whistleblowing-follow-ups"
import * as route157 from "@/routes/compliance.whistleblowing-handlers"
import * as route158 from "@/routes/compliance.whistleblowing-notices"
import * as route159 from "@/routes/compliance.whistleblowing-report-contents"
import * as route160 from "@/routes/compliance.whistleblowing-report-revisions"
import * as route161 from "@/routes/compliance.whistleblowing-reports"
import * as route162 from "@/routes/compliance.whistleblowing-submissions"
import * as route163 from "@/routes/compliance.whistleblowing-summaries"
import * as route169 from "@/routes/external.affiliations"
import * as route168 from "@/routes/external.affiliations.$affiliation"
import * as route165 from "@/routes/external.affiliations.$affiliation.notes"
import * as route164 from "@/routes/external.affiliations.$affiliation.notes.$note"
import * as route167 from "@/routes/external.affiliations.$affiliation.roles"
import * as route166 from "@/routes/external.affiliations.$affiliation.roles.$role"
import * as route171 from "@/routes/external.bank-accounts"
import * as route170 from "@/routes/external.bank-accounts.$bankAccount"
import * as route173 from "@/routes/external.contacts"
import * as route172 from "@/routes/external.contacts.$contact"
import * as route175 from "@/routes/external.counterparties"
import * as route174 from "@/routes/external.counterparties.$counterparty"
import * as route177 from "@/routes/external.credit-limits"
import * as route176 from "@/routes/external.credit-limits.effective"
import * as route185 from "@/routes/external.organizations"
import * as route183 from "@/routes/external.organizations.$organization"
import * as route178 from "@/routes/external.organizations.$organization.chart"
import * as route180 from "@/routes/external.organizations.$organization.departments"
import * as route179 from "@/routes/external.organizations.$organization.departments.$department"
import * as route182 from "@/routes/external.organizations.$organization.notes"
import * as route181 from "@/routes/external.organizations.$organization.notes.$note"
import * as route184 from "@/routes/external.organizations.registrations"
import * as route190 from "@/routes/external.people"
import * as route188 from "@/routes/external.people.$person"
import * as route187 from "@/routes/external.people.$person.notes"
import * as route186 from "@/routes/external.people.$person.notes.$note"
import * as route189 from "@/routes/external.people.registrations"
import * as route192 from "@/routes/external.screenings"
import * as route191 from "@/routes/external.screenings.$screening"
import * as route198 from "@/routes/goal.objectives"
import * as route193 from "@/routes/goal.objectives.$objective"
import * as route195 from "@/routes/goal.objectives.indicators"
import * as route194 from "@/routes/goal.objectives.indicators.$indicator"
import * as route197 from "@/routes/goal.objectives.measurements"
import * as route196 from "@/routes/goal.objectives.measurements.$measurement"
import * as route203 from "@/routes/governance.meetings"
import * as route202 from "@/routes/governance.meetings.$meeting"
import * as route199 from "@/routes/governance.meetings.$meeting.minutes"
import * as route200 from "@/routes/governance.meetings.$meeting.resolutions"
import * as route201 from "@/routes/governance.meetings.$meeting.signatures"
import * as route207 from "@/routes/governance.regulations"
import * as route204 from "@/routes/governance.regulations.$regulation.acknowledgments"
import * as route205 from "@/routes/governance.regulations.$regulation.events"
import * as route206 from "@/routes/governance.regulations.effective"
import * as route208 from "@/routes/governance.resolution-articles"
import * as route209 from "@/routes/governance.resolution-inspections"
import * as route210 from "@/routes/governance.shareholder-classes"
import * as route211 from "@/routes/governance.shareholder-inspections"
import * as route212 from "@/routes/governance.shareholder-movements"
import * as route213 from "@/routes/governance.shareholder-register"
import * as route216 from "@/routes/governance.shareholders"
import * as route215 from "@/routes/governance.shareholders.$shareholder"
import * as route214 from "@/routes/governance.shareholders.$shareholder.links"
import * as route219 from "@/routes/governance.written-resolutions"
import * as route218 from "@/routes/governance.written-resolutions.$writtenResolution"
import * as route217 from "@/routes/governance.written-resolutions.$writtenResolution.consents"
import * as route223 from "@/routes/knowledge.announcements"
import * as route222 from "@/routes/knowledge.announcements.$announcement"
import * as route220 from "@/routes/knowledge.announcements.$announcement.acknowledgments"
import * as route221 from "@/routes/knowledge.announcements.$announcement.reminders"
import * as route225 from "@/routes/knowledge.documents"
import * as route224 from "@/routes/knowledge.documents.$document"
import * as route231 from "@/routes/marketing.campaigns"
import * as route227 from "@/routes/marketing.campaigns.$campaign"
import * as route226 from "@/routes/marketing.campaigns.$campaign.members.$type.$record"
import * as route229 from "@/routes/marketing.campaigns.members"
import * as route228 from "@/routes/marketing.campaigns.members.additions"
import * as route230 from "@/routes/marketing.campaigns.summaries"
import * as route233 from "@/routes/marketing.leads"
import * as route232 from "@/routes/marketing.leads.$lead"
import * as route235 from "@/routes/safety.accidents"
import * as route234 from "@/routes/safety.accidents.reports"
import * as route237 from "@/routes/safety.committees"
import * as route236 from "@/routes/safety.committees.meetings"
import * as route238 from "@/routes/safety.driving.alcohol-checks"
import * as route239 from "@/routes/safety.driving.detectors"
import * as route240 from "@/routes/safety.driving.logs"
import * as route241 from "@/routes/safety.driving.maintenances"
import * as route242 from "@/routes/safety.driving.managers"
import * as route243 from "@/routes/safety.health.access-events"
import * as route244 from "@/routes/safety.health.designations"
import * as route246 from "@/routes/safety.health.records"
import * as route245 from "@/routes/safety.health.records.$record"
import * as route252 from "@/routes/support.inquiries"
import * as route247 from "@/routes/support.inquiries.$inquiry.entries"
import * as route248 from "@/routes/support.inquiries.$inquiry.erasure"
import * as route249 from "@/routes/support.inquiries.$inquiry.harassment"
import * as route250 from "@/routes/support.inquiries.$inquiry.links"
import * as route251 from "@/routes/support.inquiries.disclosure"
import * as route260 from "@/routes/system.accounts"
import * as route259 from "@/routes/system.accounts.$accountId"
import * as route254 from "@/routes/system.accounts.$accountId.identities"
import * as route253 from "@/routes/system.accounts.$accountId.identities.$identityId"
import * as route255 from "@/routes/system.accounts.$accountId.passkey-enrollments"
import * as route256 from "@/routes/system.accounts.$accountId.password-credentials"
import * as route258 from "@/routes/system.accounts.$accountId.role-bindings"
import * as route257 from "@/routes/system.accounts.$accountId.role-bindings.$bindingId"
import * as route265 from "@/routes/system.attachments"
import * as route263 from "@/routes/system.attachments.$attachmentId"
import * as route262 from "@/routes/system.attachments.$attachmentId.preservations"
import * as route261 from "@/routes/system.attachments.$attachmentId.preservations.$preservationId.release"
import * as route264 from "@/routes/system.attachments.purge-unlinked"
import * as route266 from "@/routes/system.audit-disclosure-policies"
import * as route268 from "@/routes/system.audit-events"
import * as route267 from "@/routes/system.audit-events.$eventId"
import * as route269 from "@/routes/system.auth.password.reset"
import * as route270 from "@/routes/system.batch-jobs"
import * as route271 from "@/routes/system.bootstrap"
import * as route273 from "@/routes/system.connectors"
import * as route272 from "@/routes/system.connectors.$connectorId"
import * as route274 from "@/routes/system.health"
import * as route275 from "@/routes/system.machine-sessions"
import * as route277 from "@/routes/system.notifications"
import * as route276 from "@/routes/system.notifications.$notification"
import * as route278 from "@/routes/system.notifications.unread-count"
import * as route279 from "@/routes/system.passkey-recoveries"
import * as route280 from "@/routes/system.permission-definitions"
import * as route284 from "@/routes/system.principals"
import * as route283 from "@/routes/system.principals.$principalId"
import * as route282 from "@/routes/system.principals.$principalId.machine-credentials"
import * as route281 from "@/routes/system.principals.$principalId.machine-credentials.$credentialId"
import * as route285 from "@/routes/system.proposals.$number.versions.$version"
import * as route287 from "@/routes/system.roles"
import * as route286 from "@/routes/system.roles.$roleId"
import * as route288 from "@/routes/system.step-up-grants"
import * as route290 from "@/routes/talent.development"
import * as route289 from "@/routes/talent.development.$development"
import * as route292 from "@/routes/talent.meetings"
import * as route291 from "@/routes/talent.meetings.$meeting"
import * as route294 from "@/routes/talent.recognition"
import * as route293 from "@/routes/talent.recognition.$recognition"
import * as route295 from "@/routes/talent.recruitments.applications"
import * as route296 from "@/routes/talent.recruitments.erasures"
import * as route297 from "@/routes/talent.recruitments.postings"
import * as route299 from "@/routes/talent.responses"
import * as route298 from "@/routes/talent.responses.$response"
import * as route301 from "@/routes/talent.reviews.cycles"
import * as route300 from "@/routes/talent.reviews.cycles.$cycle"
import * as route305 from "@/routes/talent.reviews.sheets"
import * as route304 from "@/routes/talent.reviews.sheets.$sheet"
import * as route302 from "@/routes/talent.reviews.sheets.$sheet.commands"
import * as route303 from "@/routes/talent.reviews.sheets.$sheet.history"
import * as route307 from "@/routes/talent.surveys"
import * as route306 from "@/routes/talent.surveys.$survey"
import * as route310 from "@/routes/work.plans.phases"
import * as route309 from "@/routes/work.plans.phases.$phase"
import * as route308 from "@/routes/work.plans.phases.$phase.impact"
import * as route312 from "@/routes/work.plans.reports"
import * as route311 from "@/routes/work.plans.reports.$report"
import * as route314 from "@/routes/work.projects"
import * as route313 from "@/routes/work.projects.$record"
import * as route317 from "@/routes/work.routines.definitions"
import * as route316 from "@/routes/work.routines.definitions.$slug"
import * as route315 from "@/routes/work.routines.definitions.$slug.replacement"
import * as route319 from "@/routes/work.routines.runs"
import * as route318 from "@/routes/work.routines.runs.$run"
import * as route331 from "@/routes/work.tasks"
import * as route330 from "@/routes/work.tasks.$task"
import * as route320 from "@/routes/work.tasks.$task.accept"
import * as route321 from "@/routes/work.tasks.$task.approve"
import * as route322 from "@/routes/work.tasks.$task.cancel"
import * as route323 from "@/routes/work.tasks.$task.evidence.$attachmentId"
import * as route326 from "@/routes/work.tasks.$task.handovers"
import * as route324 from "@/routes/work.tasks.$task.handovers.accept"
import * as route325 from "@/routes/work.tasks.$task.handovers.decline"
import * as route327 from "@/routes/work.tasks.$task.history"
import * as route328 from "@/routes/work.tasks.$task.results"
import * as route329 from "@/routes/work.tasks.$task.return"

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
  .get("/catalog/price-lists", ...route41.GET)
  .post("/catalog/price-lists", ...route41.POST)
  .delete("/catalog/price-lists/:priceList", ...route40.DELETE)
  .get("/commerce/activities", ...route45.GET)
  .post("/commerce/activities", ...route45.POST)
  .get("/commerce/activities/counts", ...route43.GET)
  .get("/commerce/activities/summaries", ...route44.GET)
  .delete("/commerce/activities/:activity", ...route42.DELETE)
  .get("/commerce/contracts", ...route46.GET)
  .post("/commerce/contracts", ...route46.POST)
  .get("/commerce/inventory/items", ...route48.GET)
  .post("/commerce/inventory/items", ...route48.POST)
  .delete("/commerce/inventory/items/:item", ...route47.DELETE)
  .get("/commerce/inventory/locations", ...route50.GET)
  .post("/commerce/inventory/locations", ...route50.POST)
  .delete("/commerce/inventory/locations/:location", ...route49.DELETE)
  .get("/commerce/inventory/movements", ...route51.GET)
  .post("/commerce/inventory/movements", ...route51.POST)
  .get("/commerce/inventory/on-hand", ...route52.GET)
  .get("/commerce/inventory/stocktakes", ...route53.GET)
  .post("/commerce/inventory/stocktakes", ...route53.POST)
  .get("/commerce/inventory/valuation", ...route54.GET)
  .get("/commerce/opportunities", ...route58.GET)
  .post("/commerce/opportunities", ...route58.POST)
  .get("/commerce/opportunities/stages", ...route57.GET)
  .post("/commerce/opportunities/stages", ...route57.POST)
  .delete("/commerce/opportunities/stages/:stage", ...route56.DELETE)
  .delete("/commerce/opportunities/:opportunity", ...route55.DELETE)
  .get("/commerce/orders", ...route59.GET)
  .post("/commerce/orders", ...route59.POST)
  .get("/commerce/purchases", ...route60.GET)
  .post("/commerce/purchases", ...route60.POST)
  .get("/commerce/quotations", ...route61.GET)
  .post("/commerce/quotations", ...route61.POST)
  .get("/commerce/targets", ...route66.GET)
  .post("/commerce/targets", ...route66.POST)
  .get("/commerce/targets/snapshots", ...route65.GET)

const routePart2 = createRouteApp()
  .post("/commerce/targets/snapshots", ...route65.POST)
  .delete("/commerce/targets/snapshots/:snapshot", ...route64.DELETE)
  .delete("/commerce/targets/:target", ...route63.DELETE)
  .get("/commerce/targets/:target/outlook", ...route62.GET)
  .get("/company/account-directory", ...route67.GET)
  .get("/company/account-employee-links", ...route68.GET)
  .post("/company/account-employee-links", ...route68.POST)

const routePart3 = createRouteApp().get("/company/application-requests", ...route77.GET)

const routePart4 = createRouteApp().post("/company/application-requests", ...route77.POST)

const routePart5 = createRouteApp().get("/company/application-requests/admin", ...route74.GET)

const routePart6 = createRouteApp().get("/company/application-requests/inbox", ...route75.GET)

const routePart7 = createRouteApp().get("/company/application-requests/me", ...route76.GET)

const routePart8 = createRouteApp().get(
  "/company/application-requests/workflow-repairs",
  ...route78.GET,
)

const routePart9 = createRouteApp().get(
  "/company/application-requests/:applicationRequest",
  ...route73.GET,
)

const routePart10 = createRouteApp().put(
  "/company/application-requests/:applicationRequest",
  ...route73.PUT,
)

const routePart11 = createRouteApp().delete(
  "/company/application-requests/:applicationRequest",
  ...route73.DELETE,
)

const routePart12 = createRouteApp().post(
  "/company/application-requests/:applicationRequest/approve",
  ...route69.POST,
)

const routePart13 = createRouteApp().post(
  "/company/application-requests/:applicationRequest/reassign-workflow-step",
  ...route70.POST,
)

const routePart14 = createRouteApp().post(
  "/company/application-requests/:applicationRequest/reject",
  ...route71.POST,
)

const routePart15 = createRouteApp().post(
  "/company/application-requests/:applicationRequest/resubmit",
  ...route72.POST,
)

const routePart16 = createRouteApp().get("/company/application-templates", ...route81.GET)

const routePart17 = createRouteApp().post("/company/application-templates", ...route81.POST)

const routePart18 = createRouteApp().get("/company/application-templates/:code", ...route79.GET)

const routePart19 = createRouteApp().put("/company/application-templates/:code", ...route79.PUT)

const routePart20 = createRouteApp().delete(
  "/company/application-templates/:code",
  ...route79.DELETE,
)

const routePart21 = createRouteApp().get(
  "/company/application-templates/:code/workflow",
  ...route80.GET,
)

const routePart22 = createRouteApp().put(
  "/company/application-templates/:code/workflow",
  ...route80.PUT,
)

const routePart23 = createRouteApp().get("/company/approval-delegations", ...route83.GET)

const routePart24 = createRouteApp().post("/company/approval-delegations", ...route83.POST)

const routePart25 = createRouteApp().delete(
  "/company/approval-delegations/:approvalDelegation",
  ...route82.DELETE,
)

const routePart26 = createRouteApp()
  .post("/company/audit-event-exports", ...route84.POST)
  .get("/company/audit-events", ...route86.GET)
  .get("/company/audit-events/:eventId", ...route85.GET)
  .post("/company/authority-resolutions", ...route87.POST)
  .post("/company/bootstrap", ...route88.POST)
  .get("/company/capabilities", ...route89.GET)
  .get("/company/changes", ...route90.GET)
  .get("/company/current-profile", ...route91.GET)
  .get("/company/dashboard", ...route93.GET)
  .get("/company/dashboard/management", ...route92.GET)
  .get("/company/definitions", ...route94.GET)
  .post("/company/definitions", ...route94.POST)
  .get("/company/employee-directory", ...route96.GET)
  .get("/company/employee-directory/:code", ...route95.GET)
  .put("/company/employee-directory/:code", ...route95.PUT)
  .get("/company/employee-lifecycle/:code/events", ...route97.GET)
  .get("/company/employee-lifecycle/:code/state", ...route98.GET)
  .post("/company/employee-registrations", ...route99.POST)
  .get("/company/employees", ...route100.GET)
  .post("/company/employees", ...route100.POST)
  .get("/company/employment-start-corrections", ...route101.GET)
  .post("/company/employment-start-corrections", ...route101.POST)
  .get("/company/employments", ...route102.GET)
  .post("/company/employments", ...route102.POST)
  .post("/company/external-identity-imports", ...route103.POST)
  .get("/company/features", ...route104.GET)
  .get("/company/grade-assignment-history", ...route105.GET)
  .get("/company/inbox/counts", ...route106.GET)
  .get("/company/my-direct-reports", ...route107.GET)
  .get("/company/my-organization-units", ...route108.GET)
  .get("/company/my-profile", ...route109.GET)
  .put("/company/my-profile", ...route109.PUT)
  .get("/company/my-unit-access", ...route110.GET)
  .post("/company/notifications", ...route111.POST)
  .get("/company/officers", ...route112.GET)
  .post("/company/officers", ...route112.POST)
  .post("/company/organization-changes", ...route113.POST)
  .get("/company/organization-profile", ...route114.GET)
  .put("/company/organization-profile", ...route114.PUT)
  .get("/company/organization-snapshots", ...route115.GET)
  .get("/company/organization-tree", ...route116.GET)
  .get("/company/organization-units", ...route119.GET)
  .post("/company/organization-units", ...route119.POST)
  .get("/company/organization-units/:code", ...route118.GET)
  .put("/company/organization-units/:code", ...route118.PUT)
  .delete("/company/organization-units/:code", ...route118.DELETE)
  .get("/company/organization-units/:code/members", ...route117.GET)
  .get("/company/people", ...route120.GET)

const routePart27 = createRouteApp()
  .post("/company/people", ...route120.POST)
  .get("/company/person-external-accounts", ...route121.GET)
  .post("/company/person-external-accounts", ...route121.POST)
  .post("/company/personal-data-erasure-requests", ...route123.POST)
  .post(
    "/company/personal-data-erasure-requests/:personalDataErasureRequest/execute",
    ...route122.POST,
  )
  .get("/company/personnel-action-events", ...route124.GET)
  .post("/company/personnel-action-executions", ...route125.POST)

const routePart28 = createRouteApp().get("/company/personnel-action-requests", ...route126.GET)

const routePart29 = createRouteApp().post("/company/personnel-action-requests", ...route126.POST)

const routePart30 = createRouteApp()
  .get("/company/personnel-actions", ...route127.GET)
  .get("/company/personnel-annotations", ...route128.GET)
  .get("/company/profile", ...route129.GET)
  .post("/company/profile", ...route129.POST)
  .get("/company/reporting-lines/:employeeCode", ...route130.GET)
  .get("/company/resource-history/:type/:resource", ...route131.GET)
  .get("/company/unit-roles", ...route132.GET)
  .get("/company/units", ...route137.GET)
  .post("/company/units", ...route137.POST)
  .get("/company/units/:unit", ...route136.GET)
  .put("/company/units/:unit", ...route136.PUT)
  .put("/company/units/:unit/members/:account", ...route133.PUT)
  .delete("/company/units/:unit/members/:account", ...route133.DELETE)
  .put("/company/units/:unit/privacy", ...route134.PUT)
  .put("/company/units/:unit/roles/:role", ...route135.PUT)
  .delete("/company/units/:unit/roles/:role", ...route135.DELETE)
  .get("/compliance/incident-deadlines", ...route138.GET)
  .get("/compliance/incidents", ...route144.GET)
  .post("/compliance/incidents", ...route144.POST)
  .get("/compliance/incidents/:incident", ...route143.GET)
  .get("/compliance/incidents/:incident/entries", ...route139.GET)
  .post("/compliance/incidents/:incident/entries", ...route139.POST)
  .post("/compliance/incidents/:incident/judgments", ...route140.POST)
  .post("/compliance/incidents/:incident/reminders", ...route141.POST)
  .post("/compliance/incidents/:incident/reports", ...route142.POST)
  .get("/compliance/privacy-notices", ...route145.GET)
  .post("/compliance/privacy-notices", ...route145.POST)
  .get("/compliance/privacy-provisions", ...route146.GET)
  .post("/compliance/privacy-provisions", ...route146.POST)
  .get("/compliance/privacy-requests", ...route151.GET)
  .post("/compliance/privacy-requests", ...route151.POST)
  .get("/compliance/privacy-requests/:privacyRequest/actions", ...route147.GET)
  .post("/compliance/privacy-requests/:privacyRequest/actions", ...route147.POST)
  .post("/compliance/privacy-requests/:privacyRequest/disclosures", ...route148.POST)
  .post("/compliance/privacy-requests/:privacyRequest/erasures", ...route149.POST)
  .get("/compliance/privacy-requests/:privacyRequest/verifications", ...route150.GET)
  .post("/compliance/privacy-requests/:privacyRequest/verifications", ...route150.POST)
  .get("/compliance/whistleblowing-access-events", ...route152.GET)
  .get("/compliance/whistleblowing-designations", ...route153.GET)
  .post("/compliance/whistleblowing-designations", ...route153.POST)
  .post("/compliance/whistleblowing-entries", ...route154.POST)
  .get("/compliance/whistleblowing-exclusions", ...route155.GET)
  .post("/compliance/whistleblowing-exclusions", ...route155.POST)
  .post("/compliance/whistleblowing-follow-ups", ...route156.POST)
  .get("/compliance/whistleblowing-handlers", ...route157.GET)
  .get("/compliance/whistleblowing-notices", ...route158.GET)
  .post("/compliance/whistleblowing-notices", ...route158.POST)
  .get("/compliance/whistleblowing-report-contents", ...route159.GET)

const routePart31 = createRouteApp()
  .post("/compliance/whistleblowing-report-revisions", ...route160.POST)
  .get("/compliance/whistleblowing-reports", ...route161.GET)
  .post("/compliance/whistleblowing-submissions", ...route162.POST)
  .get("/compliance/whistleblowing-summaries", ...route163.GET)
  .get("/external/affiliations", ...route169.GET)
  .post("/external/affiliations", ...route169.POST)
  .delete("/external/affiliations/:affiliation", ...route168.DELETE)
  .get("/external/affiliations/:affiliation/notes", ...route165.GET)
  .post("/external/affiliations/:affiliation/notes", ...route165.POST)
  .delete("/external/affiliations/:affiliation/notes/:note", ...route164.DELETE)
  .get("/external/affiliations/:affiliation/roles", ...route167.GET)
  .post("/external/affiliations/:affiliation/roles", ...route167.POST)
  .delete("/external/affiliations/:affiliation/roles/:role", ...route166.DELETE)
  .get("/external/bank-accounts", ...route171.GET)
  .post("/external/bank-accounts", ...route171.POST)
  .delete("/external/bank-accounts/:bankAccount", ...route170.DELETE)
  .get("/external/contacts", ...route173.GET)
  .post("/external/contacts", ...route173.POST)
  .delete("/external/contacts/:contact", ...route172.DELETE)
  .get("/external/counterparties", ...route175.GET)
  .post("/external/counterparties", ...route175.POST)
  .delete("/external/counterparties/:counterparty", ...route174.DELETE)
  .get("/external/credit-limits", ...route177.GET)
  .post("/external/credit-limits", ...route177.POST)
  .get("/external/credit-limits/effective", ...route176.GET)
  .get("/external/organizations", ...route185.GET)
  .post("/external/organizations", ...route185.POST)
  .post("/external/organizations/registrations", ...route184.POST)
  .delete("/external/organizations/:organization", ...route183.DELETE)
  .get("/external/organizations/:organization/chart", ...route178.GET)
  .get("/external/organizations/:organization/departments", ...route180.GET)
  .post("/external/organizations/:organization/departments", ...route180.POST)
  .delete("/external/organizations/:organization/departments/:department", ...route179.DELETE)
  .get("/external/organizations/:organization/notes", ...route182.GET)
  .post("/external/organizations/:organization/notes", ...route182.POST)
  .delete("/external/organizations/:organization/notes/:note", ...route181.DELETE)
  .get("/external/people", ...route190.GET)
  .post("/external/people", ...route190.POST)
  .post("/external/people/registrations", ...route189.POST)
  .delete("/external/people/:person", ...route188.DELETE)
  .get("/external/people/:person/notes", ...route187.GET)
  .post("/external/people/:person/notes", ...route187.POST)
  .delete("/external/people/:person/notes/:note", ...route186.DELETE)
  .get("/external/screenings", ...route192.GET)
  .post("/external/screenings", ...route192.POST)
  .delete("/external/screenings/:screening", ...route191.DELETE)
  .get("/goal/objectives", ...route198.GET)
  .post("/goal/objectives", ...route198.POST)

const routePart32 = createRouteApp()
  .get("/goal/objectives/indicators", ...route195.GET)
  .post("/goal/objectives/indicators", ...route195.POST)
  .delete("/goal/objectives/indicators/:indicator", ...route194.DELETE)
  .get("/goal/objectives/measurements", ...route197.GET)
  .post("/goal/objectives/measurements", ...route197.POST)
  .delete("/goal/objectives/measurements/:measurement", ...route196.DELETE)
  .delete("/goal/objectives/:objective", ...route193.DELETE)
  .get("/governance/meetings", ...route203.GET)
  .post("/governance/meetings", ...route203.POST)
  .get("/governance/meetings/:meeting", ...route202.GET)
  .post("/governance/meetings/:meeting/minutes", ...route199.POST)
  .post("/governance/meetings/:meeting/resolutions", ...route200.POST)
  .post("/governance/meetings/:meeting/signatures", ...route201.POST)
  .get("/governance/regulations", ...route207.GET)
  .post("/governance/regulations", ...route207.POST)
  .get("/governance/regulations/effective", ...route206.GET)
  .get("/governance/regulations/:regulation/acknowledgments", ...route204.GET)
  .post("/governance/regulations/:regulation/acknowledgments", ...route204.POST)
  .get("/governance/regulations/:regulation/events", ...route205.GET)
  .post("/governance/regulations/:regulation/events", ...route205.POST)
  .get("/governance/resolution-articles", ...route208.GET)
  .post("/governance/resolution-articles", ...route208.POST)
  .get("/governance/resolution-inspections", ...route209.GET)
  .post("/governance/resolution-inspections", ...route209.POST)
  .get("/governance/shareholder-classes", ...route210.GET)
  .post("/governance/shareholder-classes", ...route210.POST)
  .get("/governance/shareholder-inspections", ...route211.GET)
  .post("/governance/shareholder-inspections", ...route211.POST)
  .get("/governance/shareholder-movements", ...route212.GET)
  .post("/governance/shareholder-movements", ...route212.POST)
  .get("/governance/shareholder-register", ...route213.GET)
  .get("/governance/shareholders", ...route216.GET)
  .post("/governance/shareholders", ...route216.POST)
  .get("/governance/shareholders/:shareholder", ...route215.GET)
  .post("/governance/shareholders/:shareholder/links", ...route214.POST)
  .get("/governance/written-resolutions", ...route219.GET)
  .post("/governance/written-resolutions", ...route219.POST)
  .get("/governance/written-resolutions/:writtenResolution", ...route218.GET)
  .post("/governance/written-resolutions/:writtenResolution/consents", ...route217.POST)
  .get("/knowledge/announcements", ...route223.GET)
  .post("/knowledge/announcements", ...route223.POST)
  .delete("/knowledge/announcements/:announcement", ...route222.DELETE)
  .get("/knowledge/announcements/:announcement/acknowledgments", ...route220.GET)
  .post("/knowledge/announcements/:announcement/acknowledgments", ...route220.POST)
  .post("/knowledge/announcements/:announcement/reminders", ...route221.POST)
  .get("/knowledge/documents", ...route225.GET)
  .post("/knowledge/documents", ...route225.POST)
  .delete("/knowledge/documents/:document", ...route224.DELETE)

const routePart33 = createRouteApp()
  .get("/marketing/campaigns", ...route231.GET)
  .post("/marketing/campaigns", ...route231.POST)
  .get("/marketing/campaigns/members", ...route229.GET)
  .post("/marketing/campaigns/members", ...route229.POST)
  .post("/marketing/campaigns/members/additions", ...route228.POST)
  .get("/marketing/campaigns/summaries", ...route230.GET)
  .delete("/marketing/campaigns/:campaign", ...route227.DELETE)
  .delete("/marketing/campaigns/:campaign/members/:type/:record", ...route226.DELETE)
  .get("/marketing/leads", ...route233.GET)
  .post("/marketing/leads", ...route233.POST)
  .delete("/marketing/leads/:lead", ...route232.DELETE)
  .get("/safety/accidents", ...route235.GET)
  .post("/safety/accidents", ...route235.POST)
  .get("/safety/accidents/reports", ...route234.GET)
  .post("/safety/accidents/reports", ...route234.POST)
  .get("/safety/committees", ...route237.GET)
  .post("/safety/committees", ...route237.POST)
  .get("/safety/committees/meetings", ...route236.GET)
  .post("/safety/committees/meetings", ...route236.POST)
  .get("/safety/driving/alcohol-checks", ...route238.GET)
  .post("/safety/driving/alcohol-checks", ...route238.POST)
  .get("/safety/driving/detectors", ...route239.GET)
  .post("/safety/driving/detectors", ...route239.POST)
  .get("/safety/driving/logs", ...route240.GET)
  .post("/safety/driving/logs", ...route240.POST)
  .get("/safety/driving/maintenances", ...route241.GET)
  .post("/safety/driving/maintenances", ...route241.POST)
  .get("/safety/driving/managers", ...route242.GET)
  .post("/safety/driving/managers", ...route242.POST)
  .get("/safety/health/access-events", ...route243.GET)
  .get("/safety/health/designations", ...route244.GET)
  .post("/safety/health/designations", ...route244.POST)
  .get("/safety/health/records", ...route246.GET)
  .post("/safety/health/records", ...route246.POST)
  .get("/safety/health/records/:record", ...route245.GET)
  .get("/support/inquiries", ...route252.GET)
  .post("/support/inquiries", ...route252.POST)
  .get("/support/inquiries/disclosure", ...route251.GET)
  .get("/support/inquiries/:inquiry/entries", ...route247.GET)
  .post("/support/inquiries/:inquiry/entries", ...route247.POST)
  .post("/support/inquiries/:inquiry/erasure", ...route248.POST)
  .get("/support/inquiries/:inquiry/harassment", ...route249.GET)
  .post("/support/inquiries/:inquiry/harassment", ...route249.POST)
  .get("/support/inquiries/:inquiry/links", ...route250.GET)
  .post("/support/inquiries/:inquiry/links", ...route250.POST)
  .get("/system/accounts", ...route260.GET)
  .post("/system/accounts", ...route260.POST)
  .get("/system/accounts/:accountId", ...route259.GET)

const routePart34 = createRouteApp()
  .patch("/system/accounts/:accountId", ...route259.PATCH)
  .get("/system/accounts/:accountId/identities", ...route254.GET)
  .post("/system/accounts/:accountId/identities", ...route254.POST)
  .get("/system/accounts/:accountId/identities/:identityId", ...route253.GET)
  .delete("/system/accounts/:accountId/identities/:identityId", ...route253.DELETE)
  .post("/system/accounts/:accountId/passkey-enrollments", ...route255.POST)
  .patch("/system/accounts/:accountId/password-credentials", ...route256.PATCH)
  .get("/system/accounts/:accountId/role-bindings", ...route258.GET)
  .post("/system/accounts/:accountId/role-bindings", ...route258.POST)
  .delete("/system/accounts/:accountId/role-bindings/:bindingId", ...route257.DELETE)
  .post("/system/attachments", ...route265.POST)
  .post("/system/attachments/purge-unlinked", ...route264.POST)
  .get("/system/attachments/:attachmentId", ...route263.GET)
  .get("/system/attachments/:attachmentId/preservations", ...route262.GET)
  .post("/system/attachments/:attachmentId/preservations", ...route262.POST)
  .post("/system/attachments/:attachmentId/preservations/:preservationId/release", ...route261.POST)
  .get("/system/audit-disclosure-policies", ...route266.GET)
  .post("/system/audit-disclosure-policies", ...route266.POST)
  .get("/system/audit-events", ...route268.GET)
  .get("/system/audit-events/:eventId", ...route267.GET)
  .post("/system/auth/password/reset", ...route269.POST)
  .patch("/system/auth/password/reset", ...route269.PATCH)
  .get("/system/batch-jobs", ...route270.GET)
  .post("/system/bootstrap", ...route271.POST)
  .get("/system/connectors", ...route273.GET)
  .post("/system/connectors", ...route273.POST)
  .patch("/system/connectors/:connectorId", ...route272.PATCH)
  .get("/system/health", ...route274.GET)
  .post("/system/machine-sessions", ...route275.POST)
  .get("/system/notifications", ...route277.GET)
  .post("/system/notifications", ...route277.POST)
  .patch("/system/notifications", ...route277.PATCH)
  .get("/system/notifications/unread-count", ...route278.GET)
  .get("/system/notifications/:notification", ...route276.GET)
  .patch("/system/notifications/:notification", ...route276.PATCH)
  .delete("/system/notifications/:notification", ...route276.DELETE)
  .post("/system/passkey-recoveries", ...route279.POST)
  .get("/system/permission-definitions", ...route280.GET)
  .get("/system/principals", ...route284.GET)
  .post("/system/principals", ...route284.POST)
  .get("/system/principals/:principalId", ...route283.GET)
  .patch("/system/principals/:principalId", ...route283.PATCH)
  .get("/system/principals/:principalId/machine-credentials", ...route282.GET)
  .post("/system/principals/:principalId/machine-credentials", ...route282.POST)
  .delete("/system/principals/:principalId/machine-credentials/:credentialId", ...route281.DELETE)
  .get("/system/proposals/:number/versions/:version", ...route285.GET)
  .get("/system/roles", ...route287.GET)
  .post("/system/roles", ...route287.POST)

const routePart35 = createRouteApp()
  .get("/system/roles/:roleId", ...route286.GET)
  .patch("/system/roles/:roleId", ...route286.PATCH)
  .delete("/system/roles/:roleId", ...route286.DELETE)
  .post("/system/step-up-grants", ...route288.POST)
  .get("/talent/development", ...route290.GET)
  .post("/talent/development", ...route290.POST)
  .delete("/talent/development/:development", ...route289.DELETE)
  .get("/talent/meetings", ...route292.GET)
  .post("/talent/meetings", ...route292.POST)
  .delete("/talent/meetings/:meeting", ...route291.DELETE)
  .get("/talent/recognition", ...route294.GET)
  .post("/talent/recognition", ...route294.POST)
  .delete("/talent/recognition/:recognition", ...route293.DELETE)
  .get("/talent/recruitments/applications", ...route295.GET)
  .post("/talent/recruitments/applications", ...route295.POST)
  .get("/talent/recruitments/erasures", ...route296.GET)
  .post("/talent/recruitments/erasures", ...route296.POST)
  .get("/talent/recruitments/postings", ...route297.GET)
  .post("/talent/recruitments/postings", ...route297.POST)
  .get("/talent/responses", ...route299.GET)
  .post("/talent/responses", ...route299.POST)
  .delete("/talent/responses/:response", ...route298.DELETE)
  .get("/talent/reviews/cycles", ...route301.GET)
  .post("/talent/reviews/cycles", ...route301.POST)
  .get("/talent/reviews/cycles/:cycle", ...route300.GET)
  .get("/talent/reviews/sheets", ...route305.GET)
  .post("/talent/reviews/sheets", ...route305.POST)
  .get("/talent/reviews/sheets/:sheet", ...route304.GET)
  .post("/talent/reviews/sheets/:sheet/commands", ...route302.POST)
  .get("/talent/reviews/sheets/:sheet/history", ...route303.GET)
  .get("/talent/surveys", ...route307.GET)
  .post("/talent/surveys", ...route307.POST)
  .delete("/talent/surveys/:survey", ...route306.DELETE)
  .get("/work/plans/phases", ...route310.GET)
  .post("/work/plans/phases", ...route310.POST)
  .delete("/work/plans/phases/:phase", ...route309.DELETE)
  .get("/work/plans/phases/:phase/impact", ...route308.GET)
  .get("/work/plans/reports", ...route312.GET)
  .post("/work/plans/reports", ...route312.POST)
  .delete("/work/plans/reports/:report", ...route311.DELETE)
  .get("/work/projects", ...route314.GET)
  .post("/work/projects", ...route314.POST)
  .delete("/work/projects/:record", ...route313.DELETE)
  .get("/work/routines/definitions", ...route317.GET)
  .post("/work/routines/definitions", ...route317.POST)
  .delete("/work/routines/definitions/:slug", ...route316.DELETE)
  .post("/work/routines/definitions/:slug/replacement", ...route315.POST)
  .get("/work/routines/runs", ...route319.GET)

const routePart36 = createRouteApp()
  .post("/work/routines/runs", ...route319.POST)
  .delete("/work/routines/runs/:run", ...route318.DELETE)
  .get("/work/tasks", ...route331.GET)
  .post("/work/tasks", ...route331.POST)
  .get("/work/tasks/:task", ...route330.GET)
  .delete("/work/tasks/:task", ...route330.DELETE)
  .post("/work/tasks/:task/accept", ...route320.POST)
  .post("/work/tasks/:task/approve", ...route321.POST)
  .post("/work/tasks/:task/cancel", ...route322.POST)
  .get("/work/tasks/:task/evidence/:attachmentId", ...route323.GET)
  .post("/work/tasks/:task/handovers", ...route326.POST)
  .post("/work/tasks/:task/handovers/accept", ...route324.POST)
  .post("/work/tasks/:task/handovers/decline", ...route325.POST)
  .get("/work/tasks/:task/history", ...route327.GET)
  .post("/work/tasks/:task/results", ...route328.POST)
  .post("/work/tasks/:task/return", ...route329.POST)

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
