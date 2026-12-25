// このファイルは `pnpm run gen:app` が生成する。手で編集しない。
// ルートを足すときはsrc/routesへ置き、生成器を再実行する。
// middleware・エラーハンドラは手書きの api/app-base.ts が持つ。

import { createAppBase } from "@/api/app-base"
import { createRouteApp } from "@/api/http/create-route-app"
import * as route0 from "@/routes/accounting.billing-plans"
import * as route3 from "@/routes/accounting.budgets"
import * as route1 from "@/routes/accounting.budgets.$budget"
import * as route2 from "@/routes/accounting.budgets.$budget.variance"
import * as route5 from "@/routes/accounting.expenses"
import * as route4 from "@/routes/accounting.expenses.$expense.revisions.$revision.evidence.$attachmentId"
import * as route9 from "@/routes/accounting.fixed-assets"
import * as route6 from "@/routes/accounting.fixed-assets.$asset.schedule"
import * as route7 from "@/routes/accounting.fixed-assets.property-tax"
import * as route8 from "@/routes/accounting.fixed-assets.runs"
import * as route12 from "@/routes/accounting.invoices"
import * as route10 from "@/routes/accounting.invoices.payments"
import * as route11 from "@/routes/accounting.invoices.receivables"
import * as route13 from "@/routes/accounting.journals.accounts"
import * as route15 from "@/routes/accounting.journals.entries"
import * as route14 from "@/routes/accounting.journals.entries.$entry.revisions.$revision.evidence.$attachmentId"
import * as route16 from "@/routes/accounting.journals.ledgers"
import * as route17 from "@/routes/accounting.journals.periods"
import * as route18 from "@/routes/accounting.journals.trial-balances"
import * as route20 from "@/routes/accounting.revenue-schedules"
import * as route19 from "@/routes/accounting.revenue-schedules.totals"
import * as route21 from "@/routes/accounting.taxes.calculations"
import * as route22 from "@/routes/accounting.taxes.deductions"
import * as route23 from "@/routes/accounting.taxes.profiles"
import * as route24 from "@/routes/accounting.taxes.rules"
import * as route29 from "@/routes/app.collections"
import * as route25 from "@/routes/app.collections.exceptions"
import * as route26 from "@/routes/app.collections.grants"
import * as route27 from "@/routes/app.collections.inspect"
import * as route28 from "@/routes/app.collections.search"
import * as route31 from "@/routes/asset.bookings"
import * as route30 from "@/routes/asset.bookings.$booking"
import * as route33 from "@/routes/asset.equipment"
import * as route32 from "@/routes/asset.equipment.$equipment"
import * as route37 from "@/routes/asset.licenses"
import * as route34 from "@/routes/asset.licenses.$license"
import * as route36 from "@/routes/asset.licenses.assignments"
import * as route35 from "@/routes/asset.licenses.assignments.$assignment"
import * as route39 from "@/routes/asset.vehicles"
import * as route38 from "@/routes/asset.vehicles.$vehicle"
import * as route40 from "@/routes/attendance.leave"
import * as route41 from "@/routes/attendance.schedules"
import * as route42 from "@/routes/attendance.shifts"
import * as route44 from "@/routes/catalog.offerings"
import * as route43 from "@/routes/catalog.offerings.$offering"
import * as route46 from "@/routes/catalog.price-lists"
import * as route45 from "@/routes/catalog.price-lists.$priceList"
import * as route50 from "@/routes/commerce.activities"
import * as route47 from "@/routes/commerce.activities.$activity"
import * as route48 from "@/routes/commerce.activities.counts"
import * as route49 from "@/routes/commerce.activities.summaries"
import * as route52 from "@/routes/commerce.contracts"
import * as route51 from "@/routes/commerce.contracts.$contract.revisions.$revision.documents.$attachmentId"
import * as route54 from "@/routes/commerce.inventory.items"
import * as route53 from "@/routes/commerce.inventory.items.$item"
import * as route56 from "@/routes/commerce.inventory.locations"
import * as route55 from "@/routes/commerce.inventory.locations.$location"
import * as route57 from "@/routes/commerce.inventory.movements"
import * as route58 from "@/routes/commerce.inventory.on-hand"
import * as route59 from "@/routes/commerce.inventory.stocktakes"
import * as route60 from "@/routes/commerce.inventory.valuation"
import * as route64 from "@/routes/commerce.opportunities"
import * as route61 from "@/routes/commerce.opportunities.$opportunity"
import * as route63 from "@/routes/commerce.opportunities.stages"
import * as route62 from "@/routes/commerce.opportunities.stages.$stage"
import * as route65 from "@/routes/commerce.orders"
import * as route66 from "@/routes/commerce.purchases"
import * as route67 from "@/routes/commerce.quotations"
import * as route69 from "@/routes/commerce.signatures"
import * as route68 from "@/routes/commerce.signatures.$signature.revisions.$revision.documents.$attachmentId"
import * as route74 from "@/routes/commerce.targets"
import * as route71 from "@/routes/commerce.targets.$target"
import * as route70 from "@/routes/commerce.targets.$target.outlook"
import * as route73 from "@/routes/commerce.targets.snapshots"
import * as route72 from "@/routes/commerce.targets.snapshots.$snapshot"
import * as route75 from "@/routes/company.account-directory"
import * as route76 from "@/routes/company.account-employee-links"
import * as route85 from "@/routes/company.application-requests"
import * as route81 from "@/routes/company.application-requests.$applicationRequest"
import * as route77 from "@/routes/company.application-requests.$applicationRequest.approve"
import * as route78 from "@/routes/company.application-requests.$applicationRequest.reassign-workflow-step"
import * as route79 from "@/routes/company.application-requests.$applicationRequest.reject"
import * as route80 from "@/routes/company.application-requests.$applicationRequest.resubmit"
import * as route82 from "@/routes/company.application-requests.admin"
import * as route83 from "@/routes/company.application-requests.inbox"
import * as route84 from "@/routes/company.application-requests.me"
import * as route86 from "@/routes/company.application-requests.workflow-repairs"
import * as route89 from "@/routes/company.application-templates"
import * as route87 from "@/routes/company.application-templates.$code"
import * as route88 from "@/routes/company.application-templates.$code.workflow"
import * as route91 from "@/routes/company.approval-delegations"
import * as route90 from "@/routes/company.approval-delegations.$approvalDelegation"
import * as route92 from "@/routes/company.audit-event-exports"
import * as route94 from "@/routes/company.audit-events"
import * as route93 from "@/routes/company.audit-events.$eventId"
import * as route95 from "@/routes/company.authority-resolutions"
import * as route96 from "@/routes/company.bootstrap"
import * as route97 from "@/routes/company.capabilities"
import * as route98 from "@/routes/company.changes"
import * as route99 from "@/routes/company.current-profile"
import * as route101 from "@/routes/company.dashboard"
import * as route100 from "@/routes/company.dashboard.management"
import * as route102 from "@/routes/company.definitions"
import * as route104 from "@/routes/company.employee-directory"
import * as route103 from "@/routes/company.employee-directory.$code"
import * as route105 from "@/routes/company.employee-lifecycle.$code.events"
import * as route106 from "@/routes/company.employee-lifecycle.$code.state"
import * as route107 from "@/routes/company.employee-registrations"
import * as route108 from "@/routes/company.employees"
import * as route109 from "@/routes/company.employment-start-corrections"
import * as route110 from "@/routes/company.employments"
import * as route111 from "@/routes/company.external-identity-imports"
import * as route112 from "@/routes/company.features"
import * as route113 from "@/routes/company.grade-assignment-history"
import * as route114 from "@/routes/company.inbox.counts"
import * as route115 from "@/routes/company.my-direct-reports"
import * as route116 from "@/routes/company.my-organization-units"
import * as route117 from "@/routes/company.my-profile"
import * as route118 from "@/routes/company.my-unit-access"
import * as route119 from "@/routes/company.notifications"
import * as route120 from "@/routes/company.officers"
import * as route121 from "@/routes/company.organization-changes"
import * as route122 from "@/routes/company.organization-profile"
import * as route123 from "@/routes/company.organization-snapshots"
import * as route124 from "@/routes/company.organization-tree"
import * as route127 from "@/routes/company.organization-units"
import * as route126 from "@/routes/company.organization-units.$code"
import * as route125 from "@/routes/company.organization-units.$code.members"
import * as route128 from "@/routes/company.people"
import * as route129 from "@/routes/company.person-external-accounts"
import * as route131 from "@/routes/company.personal-data-erasure-requests"
import * as route130 from "@/routes/company.personal-data-erasure-requests.$personalDataErasureRequest.execute"
import * as route132 from "@/routes/company.personnel-action-events"
import * as route133 from "@/routes/company.personnel-action-executions"
import * as route134 from "@/routes/company.personnel-action-requests"
import * as route135 from "@/routes/company.personnel-actions"
import * as route136 from "@/routes/company.personnel-annotations"
import * as route137 from "@/routes/company.profile"
import * as route138 from "@/routes/company.reporting-lines.$employeeCode"
import * as route139 from "@/routes/company.resource-history.$type.$resource"
import * as route140 from "@/routes/company.unit-roles"
import * as route145 from "@/routes/company.units"
import * as route144 from "@/routes/company.units.$unit"
import * as route141 from "@/routes/company.units.$unit.members.$account"
import * as route142 from "@/routes/company.units.$unit.privacy"
import * as route143 from "@/routes/company.units.$unit.roles.$role"
import * as route146 from "@/routes/compliance.incident-deadlines"
import * as route152 from "@/routes/compliance.incidents"
import * as route151 from "@/routes/compliance.incidents.$incident"
import * as route147 from "@/routes/compliance.incidents.$incident.entries"
import * as route148 from "@/routes/compliance.incidents.$incident.judgments"
import * as route149 from "@/routes/compliance.incidents.$incident.reminders"
import * as route150 from "@/routes/compliance.incidents.$incident.reports"
import * as route153 from "@/routes/compliance.privacy-notices"
import * as route154 from "@/routes/compliance.privacy-provisions"
import * as route159 from "@/routes/compliance.privacy-requests"
import * as route155 from "@/routes/compliance.privacy-requests.$privacyRequest.actions"
import * as route156 from "@/routes/compliance.privacy-requests.$privacyRequest.disclosures"
import * as route157 from "@/routes/compliance.privacy-requests.$privacyRequest.erasures"
import * as route158 from "@/routes/compliance.privacy-requests.$privacyRequest.verifications"
import * as route160 from "@/routes/compliance.whistleblowing-access-events"
import * as route161 from "@/routes/compliance.whistleblowing-designations"
import * as route162 from "@/routes/compliance.whistleblowing-entries"
import * as route163 from "@/routes/compliance.whistleblowing-exclusions"
import * as route164 from "@/routes/compliance.whistleblowing-follow-ups"
import * as route165 from "@/routes/compliance.whistleblowing-handlers"
import * as route166 from "@/routes/compliance.whistleblowing-notices"
import * as route167 from "@/routes/compliance.whistleblowing-report-contents"
import * as route168 from "@/routes/compliance.whistleblowing-report-revisions"
import * as route169 from "@/routes/compliance.whistleblowing-reports"
import * as route170 from "@/routes/compliance.whistleblowing-submissions"
import * as route171 from "@/routes/compliance.whistleblowing-summaries"
import * as route177 from "@/routes/external.affiliations"
import * as route176 from "@/routes/external.affiliations.$affiliation"
import * as route173 from "@/routes/external.affiliations.$affiliation.notes"
import * as route172 from "@/routes/external.affiliations.$affiliation.notes.$note"
import * as route175 from "@/routes/external.affiliations.$affiliation.roles"
import * as route174 from "@/routes/external.affiliations.$affiliation.roles.$role"
import * as route179 from "@/routes/external.bank-accounts"
import * as route178 from "@/routes/external.bank-accounts.$bankAccount"
import * as route181 from "@/routes/external.contacts"
import * as route180 from "@/routes/external.contacts.$contact"
import * as route183 from "@/routes/external.counterparties"
import * as route182 from "@/routes/external.counterparties.$counterparty"
import * as route185 from "@/routes/external.credit-limits"
import * as route184 from "@/routes/external.credit-limits.effective"
import * as route193 from "@/routes/external.organizations"
import * as route191 from "@/routes/external.organizations.$organization"
import * as route186 from "@/routes/external.organizations.$organization.chart"
import * as route188 from "@/routes/external.organizations.$organization.departments"
import * as route187 from "@/routes/external.organizations.$organization.departments.$department"
import * as route190 from "@/routes/external.organizations.$organization.notes"
import * as route189 from "@/routes/external.organizations.$organization.notes.$note"
import * as route192 from "@/routes/external.organizations.registrations"
import * as route198 from "@/routes/external.people"
import * as route196 from "@/routes/external.people.$person"
import * as route195 from "@/routes/external.people.$person.notes"
import * as route194 from "@/routes/external.people.$person.notes.$note"
import * as route197 from "@/routes/external.people.registrations"
import * as route200 from "@/routes/external.screenings"
import * as route199 from "@/routes/external.screenings.$screening"
import * as route206 from "@/routes/goal.objectives"
import * as route201 from "@/routes/goal.objectives.$objective"
import * as route203 from "@/routes/goal.objectives.indicators"
import * as route202 from "@/routes/goal.objectives.indicators.$indicator"
import * as route205 from "@/routes/goal.objectives.measurements"
import * as route204 from "@/routes/goal.objectives.measurements.$measurement"
import * as route211 from "@/routes/governance.meetings"
import * as route210 from "@/routes/governance.meetings.$meeting"
import * as route207 from "@/routes/governance.meetings.$meeting.minutes"
import * as route208 from "@/routes/governance.meetings.$meeting.resolutions"
import * as route209 from "@/routes/governance.meetings.$meeting.signatures"
import * as route216 from "@/routes/governance.regulations"
import * as route212 from "@/routes/governance.regulations.$regulation.acknowledgments"
import * as route213 from "@/routes/governance.regulations.$regulation.events"
import * as route214 from "@/routes/governance.regulations.$regulation.revisions.$revision.documents.$attachmentId"
import * as route215 from "@/routes/governance.regulations.effective"
import * as route217 from "@/routes/governance.resolution-articles"
import * as route218 from "@/routes/governance.resolution-inspections"
import * as route219 from "@/routes/governance.shareholder-classes"
import * as route220 from "@/routes/governance.shareholder-inspections"
import * as route221 from "@/routes/governance.shareholder-movements"
import * as route222 from "@/routes/governance.shareholder-register"
import * as route225 from "@/routes/governance.shareholders"
import * as route224 from "@/routes/governance.shareholders.$shareholder"
import * as route223 from "@/routes/governance.shareholders.$shareholder.links"
import * as route228 from "@/routes/governance.written-resolutions"
import * as route227 from "@/routes/governance.written-resolutions.$writtenResolution"
import * as route226 from "@/routes/governance.written-resolutions.$writtenResolution.consents"
import * as route232 from "@/routes/knowledge.announcements"
import * as route231 from "@/routes/knowledge.announcements.$announcement"
import * as route229 from "@/routes/knowledge.announcements.$announcement.acknowledgments"
import * as route230 from "@/routes/knowledge.announcements.$announcement.reminders"
import * as route234 from "@/routes/knowledge.documents"
import * as route233 from "@/routes/knowledge.documents.$document"
import * as route240 from "@/routes/marketing.campaigns"
import * as route236 from "@/routes/marketing.campaigns.$campaign"
import * as route235 from "@/routes/marketing.campaigns.$campaign.members.$type.$record"
import * as route238 from "@/routes/marketing.campaigns.members"
import * as route237 from "@/routes/marketing.campaigns.members.additions"
import * as route239 from "@/routes/marketing.campaigns.summaries"
import * as route242 from "@/routes/marketing.leads"
import * as route241 from "@/routes/marketing.leads.$lead"
import * as route244 from "@/routes/safety.accidents"
import * as route243 from "@/routes/safety.accidents.reports"
import * as route246 from "@/routes/safety.committees"
import * as route245 from "@/routes/safety.committees.meetings"
import * as route247 from "@/routes/safety.driving.alcohol-checks"
import * as route248 from "@/routes/safety.driving.detectors"
import * as route249 from "@/routes/safety.driving.logs"
import * as route250 from "@/routes/safety.driving.maintenances"
import * as route251 from "@/routes/safety.driving.managers"
import * as route252 from "@/routes/safety.health.access-events"
import * as route253 from "@/routes/safety.health.designations"
import * as route255 from "@/routes/safety.health.records"
import * as route254 from "@/routes/safety.health.records.$record"
import * as route261 from "@/routes/support.inquiries"
import * as route256 from "@/routes/support.inquiries.$inquiry.entries"
import * as route257 from "@/routes/support.inquiries.$inquiry.erasure"
import * as route258 from "@/routes/support.inquiries.$inquiry.harassment"
import * as route259 from "@/routes/support.inquiries.$inquiry.links"
import * as route260 from "@/routes/support.inquiries.disclosure"
import * as route269 from "@/routes/system.accounts"
import * as route268 from "@/routes/system.accounts.$accountId"
import * as route263 from "@/routes/system.accounts.$accountId.identities"
import * as route262 from "@/routes/system.accounts.$accountId.identities.$identityId"
import * as route264 from "@/routes/system.accounts.$accountId.passkey-enrollments"
import * as route265 from "@/routes/system.accounts.$accountId.password-credentials"
import * as route267 from "@/routes/system.accounts.$accountId.role-bindings"
import * as route266 from "@/routes/system.accounts.$accountId.role-bindings.$bindingId"
import * as route274 from "@/routes/system.attachments"
import * as route272 from "@/routes/system.attachments.$attachmentId"
import * as route271 from "@/routes/system.attachments.$attachmentId.preservations"
import * as route270 from "@/routes/system.attachments.$attachmentId.preservations.$preservationId.release"
import * as route273 from "@/routes/system.attachments.purge-unlinked"
import * as route275 from "@/routes/system.audit-disclosure-policies"
import * as route277 from "@/routes/system.audit-events"
import * as route276 from "@/routes/system.audit-events.$eventId"
import * as route278 from "@/routes/system.auth.password.reset"
import * as route279 from "@/routes/system.batch-jobs"
import * as route280 from "@/routes/system.bootstrap"
import * as route282 from "@/routes/system.connectors"
import * as route281 from "@/routes/system.connectors.$connectorId"
import * as route283 from "@/routes/system.health"
import * as route284 from "@/routes/system.machine-sessions"
import * as route286 from "@/routes/system.notifications"
import * as route285 from "@/routes/system.notifications.$notification"
import * as route287 from "@/routes/system.notifications.unread-count"
import * as route288 from "@/routes/system.passkey-recoveries"
import * as route289 from "@/routes/system.permission-definitions"
import * as route293 from "@/routes/system.principals"
import * as route292 from "@/routes/system.principals.$principalId"
import * as route291 from "@/routes/system.principals.$principalId.machine-credentials"
import * as route290 from "@/routes/system.principals.$principalId.machine-credentials.$credentialId"
import * as route294 from "@/routes/system.proposals.$number.versions.$version"
import * as route296 from "@/routes/system.roles"
import * as route295 from "@/routes/system.roles.$roleId"
import * as route297 from "@/routes/system.step-up-grants"
import * as route299 from "@/routes/talent.development"
import * as route298 from "@/routes/talent.development.$development"
import * as route301 from "@/routes/talent.meetings"
import * as route300 from "@/routes/talent.meetings.$meeting"
import * as route303 from "@/routes/talent.recognition"
import * as route302 from "@/routes/talent.recognition.$recognition"
import * as route304 from "@/routes/talent.recruitments.applications"
import * as route305 from "@/routes/talent.recruitments.erasures"
import * as route306 from "@/routes/talent.recruitments.postings"
import * as route308 from "@/routes/talent.responses"
import * as route307 from "@/routes/talent.responses.$response"
import * as route310 from "@/routes/talent.reviews.cycles"
import * as route309 from "@/routes/talent.reviews.cycles.$cycle"
import * as route314 from "@/routes/talent.reviews.sheets"
import * as route313 from "@/routes/talent.reviews.sheets.$sheet"
import * as route311 from "@/routes/talent.reviews.sheets.$sheet.commands"
import * as route312 from "@/routes/talent.reviews.sheets.$sheet.history"
import * as route316 from "@/routes/talent.surveys"
import * as route315 from "@/routes/talent.surveys.$survey"
import * as route319 from "@/routes/work.plans.phases"
import * as route318 from "@/routes/work.plans.phases.$phase"
import * as route317 from "@/routes/work.plans.phases.$phase.impact"
import * as route321 from "@/routes/work.plans.reports"
import * as route320 from "@/routes/work.plans.reports.$report"
import * as route323 from "@/routes/work.projects"
import * as route322 from "@/routes/work.projects.$record"
import * as route326 from "@/routes/work.routines.definitions"
import * as route325 from "@/routes/work.routines.definitions.$slug"
import * as route324 from "@/routes/work.routines.definitions.$slug.replacement"
import * as route328 from "@/routes/work.routines.runs"
import * as route327 from "@/routes/work.routines.runs.$run"
import * as route340 from "@/routes/work.tasks"
import * as route339 from "@/routes/work.tasks.$task"
import * as route329 from "@/routes/work.tasks.$task.accept"
import * as route330 from "@/routes/work.tasks.$task.approve"
import * as route331 from "@/routes/work.tasks.$task.cancel"
import * as route332 from "@/routes/work.tasks.$task.evidence.$attachmentId"
import * as route335 from "@/routes/work.tasks.$task.handovers"
import * as route333 from "@/routes/work.tasks.$task.handovers.accept"
import * as route334 from "@/routes/work.tasks.$task.handovers.decline"
import * as route336 from "@/routes/work.tasks.$task.history"
import * as route337 from "@/routes/work.tasks.$task.results"
import * as route338 from "@/routes/work.tasks.$task.return"

const routePart0 = createRouteApp()
  .get("/accounting/billing-plans", ...route0.GET)
  .post("/accounting/billing-plans", ...route0.POST)
  .get("/accounting/budgets", ...route3.GET)
  .post("/accounting/budgets", ...route3.POST)
  .delete("/accounting/budgets/:budget", ...route1.DELETE)
  .get("/accounting/budgets/:budget/variance", ...route2.GET)
  .get("/accounting/expenses", ...route5.GET)
  .post("/accounting/expenses", ...route5.POST)
  .get("/accounting/expenses/:expense/revisions/:revision/evidence/:attachmentId", ...route4.GET)
  .get("/accounting/fixed-assets", ...route9.GET)
  .post("/accounting/fixed-assets", ...route9.POST)
  .get("/accounting/fixed-assets/property-tax", ...route7.GET)
  .get("/accounting/fixed-assets/runs", ...route8.GET)
  .post("/accounting/fixed-assets/runs", ...route8.POST)
  .get("/accounting/fixed-assets/:asset/schedule", ...route6.GET)
  .get("/accounting/invoices", ...route12.GET)
  .post("/accounting/invoices", ...route12.POST)
  .get("/accounting/invoices/payments", ...route10.GET)
  .post("/accounting/invoices/payments", ...route10.POST)
  .get("/accounting/invoices/receivables", ...route11.GET)
  .get("/accounting/journals/accounts", ...route13.GET)
  .post("/accounting/journals/accounts", ...route13.POST)
  .get("/accounting/journals/entries", ...route15.GET)
  .post("/accounting/journals/entries", ...route15.POST)
  .get(
    "/accounting/journals/entries/:entry/revisions/:revision/evidence/:attachmentId",
    ...route14.GET,
  )
  .get("/accounting/journals/ledgers", ...route16.GET)
  .get("/accounting/journals/periods", ...route17.GET)
  .post("/accounting/journals/periods", ...route17.POST)
  .get("/accounting/journals/trial-balances", ...route18.GET)
  .get("/accounting/revenue-schedules", ...route20.GET)
  .post("/accounting/revenue-schedules", ...route20.POST)
  .get("/accounting/revenue-schedules/totals", ...route19.GET)
  .post("/accounting/taxes/calculations", ...route21.POST)
  .post("/accounting/taxes/deductions", ...route22.POST)
  .get("/accounting/taxes/profiles", ...route23.GET)
  .post("/accounting/taxes/profiles", ...route23.POST)
  .get("/accounting/taxes/rules", ...route24.GET)
  .post("/app/collections", ...route29.POST)
  .post("/app/collections/exceptions", ...route25.POST)
  .post("/app/collections/grants", ...route26.POST)
  .post("/app/collections/inspect", ...route27.POST)
  .post("/app/collections/search", ...route28.POST)
  .get("/asset/bookings", ...route31.GET)
  .post("/asset/bookings", ...route31.POST)
  .delete("/asset/bookings/:booking", ...route30.DELETE)
  .get("/asset/equipment", ...route33.GET)
  .post("/asset/equipment", ...route33.POST)
  .delete("/asset/equipment/:equipment", ...route32.DELETE)

const routePart1 = createRouteApp()
  .get("/asset/licenses", ...route37.GET)
  .post("/asset/licenses", ...route37.POST)
  .get("/asset/licenses/assignments", ...route36.GET)
  .post("/asset/licenses/assignments", ...route36.POST)
  .delete("/asset/licenses/assignments/:assignment", ...route35.DELETE)
  .delete("/asset/licenses/:license", ...route34.DELETE)
  .get("/asset/vehicles", ...route39.GET)
  .post("/asset/vehicles", ...route39.POST)
  .delete("/asset/vehicles/:vehicle", ...route38.DELETE)
  .get("/attendance/leave", ...route40.GET)
  .post("/attendance/leave", ...route40.POST)
  .get("/attendance/schedules", ...route41.GET)
  .post("/attendance/schedules", ...route41.POST)
  .get("/attendance/shifts", ...route42.GET)
  .post("/attendance/shifts", ...route42.POST)
  .get("/catalog/offerings", ...route44.GET)
  .post("/catalog/offerings", ...route44.POST)
  .delete("/catalog/offerings/:offering", ...route43.DELETE)
  .get("/catalog/price-lists", ...route46.GET)
  .post("/catalog/price-lists", ...route46.POST)
  .delete("/catalog/price-lists/:priceList", ...route45.DELETE)
  .get("/commerce/activities", ...route50.GET)
  .post("/commerce/activities", ...route50.POST)
  .get("/commerce/activities/counts", ...route48.GET)
  .get("/commerce/activities/summaries", ...route49.GET)
  .delete("/commerce/activities/:activity", ...route47.DELETE)
  .get("/commerce/contracts", ...route52.GET)
  .post("/commerce/contracts", ...route52.POST)
  .get("/commerce/contracts/:contract/revisions/:revision/documents/:attachmentId", ...route51.GET)
  .get("/commerce/inventory/items", ...route54.GET)
  .post("/commerce/inventory/items", ...route54.POST)
  .delete("/commerce/inventory/items/:item", ...route53.DELETE)
  .get("/commerce/inventory/locations", ...route56.GET)
  .post("/commerce/inventory/locations", ...route56.POST)
  .delete("/commerce/inventory/locations/:location", ...route55.DELETE)
  .get("/commerce/inventory/movements", ...route57.GET)
  .post("/commerce/inventory/movements", ...route57.POST)
  .get("/commerce/inventory/on-hand", ...route58.GET)
  .get("/commerce/inventory/stocktakes", ...route59.GET)
  .post("/commerce/inventory/stocktakes", ...route59.POST)
  .get("/commerce/inventory/valuation", ...route60.GET)
  .get("/commerce/opportunities", ...route64.GET)
  .post("/commerce/opportunities", ...route64.POST)
  .get("/commerce/opportunities/stages", ...route63.GET)
  .post("/commerce/opportunities/stages", ...route63.POST)
  .delete("/commerce/opportunities/stages/:stage", ...route62.DELETE)
  .delete("/commerce/opportunities/:opportunity", ...route61.DELETE)
  .get("/commerce/orders", ...route65.GET)

const routePart2 = createRouteApp()
  .post("/commerce/orders", ...route65.POST)
  .get("/commerce/purchases", ...route66.GET)
  .post("/commerce/purchases", ...route66.POST)
  .get("/commerce/quotations", ...route67.GET)
  .post("/commerce/quotations", ...route67.POST)
  .get("/commerce/signatures", ...route69.GET)
  .post("/commerce/signatures", ...route69.POST)
  .get(
    "/commerce/signatures/:signature/revisions/:revision/documents/:attachmentId",
    ...route68.GET,
  )
  .get("/commerce/targets", ...route74.GET)
  .post("/commerce/targets", ...route74.POST)
  .get("/commerce/targets/snapshots", ...route73.GET)
  .post("/commerce/targets/snapshots", ...route73.POST)
  .delete("/commerce/targets/snapshots/:snapshot", ...route72.DELETE)
  .delete("/commerce/targets/:target", ...route71.DELETE)
  .get("/commerce/targets/:target/outlook", ...route70.GET)
  .get("/company/account-directory", ...route75.GET)
  .get("/company/account-employee-links", ...route76.GET)
  .post("/company/account-employee-links", ...route76.POST)

const routePart3 = createRouteApp().get("/company/application-requests", ...route85.GET)

const routePart4 = createRouteApp().post("/company/application-requests", ...route85.POST)

const routePart5 = createRouteApp().get("/company/application-requests/admin", ...route82.GET)

const routePart6 = createRouteApp().get("/company/application-requests/inbox", ...route83.GET)

const routePart7 = createRouteApp().get("/company/application-requests/me", ...route84.GET)

const routePart8 = createRouteApp().get(
  "/company/application-requests/workflow-repairs",
  ...route86.GET,
)

const routePart9 = createRouteApp().get(
  "/company/application-requests/:applicationRequest",
  ...route81.GET,
)

const routePart10 = createRouteApp().put(
  "/company/application-requests/:applicationRequest",
  ...route81.PUT,
)

const routePart11 = createRouteApp().delete(
  "/company/application-requests/:applicationRequest",
  ...route81.DELETE,
)

const routePart12 = createRouteApp().post(
  "/company/application-requests/:applicationRequest/approve",
  ...route77.POST,
)

const routePart13 = createRouteApp().post(
  "/company/application-requests/:applicationRequest/reassign-workflow-step",
  ...route78.POST,
)

const routePart14 = createRouteApp().post(
  "/company/application-requests/:applicationRequest/reject",
  ...route79.POST,
)

const routePart15 = createRouteApp().post(
  "/company/application-requests/:applicationRequest/resubmit",
  ...route80.POST,
)

const routePart16 = createRouteApp().get("/company/application-templates", ...route89.GET)

const routePart17 = createRouteApp().post("/company/application-templates", ...route89.POST)

const routePart18 = createRouteApp().get("/company/application-templates/:code", ...route87.GET)

const routePart19 = createRouteApp().put("/company/application-templates/:code", ...route87.PUT)

const routePart20 = createRouteApp().delete(
  "/company/application-templates/:code",
  ...route87.DELETE,
)

const routePart21 = createRouteApp().get(
  "/company/application-templates/:code/workflow",
  ...route88.GET,
)

const routePart22 = createRouteApp().put(
  "/company/application-templates/:code/workflow",
  ...route88.PUT,
)

const routePart23 = createRouteApp().get("/company/approval-delegations", ...route91.GET)

const routePart24 = createRouteApp().post("/company/approval-delegations", ...route91.POST)

const routePart25 = createRouteApp().delete(
  "/company/approval-delegations/:approvalDelegation",
  ...route90.DELETE,
)

const routePart26 = createRouteApp()
  .post("/company/audit-event-exports", ...route92.POST)
  .get("/company/audit-events", ...route94.GET)
  .get("/company/audit-events/:eventId", ...route93.GET)
  .post("/company/authority-resolutions", ...route95.POST)
  .post("/company/bootstrap", ...route96.POST)
  .get("/company/capabilities", ...route97.GET)
  .get("/company/changes", ...route98.GET)
  .get("/company/current-profile", ...route99.GET)
  .get("/company/dashboard", ...route101.GET)
  .get("/company/dashboard/management", ...route100.GET)
  .get("/company/definitions", ...route102.GET)
  .post("/company/definitions", ...route102.POST)
  .get("/company/employee-directory", ...route104.GET)
  .get("/company/employee-directory/:code", ...route103.GET)
  .put("/company/employee-directory/:code", ...route103.PUT)
  .get("/company/employee-lifecycle/:code/events", ...route105.GET)
  .get("/company/employee-lifecycle/:code/state", ...route106.GET)
  .post("/company/employee-registrations", ...route107.POST)
  .get("/company/employees", ...route108.GET)
  .post("/company/employees", ...route108.POST)
  .get("/company/employment-start-corrections", ...route109.GET)
  .post("/company/employment-start-corrections", ...route109.POST)
  .get("/company/employments", ...route110.GET)
  .post("/company/employments", ...route110.POST)
  .post("/company/external-identity-imports", ...route111.POST)
  .get("/company/features", ...route112.GET)
  .get("/company/grade-assignment-history", ...route113.GET)
  .get("/company/inbox/counts", ...route114.GET)
  .get("/company/my-direct-reports", ...route115.GET)
  .get("/company/my-organization-units", ...route116.GET)
  .get("/company/my-profile", ...route117.GET)
  .put("/company/my-profile", ...route117.PUT)
  .get("/company/my-unit-access", ...route118.GET)
  .post("/company/notifications", ...route119.POST)
  .get("/company/officers", ...route120.GET)
  .post("/company/officers", ...route120.POST)
  .post("/company/organization-changes", ...route121.POST)
  .get("/company/organization-profile", ...route122.GET)
  .put("/company/organization-profile", ...route122.PUT)
  .get("/company/organization-snapshots", ...route123.GET)
  .get("/company/organization-tree", ...route124.GET)
  .get("/company/organization-units", ...route127.GET)
  .post("/company/organization-units", ...route127.POST)
  .get("/company/organization-units/:code", ...route126.GET)
  .put("/company/organization-units/:code", ...route126.PUT)
  .delete("/company/organization-units/:code", ...route126.DELETE)
  .get("/company/organization-units/:code/members", ...route125.GET)
  .get("/company/people", ...route128.GET)

const routePart27 = createRouteApp()
  .post("/company/people", ...route128.POST)
  .get("/company/person-external-accounts", ...route129.GET)
  .post("/company/person-external-accounts", ...route129.POST)
  .post("/company/personal-data-erasure-requests", ...route131.POST)
  .post(
    "/company/personal-data-erasure-requests/:personalDataErasureRequest/execute",
    ...route130.POST,
  )
  .get("/company/personnel-action-events", ...route132.GET)
  .post("/company/personnel-action-executions", ...route133.POST)

const routePart28 = createRouteApp().get("/company/personnel-action-requests", ...route134.GET)

const routePart29 = createRouteApp().post("/company/personnel-action-requests", ...route134.POST)

const routePart30 = createRouteApp()
  .get("/company/personnel-actions", ...route135.GET)
  .get("/company/personnel-annotations", ...route136.GET)
  .get("/company/profile", ...route137.GET)
  .post("/company/profile", ...route137.POST)
  .get("/company/reporting-lines/:employeeCode", ...route138.GET)
  .get("/company/resource-history/:type/:resource", ...route139.GET)
  .get("/company/unit-roles", ...route140.GET)
  .get("/company/units", ...route145.GET)
  .post("/company/units", ...route145.POST)
  .get("/company/units/:unit", ...route144.GET)
  .put("/company/units/:unit", ...route144.PUT)
  .put("/company/units/:unit/members/:account", ...route141.PUT)
  .delete("/company/units/:unit/members/:account", ...route141.DELETE)
  .put("/company/units/:unit/privacy", ...route142.PUT)
  .put("/company/units/:unit/roles/:role", ...route143.PUT)
  .delete("/company/units/:unit/roles/:role", ...route143.DELETE)
  .get("/compliance/incident-deadlines", ...route146.GET)
  .get("/compliance/incidents", ...route152.GET)
  .post("/compliance/incidents", ...route152.POST)
  .get("/compliance/incidents/:incident", ...route151.GET)
  .get("/compliance/incidents/:incident/entries", ...route147.GET)
  .post("/compliance/incidents/:incident/entries", ...route147.POST)
  .post("/compliance/incidents/:incident/judgments", ...route148.POST)
  .post("/compliance/incidents/:incident/reminders", ...route149.POST)
  .post("/compliance/incidents/:incident/reports", ...route150.POST)
  .get("/compliance/privacy-notices", ...route153.GET)
  .post("/compliance/privacy-notices", ...route153.POST)
  .get("/compliance/privacy-provisions", ...route154.GET)
  .post("/compliance/privacy-provisions", ...route154.POST)
  .get("/compliance/privacy-requests", ...route159.GET)
  .post("/compliance/privacy-requests", ...route159.POST)
  .get("/compliance/privacy-requests/:privacyRequest/actions", ...route155.GET)
  .post("/compliance/privacy-requests/:privacyRequest/actions", ...route155.POST)
  .post("/compliance/privacy-requests/:privacyRequest/disclosures", ...route156.POST)
  .post("/compliance/privacy-requests/:privacyRequest/erasures", ...route157.POST)
  .get("/compliance/privacy-requests/:privacyRequest/verifications", ...route158.GET)
  .post("/compliance/privacy-requests/:privacyRequest/verifications", ...route158.POST)
  .get("/compliance/whistleblowing-access-events", ...route160.GET)
  .get("/compliance/whistleblowing-designations", ...route161.GET)
  .post("/compliance/whistleblowing-designations", ...route161.POST)
  .post("/compliance/whistleblowing-entries", ...route162.POST)
  .get("/compliance/whistleblowing-exclusions", ...route163.GET)
  .post("/compliance/whistleblowing-exclusions", ...route163.POST)
  .post("/compliance/whistleblowing-follow-ups", ...route164.POST)
  .get("/compliance/whistleblowing-handlers", ...route165.GET)
  .get("/compliance/whistleblowing-notices", ...route166.GET)
  .post("/compliance/whistleblowing-notices", ...route166.POST)
  .get("/compliance/whistleblowing-report-contents", ...route167.GET)

const routePart31 = createRouteApp()
  .post("/compliance/whistleblowing-report-revisions", ...route168.POST)
  .get("/compliance/whistleblowing-reports", ...route169.GET)
  .post("/compliance/whistleblowing-submissions", ...route170.POST)
  .get("/compliance/whistleblowing-summaries", ...route171.GET)
  .get("/external/affiliations", ...route177.GET)
  .post("/external/affiliations", ...route177.POST)
  .delete("/external/affiliations/:affiliation", ...route176.DELETE)
  .get("/external/affiliations/:affiliation/notes", ...route173.GET)
  .post("/external/affiliations/:affiliation/notes", ...route173.POST)
  .delete("/external/affiliations/:affiliation/notes/:note", ...route172.DELETE)
  .get("/external/affiliations/:affiliation/roles", ...route175.GET)
  .post("/external/affiliations/:affiliation/roles", ...route175.POST)
  .delete("/external/affiliations/:affiliation/roles/:role", ...route174.DELETE)
  .get("/external/bank-accounts", ...route179.GET)
  .post("/external/bank-accounts", ...route179.POST)
  .delete("/external/bank-accounts/:bankAccount", ...route178.DELETE)
  .get("/external/contacts", ...route181.GET)
  .post("/external/contacts", ...route181.POST)
  .delete("/external/contacts/:contact", ...route180.DELETE)
  .get("/external/counterparties", ...route183.GET)
  .post("/external/counterparties", ...route183.POST)
  .delete("/external/counterparties/:counterparty", ...route182.DELETE)
  .get("/external/credit-limits", ...route185.GET)
  .post("/external/credit-limits", ...route185.POST)
  .get("/external/credit-limits/effective", ...route184.GET)
  .get("/external/organizations", ...route193.GET)
  .post("/external/organizations", ...route193.POST)
  .post("/external/organizations/registrations", ...route192.POST)
  .delete("/external/organizations/:organization", ...route191.DELETE)
  .get("/external/organizations/:organization/chart", ...route186.GET)
  .get("/external/organizations/:organization/departments", ...route188.GET)
  .post("/external/organizations/:organization/departments", ...route188.POST)
  .delete("/external/organizations/:organization/departments/:department", ...route187.DELETE)
  .get("/external/organizations/:organization/notes", ...route190.GET)
  .post("/external/organizations/:organization/notes", ...route190.POST)
  .delete("/external/organizations/:organization/notes/:note", ...route189.DELETE)
  .get("/external/people", ...route198.GET)
  .post("/external/people", ...route198.POST)
  .post("/external/people/registrations", ...route197.POST)
  .delete("/external/people/:person", ...route196.DELETE)
  .get("/external/people/:person/notes", ...route195.GET)
  .post("/external/people/:person/notes", ...route195.POST)
  .delete("/external/people/:person/notes/:note", ...route194.DELETE)
  .get("/external/screenings", ...route200.GET)
  .post("/external/screenings", ...route200.POST)
  .delete("/external/screenings/:screening", ...route199.DELETE)
  .get("/goal/objectives", ...route206.GET)
  .post("/goal/objectives", ...route206.POST)

const routePart32 = createRouteApp()
  .get("/goal/objectives/indicators", ...route203.GET)
  .post("/goal/objectives/indicators", ...route203.POST)
  .delete("/goal/objectives/indicators/:indicator", ...route202.DELETE)
  .get("/goal/objectives/measurements", ...route205.GET)
  .post("/goal/objectives/measurements", ...route205.POST)
  .delete("/goal/objectives/measurements/:measurement", ...route204.DELETE)
  .delete("/goal/objectives/:objective", ...route201.DELETE)
  .get("/governance/meetings", ...route211.GET)
  .post("/governance/meetings", ...route211.POST)
  .get("/governance/meetings/:meeting", ...route210.GET)
  .post("/governance/meetings/:meeting/minutes", ...route207.POST)
  .post("/governance/meetings/:meeting/resolutions", ...route208.POST)
  .post("/governance/meetings/:meeting/signatures", ...route209.POST)
  .get("/governance/regulations", ...route216.GET)
  .post("/governance/regulations", ...route216.POST)
  .get("/governance/regulations/effective", ...route215.GET)
  .get("/governance/regulations/:regulation/acknowledgments", ...route212.GET)
  .post("/governance/regulations/:regulation/acknowledgments", ...route212.POST)
  .get("/governance/regulations/:regulation/events", ...route213.GET)
  .post("/governance/regulations/:regulation/events", ...route213.POST)
  .get(
    "/governance/regulations/:regulation/revisions/:revision/documents/:attachmentId",
    ...route214.GET,
  )
  .get("/governance/resolution-articles", ...route217.GET)
  .post("/governance/resolution-articles", ...route217.POST)
  .get("/governance/resolution-inspections", ...route218.GET)
  .post("/governance/resolution-inspections", ...route218.POST)
  .get("/governance/shareholder-classes", ...route219.GET)
  .post("/governance/shareholder-classes", ...route219.POST)
  .get("/governance/shareholder-inspections", ...route220.GET)
  .post("/governance/shareholder-inspections", ...route220.POST)
  .get("/governance/shareholder-movements", ...route221.GET)
  .post("/governance/shareholder-movements", ...route221.POST)
  .get("/governance/shareholder-register", ...route222.GET)
  .get("/governance/shareholders", ...route225.GET)
  .post("/governance/shareholders", ...route225.POST)
  .get("/governance/shareholders/:shareholder", ...route224.GET)
  .post("/governance/shareholders/:shareholder/links", ...route223.POST)
  .get("/governance/written-resolutions", ...route228.GET)
  .post("/governance/written-resolutions", ...route228.POST)
  .get("/governance/written-resolutions/:writtenResolution", ...route227.GET)
  .post("/governance/written-resolutions/:writtenResolution/consents", ...route226.POST)
  .get("/knowledge/announcements", ...route232.GET)
  .post("/knowledge/announcements", ...route232.POST)
  .delete("/knowledge/announcements/:announcement", ...route231.DELETE)
  .get("/knowledge/announcements/:announcement/acknowledgments", ...route229.GET)
  .post("/knowledge/announcements/:announcement/acknowledgments", ...route229.POST)
  .post("/knowledge/announcements/:announcement/reminders", ...route230.POST)
  .get("/knowledge/documents", ...route234.GET)
  .post("/knowledge/documents", ...route234.POST)

const routePart33 = createRouteApp()
  .delete("/knowledge/documents/:document", ...route233.DELETE)
  .get("/marketing/campaigns", ...route240.GET)
  .post("/marketing/campaigns", ...route240.POST)
  .get("/marketing/campaigns/members", ...route238.GET)
  .post("/marketing/campaigns/members", ...route238.POST)
  .post("/marketing/campaigns/members/additions", ...route237.POST)
  .get("/marketing/campaigns/summaries", ...route239.GET)
  .delete("/marketing/campaigns/:campaign", ...route236.DELETE)
  .delete("/marketing/campaigns/:campaign/members/:type/:record", ...route235.DELETE)
  .get("/marketing/leads", ...route242.GET)
  .post("/marketing/leads", ...route242.POST)
  .delete("/marketing/leads/:lead", ...route241.DELETE)
  .get("/safety/accidents", ...route244.GET)
  .post("/safety/accidents", ...route244.POST)
  .get("/safety/accidents/reports", ...route243.GET)
  .post("/safety/accidents/reports", ...route243.POST)
  .get("/safety/committees", ...route246.GET)
  .post("/safety/committees", ...route246.POST)
  .get("/safety/committees/meetings", ...route245.GET)
  .post("/safety/committees/meetings", ...route245.POST)
  .get("/safety/driving/alcohol-checks", ...route247.GET)
  .post("/safety/driving/alcohol-checks", ...route247.POST)
  .get("/safety/driving/detectors", ...route248.GET)
  .post("/safety/driving/detectors", ...route248.POST)
  .get("/safety/driving/logs", ...route249.GET)
  .post("/safety/driving/logs", ...route249.POST)
  .get("/safety/driving/maintenances", ...route250.GET)
  .post("/safety/driving/maintenances", ...route250.POST)
  .get("/safety/driving/managers", ...route251.GET)
  .post("/safety/driving/managers", ...route251.POST)
  .get("/safety/health/access-events", ...route252.GET)
  .get("/safety/health/designations", ...route253.GET)
  .post("/safety/health/designations", ...route253.POST)
  .get("/safety/health/records", ...route255.GET)
  .post("/safety/health/records", ...route255.POST)
  .get("/safety/health/records/:record", ...route254.GET)
  .get("/support/inquiries", ...route261.GET)
  .post("/support/inquiries", ...route261.POST)
  .get("/support/inquiries/disclosure", ...route260.GET)
  .get("/support/inquiries/:inquiry/entries", ...route256.GET)
  .post("/support/inquiries/:inquiry/entries", ...route256.POST)
  .post("/support/inquiries/:inquiry/erasure", ...route257.POST)
  .get("/support/inquiries/:inquiry/harassment", ...route258.GET)
  .post("/support/inquiries/:inquiry/harassment", ...route258.POST)
  .get("/support/inquiries/:inquiry/links", ...route259.GET)
  .post("/support/inquiries/:inquiry/links", ...route259.POST)
  .get("/system/accounts", ...route269.GET)
  .post("/system/accounts", ...route269.POST)

const routePart34 = createRouteApp()
  .get("/system/accounts/:accountId", ...route268.GET)
  .patch("/system/accounts/:accountId", ...route268.PATCH)
  .get("/system/accounts/:accountId/identities", ...route263.GET)
  .post("/system/accounts/:accountId/identities", ...route263.POST)
  .get("/system/accounts/:accountId/identities/:identityId", ...route262.GET)
  .delete("/system/accounts/:accountId/identities/:identityId", ...route262.DELETE)
  .post("/system/accounts/:accountId/passkey-enrollments", ...route264.POST)
  .patch("/system/accounts/:accountId/password-credentials", ...route265.PATCH)
  .get("/system/accounts/:accountId/role-bindings", ...route267.GET)
  .post("/system/accounts/:accountId/role-bindings", ...route267.POST)
  .delete("/system/accounts/:accountId/role-bindings/:bindingId", ...route266.DELETE)
  .post("/system/attachments", ...route274.POST)
  .post("/system/attachments/purge-unlinked", ...route273.POST)
  .get("/system/attachments/:attachmentId", ...route272.GET)
  .get("/system/attachments/:attachmentId/preservations", ...route271.GET)
  .post("/system/attachments/:attachmentId/preservations", ...route271.POST)
  .post("/system/attachments/:attachmentId/preservations/:preservationId/release", ...route270.POST)
  .get("/system/audit-disclosure-policies", ...route275.GET)
  .post("/system/audit-disclosure-policies", ...route275.POST)
  .get("/system/audit-events", ...route277.GET)
  .get("/system/audit-events/:eventId", ...route276.GET)
  .post("/system/auth/password/reset", ...route278.POST)
  .patch("/system/auth/password/reset", ...route278.PATCH)
  .get("/system/batch-jobs", ...route279.GET)
  .post("/system/bootstrap", ...route280.POST)
  .get("/system/connectors", ...route282.GET)
  .post("/system/connectors", ...route282.POST)
  .patch("/system/connectors/:connectorId", ...route281.PATCH)
  .get("/system/health", ...route283.GET)
  .post("/system/machine-sessions", ...route284.POST)
  .get("/system/notifications", ...route286.GET)
  .post("/system/notifications", ...route286.POST)
  .patch("/system/notifications", ...route286.PATCH)
  .get("/system/notifications/unread-count", ...route287.GET)
  .get("/system/notifications/:notification", ...route285.GET)
  .patch("/system/notifications/:notification", ...route285.PATCH)
  .delete("/system/notifications/:notification", ...route285.DELETE)
  .post("/system/passkey-recoveries", ...route288.POST)
  .get("/system/permission-definitions", ...route289.GET)
  .get("/system/principals", ...route293.GET)
  .post("/system/principals", ...route293.POST)
  .get("/system/principals/:principalId", ...route292.GET)
  .patch("/system/principals/:principalId", ...route292.PATCH)
  .get("/system/principals/:principalId/machine-credentials", ...route291.GET)
  .post("/system/principals/:principalId/machine-credentials", ...route291.POST)
  .delete("/system/principals/:principalId/machine-credentials/:credentialId", ...route290.DELETE)
  .get("/system/proposals/:number/versions/:version", ...route294.GET)
  .get("/system/roles", ...route296.GET)

const routePart35 = createRouteApp()
  .post("/system/roles", ...route296.POST)
  .get("/system/roles/:roleId", ...route295.GET)
  .patch("/system/roles/:roleId", ...route295.PATCH)
  .delete("/system/roles/:roleId", ...route295.DELETE)
  .post("/system/step-up-grants", ...route297.POST)
  .get("/talent/development", ...route299.GET)
  .post("/talent/development", ...route299.POST)
  .delete("/talent/development/:development", ...route298.DELETE)
  .get("/talent/meetings", ...route301.GET)
  .post("/talent/meetings", ...route301.POST)
  .delete("/talent/meetings/:meeting", ...route300.DELETE)
  .get("/talent/recognition", ...route303.GET)
  .post("/talent/recognition", ...route303.POST)
  .delete("/talent/recognition/:recognition", ...route302.DELETE)
  .get("/talent/recruitments/applications", ...route304.GET)
  .post("/talent/recruitments/applications", ...route304.POST)
  .get("/talent/recruitments/erasures", ...route305.GET)
  .post("/talent/recruitments/erasures", ...route305.POST)
  .get("/talent/recruitments/postings", ...route306.GET)
  .post("/talent/recruitments/postings", ...route306.POST)
  .get("/talent/responses", ...route308.GET)
  .post("/talent/responses", ...route308.POST)
  .delete("/talent/responses/:response", ...route307.DELETE)
  .get("/talent/reviews/cycles", ...route310.GET)
  .post("/talent/reviews/cycles", ...route310.POST)
  .get("/talent/reviews/cycles/:cycle", ...route309.GET)
  .get("/talent/reviews/sheets", ...route314.GET)
  .post("/talent/reviews/sheets", ...route314.POST)
  .get("/talent/reviews/sheets/:sheet", ...route313.GET)
  .post("/talent/reviews/sheets/:sheet/commands", ...route311.POST)
  .get("/talent/reviews/sheets/:sheet/history", ...route312.GET)
  .get("/talent/surveys", ...route316.GET)
  .post("/talent/surveys", ...route316.POST)
  .delete("/talent/surveys/:survey", ...route315.DELETE)
  .get("/work/plans/phases", ...route319.GET)
  .post("/work/plans/phases", ...route319.POST)
  .delete("/work/plans/phases/:phase", ...route318.DELETE)
  .get("/work/plans/phases/:phase/impact", ...route317.GET)
  .get("/work/plans/reports", ...route321.GET)
  .post("/work/plans/reports", ...route321.POST)
  .delete("/work/plans/reports/:report", ...route320.DELETE)
  .get("/work/projects", ...route323.GET)
  .post("/work/projects", ...route323.POST)
  .delete("/work/projects/:record", ...route322.DELETE)
  .get("/work/routines/definitions", ...route326.GET)
  .post("/work/routines/definitions", ...route326.POST)
  .delete("/work/routines/definitions/:slug", ...route325.DELETE)
  .post("/work/routines/definitions/:slug/replacement", ...route324.POST)

const routePart36 = createRouteApp()
  .get("/work/routines/runs", ...route328.GET)
  .post("/work/routines/runs", ...route328.POST)
  .delete("/work/routines/runs/:run", ...route327.DELETE)
  .get("/work/tasks", ...route340.GET)
  .post("/work/tasks", ...route340.POST)
  .get("/work/tasks/:task", ...route339.GET)
  .delete("/work/tasks/:task", ...route339.DELETE)
  .post("/work/tasks/:task/accept", ...route329.POST)
  .post("/work/tasks/:task/approve", ...route330.POST)
  .post("/work/tasks/:task/cancel", ...route331.POST)
  .get("/work/tasks/:task/evidence/:attachmentId", ...route332.GET)
  .post("/work/tasks/:task/handovers", ...route335.POST)
  .post("/work/tasks/:task/handovers/accept", ...route333.POST)
  .post("/work/tasks/:task/handovers/decline", ...route334.POST)
  .get("/work/tasks/:task/history", ...route336.GET)
  .post("/work/tasks/:task/results", ...route337.POST)
  .post("/work/tasks/:task/return", ...route338.POST)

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
