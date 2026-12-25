// このファイルは `pnpm run gen:app` が生成する。手で編集しない。
// ルートを足すときはsrc/routesへ置き、生成器を再実行する。
// middleware・エラーハンドラは手書きの api/app-base.ts が持つ。

import { createAppBase } from "@/api/app-base"
import { createRouteApp } from "@/api/http/create-route-app"
import * as route2 from "@/routes/accounting.budgets"
import * as route0 from "@/routes/accounting.budgets.$budget"
import * as route1 from "@/routes/accounting.budgets.$budget.variance"
import * as route4 from "@/routes/accounting.expenses"
import * as route3 from "@/routes/accounting.expenses.$expense.revisions.$revision.evidence.$attachmentId"
import * as route8 from "@/routes/accounting.fixed-assets"
import * as route5 from "@/routes/accounting.fixed-assets.$asset.schedule"
import * as route6 from "@/routes/accounting.fixed-assets.property-tax"
import * as route7 from "@/routes/accounting.fixed-assets.runs"
import * as route11 from "@/routes/accounting.invoices"
import * as route9 from "@/routes/accounting.invoices.payments"
import * as route10 from "@/routes/accounting.invoices.receivables"
import * as route12 from "@/routes/accounting.journals.accounts"
import * as route14 from "@/routes/accounting.journals.entries"
import * as route13 from "@/routes/accounting.journals.entries.$entry.revisions.$revision.evidence.$attachmentId"
import * as route15 from "@/routes/accounting.journals.ledgers"
import * as route16 from "@/routes/accounting.journals.periods"
import * as route17 from "@/routes/accounting.journals.trial-balances"
import * as route18 from "@/routes/accounting.taxes.calculations"
import * as route19 from "@/routes/accounting.taxes.deductions"
import * as route20 from "@/routes/accounting.taxes.profiles"
import * as route21 from "@/routes/accounting.taxes.rules"
import * as route26 from "@/routes/app.collections"
import * as route22 from "@/routes/app.collections.exceptions"
import * as route23 from "@/routes/app.collections.grants"
import * as route24 from "@/routes/app.collections.inspect"
import * as route25 from "@/routes/app.collections.search"
import * as route28 from "@/routes/asset.bookings"
import * as route27 from "@/routes/asset.bookings.$booking"
import * as route30 from "@/routes/asset.equipment"
import * as route29 from "@/routes/asset.equipment.$equipment"
import * as route34 from "@/routes/asset.licenses"
import * as route31 from "@/routes/asset.licenses.$license"
import * as route33 from "@/routes/asset.licenses.assignments"
import * as route32 from "@/routes/asset.licenses.assignments.$assignment"
import * as route36 from "@/routes/asset.vehicles"
import * as route35 from "@/routes/asset.vehicles.$vehicle"
import * as route37 from "@/routes/attendance.leave"
import * as route38 from "@/routes/attendance.schedules"
import * as route39 from "@/routes/attendance.shifts"
import * as route41 from "@/routes/catalog.offerings"
import * as route40 from "@/routes/catalog.offerings.$offering"
import * as route43 from "@/routes/catalog.price-lists"
import * as route42 from "@/routes/catalog.price-lists.$priceList"
import * as route47 from "@/routes/commerce.activities"
import * as route44 from "@/routes/commerce.activities.$activity"
import * as route45 from "@/routes/commerce.activities.counts"
import * as route46 from "@/routes/commerce.activities.summaries"
import * as route49 from "@/routes/commerce.contracts"
import * as route48 from "@/routes/commerce.contracts.$contract.revisions.$revision.documents.$attachmentId"
import * as route51 from "@/routes/commerce.inventory.items"
import * as route50 from "@/routes/commerce.inventory.items.$item"
import * as route53 from "@/routes/commerce.inventory.locations"
import * as route52 from "@/routes/commerce.inventory.locations.$location"
import * as route54 from "@/routes/commerce.inventory.movements"
import * as route55 from "@/routes/commerce.inventory.on-hand"
import * as route56 from "@/routes/commerce.inventory.stocktakes"
import * as route57 from "@/routes/commerce.inventory.valuation"
import * as route61 from "@/routes/commerce.opportunities"
import * as route58 from "@/routes/commerce.opportunities.$opportunity"
import * as route60 from "@/routes/commerce.opportunities.stages"
import * as route59 from "@/routes/commerce.opportunities.stages.$stage"
import * as route62 from "@/routes/commerce.orders"
import * as route63 from "@/routes/commerce.purchases"
import * as route64 from "@/routes/commerce.quotations"
import * as route69 from "@/routes/commerce.targets"
import * as route66 from "@/routes/commerce.targets.$target"
import * as route65 from "@/routes/commerce.targets.$target.outlook"
import * as route68 from "@/routes/commerce.targets.snapshots"
import * as route67 from "@/routes/commerce.targets.snapshots.$snapshot"
import * as route70 from "@/routes/company.account-directory"
import * as route71 from "@/routes/company.account-employee-links"
import * as route80 from "@/routes/company.application-requests"
import * as route76 from "@/routes/company.application-requests.$applicationRequest"
import * as route72 from "@/routes/company.application-requests.$applicationRequest.approve"
import * as route73 from "@/routes/company.application-requests.$applicationRequest.reassign-workflow-step"
import * as route74 from "@/routes/company.application-requests.$applicationRequest.reject"
import * as route75 from "@/routes/company.application-requests.$applicationRequest.resubmit"
import * as route77 from "@/routes/company.application-requests.admin"
import * as route78 from "@/routes/company.application-requests.inbox"
import * as route79 from "@/routes/company.application-requests.me"
import * as route81 from "@/routes/company.application-requests.workflow-repairs"
import * as route84 from "@/routes/company.application-templates"
import * as route82 from "@/routes/company.application-templates.$code"
import * as route83 from "@/routes/company.application-templates.$code.workflow"
import * as route86 from "@/routes/company.approval-delegations"
import * as route85 from "@/routes/company.approval-delegations.$approvalDelegation"
import * as route87 from "@/routes/company.audit-event-exports"
import * as route89 from "@/routes/company.audit-events"
import * as route88 from "@/routes/company.audit-events.$eventId"
import * as route90 from "@/routes/company.authority-resolutions"
import * as route91 from "@/routes/company.bootstrap"
import * as route92 from "@/routes/company.capabilities"
import * as route93 from "@/routes/company.changes"
import * as route94 from "@/routes/company.current-profile"
import * as route96 from "@/routes/company.dashboard"
import * as route95 from "@/routes/company.dashboard.management"
import * as route97 from "@/routes/company.definitions"
import * as route99 from "@/routes/company.employee-directory"
import * as route98 from "@/routes/company.employee-directory.$code"
import * as route100 from "@/routes/company.employee-lifecycle.$code.events"
import * as route101 from "@/routes/company.employee-lifecycle.$code.state"
import * as route102 from "@/routes/company.employee-registrations"
import * as route103 from "@/routes/company.employees"
import * as route104 from "@/routes/company.employment-start-corrections"
import * as route105 from "@/routes/company.employments"
import * as route106 from "@/routes/company.external-identity-imports"
import * as route107 from "@/routes/company.features"
import * as route108 from "@/routes/company.grade-assignment-history"
import * as route109 from "@/routes/company.inbox.counts"
import * as route110 from "@/routes/company.my-direct-reports"
import * as route111 from "@/routes/company.my-organization-units"
import * as route112 from "@/routes/company.my-profile"
import * as route113 from "@/routes/company.my-unit-access"
import * as route114 from "@/routes/company.notifications"
import * as route115 from "@/routes/company.officers"
import * as route116 from "@/routes/company.organization-changes"
import * as route117 from "@/routes/company.organization-profile"
import * as route118 from "@/routes/company.organization-snapshots"
import * as route119 from "@/routes/company.organization-tree"
import * as route122 from "@/routes/company.organization-units"
import * as route121 from "@/routes/company.organization-units.$code"
import * as route120 from "@/routes/company.organization-units.$code.members"
import * as route123 from "@/routes/company.people"
import * as route124 from "@/routes/company.person-external-accounts"
import * as route126 from "@/routes/company.personal-data-erasure-requests"
import * as route125 from "@/routes/company.personal-data-erasure-requests.$personalDataErasureRequest.execute"
import * as route127 from "@/routes/company.personnel-action-events"
import * as route128 from "@/routes/company.personnel-action-executions"
import * as route129 from "@/routes/company.personnel-action-requests"
import * as route130 from "@/routes/company.personnel-actions"
import * as route131 from "@/routes/company.personnel-annotations"
import * as route132 from "@/routes/company.profile"
import * as route133 from "@/routes/company.reporting-lines.$employeeCode"
import * as route134 from "@/routes/company.resource-history.$type.$resource"
import * as route135 from "@/routes/company.unit-roles"
import * as route140 from "@/routes/company.units"
import * as route139 from "@/routes/company.units.$unit"
import * as route136 from "@/routes/company.units.$unit.members.$account"
import * as route137 from "@/routes/company.units.$unit.privacy"
import * as route138 from "@/routes/company.units.$unit.roles.$role"
import * as route141 from "@/routes/compliance.incident-deadlines"
import * as route147 from "@/routes/compliance.incidents"
import * as route146 from "@/routes/compliance.incidents.$incident"
import * as route142 from "@/routes/compliance.incidents.$incident.entries"
import * as route143 from "@/routes/compliance.incidents.$incident.judgments"
import * as route144 from "@/routes/compliance.incidents.$incident.reminders"
import * as route145 from "@/routes/compliance.incidents.$incident.reports"
import * as route148 from "@/routes/compliance.privacy-notices"
import * as route149 from "@/routes/compliance.privacy-provisions"
import * as route154 from "@/routes/compliance.privacy-requests"
import * as route150 from "@/routes/compliance.privacy-requests.$privacyRequest.actions"
import * as route151 from "@/routes/compliance.privacy-requests.$privacyRequest.disclosures"
import * as route152 from "@/routes/compliance.privacy-requests.$privacyRequest.erasures"
import * as route153 from "@/routes/compliance.privacy-requests.$privacyRequest.verifications"
import * as route155 from "@/routes/compliance.whistleblowing-access-events"
import * as route156 from "@/routes/compliance.whistleblowing-designations"
import * as route157 from "@/routes/compliance.whistleblowing-entries"
import * as route158 from "@/routes/compliance.whistleblowing-exclusions"
import * as route159 from "@/routes/compliance.whistleblowing-follow-ups"
import * as route160 from "@/routes/compliance.whistleblowing-handlers"
import * as route161 from "@/routes/compliance.whistleblowing-notices"
import * as route162 from "@/routes/compliance.whistleblowing-report-contents"
import * as route163 from "@/routes/compliance.whistleblowing-report-revisions"
import * as route164 from "@/routes/compliance.whistleblowing-reports"
import * as route165 from "@/routes/compliance.whistleblowing-submissions"
import * as route166 from "@/routes/compliance.whistleblowing-summaries"
import * as route172 from "@/routes/external.affiliations"
import * as route171 from "@/routes/external.affiliations.$affiliation"
import * as route168 from "@/routes/external.affiliations.$affiliation.notes"
import * as route167 from "@/routes/external.affiliations.$affiliation.notes.$note"
import * as route170 from "@/routes/external.affiliations.$affiliation.roles"
import * as route169 from "@/routes/external.affiliations.$affiliation.roles.$role"
import * as route174 from "@/routes/external.bank-accounts"
import * as route173 from "@/routes/external.bank-accounts.$bankAccount"
import * as route176 from "@/routes/external.contacts"
import * as route175 from "@/routes/external.contacts.$contact"
import * as route178 from "@/routes/external.counterparties"
import * as route177 from "@/routes/external.counterparties.$counterparty"
import * as route180 from "@/routes/external.credit-limits"
import * as route179 from "@/routes/external.credit-limits.effective"
import * as route188 from "@/routes/external.organizations"
import * as route186 from "@/routes/external.organizations.$organization"
import * as route181 from "@/routes/external.organizations.$organization.chart"
import * as route183 from "@/routes/external.organizations.$organization.departments"
import * as route182 from "@/routes/external.organizations.$organization.departments.$department"
import * as route185 from "@/routes/external.organizations.$organization.notes"
import * as route184 from "@/routes/external.organizations.$organization.notes.$note"
import * as route187 from "@/routes/external.organizations.registrations"
import * as route193 from "@/routes/external.people"
import * as route191 from "@/routes/external.people.$person"
import * as route190 from "@/routes/external.people.$person.notes"
import * as route189 from "@/routes/external.people.$person.notes.$note"
import * as route192 from "@/routes/external.people.registrations"
import * as route195 from "@/routes/external.screenings"
import * as route194 from "@/routes/external.screenings.$screening"
import * as route201 from "@/routes/goal.objectives"
import * as route196 from "@/routes/goal.objectives.$objective"
import * as route198 from "@/routes/goal.objectives.indicators"
import * as route197 from "@/routes/goal.objectives.indicators.$indicator"
import * as route200 from "@/routes/goal.objectives.measurements"
import * as route199 from "@/routes/goal.objectives.measurements.$measurement"
import * as route206 from "@/routes/governance.meetings"
import * as route205 from "@/routes/governance.meetings.$meeting"
import * as route202 from "@/routes/governance.meetings.$meeting.minutes"
import * as route203 from "@/routes/governance.meetings.$meeting.resolutions"
import * as route204 from "@/routes/governance.meetings.$meeting.signatures"
import * as route211 from "@/routes/governance.regulations"
import * as route207 from "@/routes/governance.regulations.$regulation.acknowledgments"
import * as route208 from "@/routes/governance.regulations.$regulation.events"
import * as route209 from "@/routes/governance.regulations.$regulation.revisions.$revision.documents.$attachmentId"
import * as route210 from "@/routes/governance.regulations.effective"
import * as route212 from "@/routes/governance.resolution-articles"
import * as route213 from "@/routes/governance.resolution-inspections"
import * as route214 from "@/routes/governance.shareholder-classes"
import * as route215 from "@/routes/governance.shareholder-inspections"
import * as route216 from "@/routes/governance.shareholder-movements"
import * as route217 from "@/routes/governance.shareholder-register"
import * as route220 from "@/routes/governance.shareholders"
import * as route219 from "@/routes/governance.shareholders.$shareholder"
import * as route218 from "@/routes/governance.shareholders.$shareholder.links"
import * as route223 from "@/routes/governance.written-resolutions"
import * as route222 from "@/routes/governance.written-resolutions.$writtenResolution"
import * as route221 from "@/routes/governance.written-resolutions.$writtenResolution.consents"
import * as route227 from "@/routes/knowledge.announcements"
import * as route226 from "@/routes/knowledge.announcements.$announcement"
import * as route224 from "@/routes/knowledge.announcements.$announcement.acknowledgments"
import * as route225 from "@/routes/knowledge.announcements.$announcement.reminders"
import * as route229 from "@/routes/knowledge.documents"
import * as route228 from "@/routes/knowledge.documents.$document"
import * as route235 from "@/routes/marketing.campaigns"
import * as route231 from "@/routes/marketing.campaigns.$campaign"
import * as route230 from "@/routes/marketing.campaigns.$campaign.members.$type.$record"
import * as route233 from "@/routes/marketing.campaigns.members"
import * as route232 from "@/routes/marketing.campaigns.members.additions"
import * as route234 from "@/routes/marketing.campaigns.summaries"
import * as route237 from "@/routes/marketing.leads"
import * as route236 from "@/routes/marketing.leads.$lead"
import * as route239 from "@/routes/safety.accidents"
import * as route238 from "@/routes/safety.accidents.reports"
import * as route241 from "@/routes/safety.committees"
import * as route240 from "@/routes/safety.committees.meetings"
import * as route242 from "@/routes/safety.driving.alcohol-checks"
import * as route243 from "@/routes/safety.driving.detectors"
import * as route244 from "@/routes/safety.driving.logs"
import * as route245 from "@/routes/safety.driving.maintenances"
import * as route246 from "@/routes/safety.driving.managers"
import * as route247 from "@/routes/safety.health.access-events"
import * as route248 from "@/routes/safety.health.designations"
import * as route250 from "@/routes/safety.health.records"
import * as route249 from "@/routes/safety.health.records.$record"
import * as route256 from "@/routes/support.inquiries"
import * as route251 from "@/routes/support.inquiries.$inquiry.entries"
import * as route252 from "@/routes/support.inquiries.$inquiry.erasure"
import * as route253 from "@/routes/support.inquiries.$inquiry.harassment"
import * as route254 from "@/routes/support.inquiries.$inquiry.links"
import * as route255 from "@/routes/support.inquiries.disclosure"
import * as route264 from "@/routes/system.accounts"
import * as route263 from "@/routes/system.accounts.$accountId"
import * as route258 from "@/routes/system.accounts.$accountId.identities"
import * as route257 from "@/routes/system.accounts.$accountId.identities.$identityId"
import * as route259 from "@/routes/system.accounts.$accountId.passkey-enrollments"
import * as route260 from "@/routes/system.accounts.$accountId.password-credentials"
import * as route262 from "@/routes/system.accounts.$accountId.role-bindings"
import * as route261 from "@/routes/system.accounts.$accountId.role-bindings.$bindingId"
import * as route269 from "@/routes/system.attachments"
import * as route267 from "@/routes/system.attachments.$attachmentId"
import * as route266 from "@/routes/system.attachments.$attachmentId.preservations"
import * as route265 from "@/routes/system.attachments.$attachmentId.preservations.$preservationId.release"
import * as route268 from "@/routes/system.attachments.purge-unlinked"
import * as route270 from "@/routes/system.audit-disclosure-policies"
import * as route272 from "@/routes/system.audit-events"
import * as route271 from "@/routes/system.audit-events.$eventId"
import * as route273 from "@/routes/system.auth.password.reset"
import * as route274 from "@/routes/system.batch-jobs"
import * as route275 from "@/routes/system.bootstrap"
import * as route277 from "@/routes/system.connectors"
import * as route276 from "@/routes/system.connectors.$connectorId"
import * as route278 from "@/routes/system.health"
import * as route279 from "@/routes/system.machine-sessions"
import * as route281 from "@/routes/system.notifications"
import * as route280 from "@/routes/system.notifications.$notification"
import * as route282 from "@/routes/system.notifications.unread-count"
import * as route283 from "@/routes/system.passkey-recoveries"
import * as route284 from "@/routes/system.permission-definitions"
import * as route288 from "@/routes/system.principals"
import * as route287 from "@/routes/system.principals.$principalId"
import * as route286 from "@/routes/system.principals.$principalId.machine-credentials"
import * as route285 from "@/routes/system.principals.$principalId.machine-credentials.$credentialId"
import * as route289 from "@/routes/system.proposals.$number.versions.$version"
import * as route291 from "@/routes/system.roles"
import * as route290 from "@/routes/system.roles.$roleId"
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
  .get("/accounting/expenses", ...route4.GET)
  .post("/accounting/expenses", ...route4.POST)
  .get("/accounting/expenses/:expense/revisions/:revision/evidence/:attachmentId", ...route3.GET)
  .get("/accounting/fixed-assets", ...route8.GET)
  .post("/accounting/fixed-assets", ...route8.POST)
  .get("/accounting/fixed-assets/property-tax", ...route6.GET)
  .get("/accounting/fixed-assets/runs", ...route7.GET)
  .post("/accounting/fixed-assets/runs", ...route7.POST)
  .get("/accounting/fixed-assets/:asset/schedule", ...route5.GET)
  .get("/accounting/invoices", ...route11.GET)
  .post("/accounting/invoices", ...route11.POST)
  .get("/accounting/invoices/payments", ...route9.GET)
  .post("/accounting/invoices/payments", ...route9.POST)
  .get("/accounting/invoices/receivables", ...route10.GET)
  .get("/accounting/journals/accounts", ...route12.GET)
  .post("/accounting/journals/accounts", ...route12.POST)
  .get("/accounting/journals/entries", ...route14.GET)
  .post("/accounting/journals/entries", ...route14.POST)
  .get(
    "/accounting/journals/entries/:entry/revisions/:revision/evidence/:attachmentId",
    ...route13.GET,
  )
  .get("/accounting/journals/ledgers", ...route15.GET)
  .get("/accounting/journals/periods", ...route16.GET)
  .post("/accounting/journals/periods", ...route16.POST)
  .get("/accounting/journals/trial-balances", ...route17.GET)
  .post("/accounting/taxes/calculations", ...route18.POST)
  .post("/accounting/taxes/deductions", ...route19.POST)
  .get("/accounting/taxes/profiles", ...route20.GET)
  .post("/accounting/taxes/profiles", ...route20.POST)
  .get("/accounting/taxes/rules", ...route21.GET)
  .post("/app/collections", ...route26.POST)
  .post("/app/collections/exceptions", ...route22.POST)
  .post("/app/collections/grants", ...route23.POST)
  .post("/app/collections/inspect", ...route24.POST)
  .post("/app/collections/search", ...route25.POST)
  .get("/asset/bookings", ...route28.GET)
  .post("/asset/bookings", ...route28.POST)
  .delete("/asset/bookings/:booking", ...route27.DELETE)
  .get("/asset/equipment", ...route30.GET)
  .post("/asset/equipment", ...route30.POST)
  .delete("/asset/equipment/:equipment", ...route29.DELETE)
  .get("/asset/licenses", ...route34.GET)
  .post("/asset/licenses", ...route34.POST)
  .get("/asset/licenses/assignments", ...route33.GET)
  .post("/asset/licenses/assignments", ...route33.POST)
  .delete("/asset/licenses/assignments/:assignment", ...route32.DELETE)

const routePart1 = createRouteApp()
  .delete("/asset/licenses/:license", ...route31.DELETE)
  .get("/asset/vehicles", ...route36.GET)
  .post("/asset/vehicles", ...route36.POST)
  .delete("/asset/vehicles/:vehicle", ...route35.DELETE)
  .get("/attendance/leave", ...route37.GET)
  .post("/attendance/leave", ...route37.POST)
  .get("/attendance/schedules", ...route38.GET)
  .post("/attendance/schedules", ...route38.POST)
  .get("/attendance/shifts", ...route39.GET)
  .post("/attendance/shifts", ...route39.POST)
  .get("/catalog/offerings", ...route41.GET)
  .post("/catalog/offerings", ...route41.POST)
  .delete("/catalog/offerings/:offering", ...route40.DELETE)
  .get("/catalog/price-lists", ...route43.GET)
  .post("/catalog/price-lists", ...route43.POST)
  .delete("/catalog/price-lists/:priceList", ...route42.DELETE)
  .get("/commerce/activities", ...route47.GET)
  .post("/commerce/activities", ...route47.POST)
  .get("/commerce/activities/counts", ...route45.GET)
  .get("/commerce/activities/summaries", ...route46.GET)
  .delete("/commerce/activities/:activity", ...route44.DELETE)
  .get("/commerce/contracts", ...route49.GET)
  .post("/commerce/contracts", ...route49.POST)
  .get("/commerce/contracts/:contract/revisions/:revision/documents/:attachmentId", ...route48.GET)
  .get("/commerce/inventory/items", ...route51.GET)
  .post("/commerce/inventory/items", ...route51.POST)
  .delete("/commerce/inventory/items/:item", ...route50.DELETE)
  .get("/commerce/inventory/locations", ...route53.GET)
  .post("/commerce/inventory/locations", ...route53.POST)
  .delete("/commerce/inventory/locations/:location", ...route52.DELETE)
  .get("/commerce/inventory/movements", ...route54.GET)
  .post("/commerce/inventory/movements", ...route54.POST)
  .get("/commerce/inventory/on-hand", ...route55.GET)
  .get("/commerce/inventory/stocktakes", ...route56.GET)
  .post("/commerce/inventory/stocktakes", ...route56.POST)
  .get("/commerce/inventory/valuation", ...route57.GET)
  .get("/commerce/opportunities", ...route61.GET)
  .post("/commerce/opportunities", ...route61.POST)
  .get("/commerce/opportunities/stages", ...route60.GET)
  .post("/commerce/opportunities/stages", ...route60.POST)
  .delete("/commerce/opportunities/stages/:stage", ...route59.DELETE)
  .delete("/commerce/opportunities/:opportunity", ...route58.DELETE)
  .get("/commerce/orders", ...route62.GET)
  .post("/commerce/orders", ...route62.POST)
  .get("/commerce/purchases", ...route63.GET)
  .post("/commerce/purchases", ...route63.POST)
  .get("/commerce/quotations", ...route64.GET)
  .post("/commerce/quotations", ...route64.POST)

const routePart2 = createRouteApp()
  .get("/commerce/targets", ...route69.GET)
  .post("/commerce/targets", ...route69.POST)
  .get("/commerce/targets/snapshots", ...route68.GET)
  .post("/commerce/targets/snapshots", ...route68.POST)
  .delete("/commerce/targets/snapshots/:snapshot", ...route67.DELETE)
  .delete("/commerce/targets/:target", ...route66.DELETE)
  .get("/commerce/targets/:target/outlook", ...route65.GET)
  .get("/company/account-directory", ...route70.GET)
  .get("/company/account-employee-links", ...route71.GET)
  .post("/company/account-employee-links", ...route71.POST)

const routePart3 = createRouteApp().get("/company/application-requests", ...route80.GET)

const routePart4 = createRouteApp().post("/company/application-requests", ...route80.POST)

const routePart5 = createRouteApp().get("/company/application-requests/admin", ...route77.GET)

const routePart6 = createRouteApp().get("/company/application-requests/inbox", ...route78.GET)

const routePart7 = createRouteApp().get("/company/application-requests/me", ...route79.GET)

const routePart8 = createRouteApp().get(
  "/company/application-requests/workflow-repairs",
  ...route81.GET,
)

const routePart9 = createRouteApp().get(
  "/company/application-requests/:applicationRequest",
  ...route76.GET,
)

const routePart10 = createRouteApp().put(
  "/company/application-requests/:applicationRequest",
  ...route76.PUT,
)

const routePart11 = createRouteApp().delete(
  "/company/application-requests/:applicationRequest",
  ...route76.DELETE,
)

const routePart12 = createRouteApp().post(
  "/company/application-requests/:applicationRequest/approve",
  ...route72.POST,
)

const routePart13 = createRouteApp().post(
  "/company/application-requests/:applicationRequest/reassign-workflow-step",
  ...route73.POST,
)

const routePart14 = createRouteApp().post(
  "/company/application-requests/:applicationRequest/reject",
  ...route74.POST,
)

const routePart15 = createRouteApp().post(
  "/company/application-requests/:applicationRequest/resubmit",
  ...route75.POST,
)

const routePart16 = createRouteApp().get("/company/application-templates", ...route84.GET)

const routePart17 = createRouteApp().post("/company/application-templates", ...route84.POST)

const routePart18 = createRouteApp().get("/company/application-templates/:code", ...route82.GET)

const routePart19 = createRouteApp().put("/company/application-templates/:code", ...route82.PUT)

const routePart20 = createRouteApp().delete(
  "/company/application-templates/:code",
  ...route82.DELETE,
)

const routePart21 = createRouteApp().get(
  "/company/application-templates/:code/workflow",
  ...route83.GET,
)

const routePart22 = createRouteApp().put(
  "/company/application-templates/:code/workflow",
  ...route83.PUT,
)

const routePart23 = createRouteApp().get("/company/approval-delegations", ...route86.GET)

const routePart24 = createRouteApp().post("/company/approval-delegations", ...route86.POST)

const routePart25 = createRouteApp().delete(
  "/company/approval-delegations/:approvalDelegation",
  ...route85.DELETE,
)

const routePart26 = createRouteApp()
  .post("/company/audit-event-exports", ...route87.POST)
  .get("/company/audit-events", ...route89.GET)
  .get("/company/audit-events/:eventId", ...route88.GET)
  .post("/company/authority-resolutions", ...route90.POST)
  .post("/company/bootstrap", ...route91.POST)
  .get("/company/capabilities", ...route92.GET)
  .get("/company/changes", ...route93.GET)
  .get("/company/current-profile", ...route94.GET)
  .get("/company/dashboard", ...route96.GET)
  .get("/company/dashboard/management", ...route95.GET)
  .get("/company/definitions", ...route97.GET)
  .post("/company/definitions", ...route97.POST)
  .get("/company/employee-directory", ...route99.GET)
  .get("/company/employee-directory/:code", ...route98.GET)
  .put("/company/employee-directory/:code", ...route98.PUT)
  .get("/company/employee-lifecycle/:code/events", ...route100.GET)
  .get("/company/employee-lifecycle/:code/state", ...route101.GET)
  .post("/company/employee-registrations", ...route102.POST)
  .get("/company/employees", ...route103.GET)
  .post("/company/employees", ...route103.POST)
  .get("/company/employment-start-corrections", ...route104.GET)
  .post("/company/employment-start-corrections", ...route104.POST)
  .get("/company/employments", ...route105.GET)
  .post("/company/employments", ...route105.POST)
  .post("/company/external-identity-imports", ...route106.POST)
  .get("/company/features", ...route107.GET)
  .get("/company/grade-assignment-history", ...route108.GET)
  .get("/company/inbox/counts", ...route109.GET)
  .get("/company/my-direct-reports", ...route110.GET)
  .get("/company/my-organization-units", ...route111.GET)
  .get("/company/my-profile", ...route112.GET)
  .put("/company/my-profile", ...route112.PUT)
  .get("/company/my-unit-access", ...route113.GET)
  .post("/company/notifications", ...route114.POST)
  .get("/company/officers", ...route115.GET)
  .post("/company/officers", ...route115.POST)
  .post("/company/organization-changes", ...route116.POST)
  .get("/company/organization-profile", ...route117.GET)
  .put("/company/organization-profile", ...route117.PUT)
  .get("/company/organization-snapshots", ...route118.GET)
  .get("/company/organization-tree", ...route119.GET)
  .get("/company/organization-units", ...route122.GET)
  .post("/company/organization-units", ...route122.POST)
  .get("/company/organization-units/:code", ...route121.GET)
  .put("/company/organization-units/:code", ...route121.PUT)
  .delete("/company/organization-units/:code", ...route121.DELETE)
  .get("/company/organization-units/:code/members", ...route120.GET)
  .get("/company/people", ...route123.GET)

const routePart27 = createRouteApp()
  .post("/company/people", ...route123.POST)
  .get("/company/person-external-accounts", ...route124.GET)
  .post("/company/person-external-accounts", ...route124.POST)
  .post("/company/personal-data-erasure-requests", ...route126.POST)
  .post(
    "/company/personal-data-erasure-requests/:personalDataErasureRequest/execute",
    ...route125.POST,
  )
  .get("/company/personnel-action-events", ...route127.GET)
  .post("/company/personnel-action-executions", ...route128.POST)

const routePart28 = createRouteApp().get("/company/personnel-action-requests", ...route129.GET)

const routePart29 = createRouteApp().post("/company/personnel-action-requests", ...route129.POST)

const routePart30 = createRouteApp()
  .get("/company/personnel-actions", ...route130.GET)
  .get("/company/personnel-annotations", ...route131.GET)
  .get("/company/profile", ...route132.GET)
  .post("/company/profile", ...route132.POST)
  .get("/company/reporting-lines/:employeeCode", ...route133.GET)
  .get("/company/resource-history/:type/:resource", ...route134.GET)
  .get("/company/unit-roles", ...route135.GET)
  .get("/company/units", ...route140.GET)
  .post("/company/units", ...route140.POST)
  .get("/company/units/:unit", ...route139.GET)
  .put("/company/units/:unit", ...route139.PUT)
  .put("/company/units/:unit/members/:account", ...route136.PUT)
  .delete("/company/units/:unit/members/:account", ...route136.DELETE)
  .put("/company/units/:unit/privacy", ...route137.PUT)
  .put("/company/units/:unit/roles/:role", ...route138.PUT)
  .delete("/company/units/:unit/roles/:role", ...route138.DELETE)
  .get("/compliance/incident-deadlines", ...route141.GET)
  .get("/compliance/incidents", ...route147.GET)
  .post("/compliance/incidents", ...route147.POST)
  .get("/compliance/incidents/:incident", ...route146.GET)
  .get("/compliance/incidents/:incident/entries", ...route142.GET)
  .post("/compliance/incidents/:incident/entries", ...route142.POST)
  .post("/compliance/incidents/:incident/judgments", ...route143.POST)
  .post("/compliance/incidents/:incident/reminders", ...route144.POST)
  .post("/compliance/incidents/:incident/reports", ...route145.POST)
  .get("/compliance/privacy-notices", ...route148.GET)
  .post("/compliance/privacy-notices", ...route148.POST)
  .get("/compliance/privacy-provisions", ...route149.GET)
  .post("/compliance/privacy-provisions", ...route149.POST)
  .get("/compliance/privacy-requests", ...route154.GET)
  .post("/compliance/privacy-requests", ...route154.POST)
  .get("/compliance/privacy-requests/:privacyRequest/actions", ...route150.GET)
  .post("/compliance/privacy-requests/:privacyRequest/actions", ...route150.POST)
  .post("/compliance/privacy-requests/:privacyRequest/disclosures", ...route151.POST)
  .post("/compliance/privacy-requests/:privacyRequest/erasures", ...route152.POST)
  .get("/compliance/privacy-requests/:privacyRequest/verifications", ...route153.GET)
  .post("/compliance/privacy-requests/:privacyRequest/verifications", ...route153.POST)
  .get("/compliance/whistleblowing-access-events", ...route155.GET)
  .get("/compliance/whistleblowing-designations", ...route156.GET)
  .post("/compliance/whistleblowing-designations", ...route156.POST)
  .post("/compliance/whistleblowing-entries", ...route157.POST)
  .get("/compliance/whistleblowing-exclusions", ...route158.GET)
  .post("/compliance/whistleblowing-exclusions", ...route158.POST)
  .post("/compliance/whistleblowing-follow-ups", ...route159.POST)
  .get("/compliance/whistleblowing-handlers", ...route160.GET)
  .get("/compliance/whistleblowing-notices", ...route161.GET)
  .post("/compliance/whistleblowing-notices", ...route161.POST)
  .get("/compliance/whistleblowing-report-contents", ...route162.GET)

const routePart31 = createRouteApp()
  .post("/compliance/whistleblowing-report-revisions", ...route163.POST)
  .get("/compliance/whistleblowing-reports", ...route164.GET)
  .post("/compliance/whistleblowing-submissions", ...route165.POST)
  .get("/compliance/whistleblowing-summaries", ...route166.GET)
  .get("/external/affiliations", ...route172.GET)
  .post("/external/affiliations", ...route172.POST)
  .delete("/external/affiliations/:affiliation", ...route171.DELETE)
  .get("/external/affiliations/:affiliation/notes", ...route168.GET)
  .post("/external/affiliations/:affiliation/notes", ...route168.POST)
  .delete("/external/affiliations/:affiliation/notes/:note", ...route167.DELETE)
  .get("/external/affiliations/:affiliation/roles", ...route170.GET)
  .post("/external/affiliations/:affiliation/roles", ...route170.POST)
  .delete("/external/affiliations/:affiliation/roles/:role", ...route169.DELETE)
  .get("/external/bank-accounts", ...route174.GET)
  .post("/external/bank-accounts", ...route174.POST)
  .delete("/external/bank-accounts/:bankAccount", ...route173.DELETE)
  .get("/external/contacts", ...route176.GET)
  .post("/external/contacts", ...route176.POST)
  .delete("/external/contacts/:contact", ...route175.DELETE)
  .get("/external/counterparties", ...route178.GET)
  .post("/external/counterparties", ...route178.POST)
  .delete("/external/counterparties/:counterparty", ...route177.DELETE)
  .get("/external/credit-limits", ...route180.GET)
  .post("/external/credit-limits", ...route180.POST)
  .get("/external/credit-limits/effective", ...route179.GET)
  .get("/external/organizations", ...route188.GET)
  .post("/external/organizations", ...route188.POST)
  .post("/external/organizations/registrations", ...route187.POST)
  .delete("/external/organizations/:organization", ...route186.DELETE)
  .get("/external/organizations/:organization/chart", ...route181.GET)
  .get("/external/organizations/:organization/departments", ...route183.GET)
  .post("/external/organizations/:organization/departments", ...route183.POST)
  .delete("/external/organizations/:organization/departments/:department", ...route182.DELETE)
  .get("/external/organizations/:organization/notes", ...route185.GET)
  .post("/external/organizations/:organization/notes", ...route185.POST)
  .delete("/external/organizations/:organization/notes/:note", ...route184.DELETE)
  .get("/external/people", ...route193.GET)
  .post("/external/people", ...route193.POST)
  .post("/external/people/registrations", ...route192.POST)
  .delete("/external/people/:person", ...route191.DELETE)
  .get("/external/people/:person/notes", ...route190.GET)
  .post("/external/people/:person/notes", ...route190.POST)
  .delete("/external/people/:person/notes/:note", ...route189.DELETE)
  .get("/external/screenings", ...route195.GET)
  .post("/external/screenings", ...route195.POST)
  .delete("/external/screenings/:screening", ...route194.DELETE)
  .get("/goal/objectives", ...route201.GET)
  .post("/goal/objectives", ...route201.POST)

const routePart32 = createRouteApp()
  .get("/goal/objectives/indicators", ...route198.GET)
  .post("/goal/objectives/indicators", ...route198.POST)
  .delete("/goal/objectives/indicators/:indicator", ...route197.DELETE)
  .get("/goal/objectives/measurements", ...route200.GET)
  .post("/goal/objectives/measurements", ...route200.POST)
  .delete("/goal/objectives/measurements/:measurement", ...route199.DELETE)
  .delete("/goal/objectives/:objective", ...route196.DELETE)
  .get("/governance/meetings", ...route206.GET)
  .post("/governance/meetings", ...route206.POST)
  .get("/governance/meetings/:meeting", ...route205.GET)
  .post("/governance/meetings/:meeting/minutes", ...route202.POST)
  .post("/governance/meetings/:meeting/resolutions", ...route203.POST)
  .post("/governance/meetings/:meeting/signatures", ...route204.POST)
  .get("/governance/regulations", ...route211.GET)
  .post("/governance/regulations", ...route211.POST)
  .get("/governance/regulations/effective", ...route210.GET)
  .get("/governance/regulations/:regulation/acknowledgments", ...route207.GET)
  .post("/governance/regulations/:regulation/acknowledgments", ...route207.POST)
  .get("/governance/regulations/:regulation/events", ...route208.GET)
  .post("/governance/regulations/:regulation/events", ...route208.POST)
  .get(
    "/governance/regulations/:regulation/revisions/:revision/documents/:attachmentId",
    ...route209.GET,
  )
  .get("/governance/resolution-articles", ...route212.GET)
  .post("/governance/resolution-articles", ...route212.POST)
  .get("/governance/resolution-inspections", ...route213.GET)
  .post("/governance/resolution-inspections", ...route213.POST)
  .get("/governance/shareholder-classes", ...route214.GET)
  .post("/governance/shareholder-classes", ...route214.POST)
  .get("/governance/shareholder-inspections", ...route215.GET)
  .post("/governance/shareholder-inspections", ...route215.POST)
  .get("/governance/shareholder-movements", ...route216.GET)
  .post("/governance/shareholder-movements", ...route216.POST)
  .get("/governance/shareholder-register", ...route217.GET)
  .get("/governance/shareholders", ...route220.GET)
  .post("/governance/shareholders", ...route220.POST)
  .get("/governance/shareholders/:shareholder", ...route219.GET)
  .post("/governance/shareholders/:shareholder/links", ...route218.POST)
  .get("/governance/written-resolutions", ...route223.GET)
  .post("/governance/written-resolutions", ...route223.POST)
  .get("/governance/written-resolutions/:writtenResolution", ...route222.GET)
  .post("/governance/written-resolutions/:writtenResolution/consents", ...route221.POST)
  .get("/knowledge/announcements", ...route227.GET)
  .post("/knowledge/announcements", ...route227.POST)
  .delete("/knowledge/announcements/:announcement", ...route226.DELETE)
  .get("/knowledge/announcements/:announcement/acknowledgments", ...route224.GET)
  .post("/knowledge/announcements/:announcement/acknowledgments", ...route224.POST)
  .post("/knowledge/announcements/:announcement/reminders", ...route225.POST)
  .get("/knowledge/documents", ...route229.GET)
  .post("/knowledge/documents", ...route229.POST)

const routePart33 = createRouteApp()
  .delete("/knowledge/documents/:document", ...route228.DELETE)
  .get("/marketing/campaigns", ...route235.GET)
  .post("/marketing/campaigns", ...route235.POST)
  .get("/marketing/campaigns/members", ...route233.GET)
  .post("/marketing/campaigns/members", ...route233.POST)
  .post("/marketing/campaigns/members/additions", ...route232.POST)
  .get("/marketing/campaigns/summaries", ...route234.GET)
  .delete("/marketing/campaigns/:campaign", ...route231.DELETE)
  .delete("/marketing/campaigns/:campaign/members/:type/:record", ...route230.DELETE)
  .get("/marketing/leads", ...route237.GET)
  .post("/marketing/leads", ...route237.POST)
  .delete("/marketing/leads/:lead", ...route236.DELETE)
  .get("/safety/accidents", ...route239.GET)
  .post("/safety/accidents", ...route239.POST)
  .get("/safety/accidents/reports", ...route238.GET)
  .post("/safety/accidents/reports", ...route238.POST)
  .get("/safety/committees", ...route241.GET)
  .post("/safety/committees", ...route241.POST)
  .get("/safety/committees/meetings", ...route240.GET)
  .post("/safety/committees/meetings", ...route240.POST)
  .get("/safety/driving/alcohol-checks", ...route242.GET)
  .post("/safety/driving/alcohol-checks", ...route242.POST)
  .get("/safety/driving/detectors", ...route243.GET)
  .post("/safety/driving/detectors", ...route243.POST)
  .get("/safety/driving/logs", ...route244.GET)
  .post("/safety/driving/logs", ...route244.POST)
  .get("/safety/driving/maintenances", ...route245.GET)
  .post("/safety/driving/maintenances", ...route245.POST)
  .get("/safety/driving/managers", ...route246.GET)
  .post("/safety/driving/managers", ...route246.POST)
  .get("/safety/health/access-events", ...route247.GET)
  .get("/safety/health/designations", ...route248.GET)
  .post("/safety/health/designations", ...route248.POST)
  .get("/safety/health/records", ...route250.GET)
  .post("/safety/health/records", ...route250.POST)
  .get("/safety/health/records/:record", ...route249.GET)
  .get("/support/inquiries", ...route256.GET)
  .post("/support/inquiries", ...route256.POST)
  .get("/support/inquiries/disclosure", ...route255.GET)
  .get("/support/inquiries/:inquiry/entries", ...route251.GET)
  .post("/support/inquiries/:inquiry/entries", ...route251.POST)
  .post("/support/inquiries/:inquiry/erasure", ...route252.POST)
  .get("/support/inquiries/:inquiry/harassment", ...route253.GET)
  .post("/support/inquiries/:inquiry/harassment", ...route253.POST)
  .get("/support/inquiries/:inquiry/links", ...route254.GET)
  .post("/support/inquiries/:inquiry/links", ...route254.POST)
  .get("/system/accounts", ...route264.GET)
  .post("/system/accounts", ...route264.POST)

const routePart34 = createRouteApp()
  .get("/system/accounts/:accountId", ...route263.GET)
  .patch("/system/accounts/:accountId", ...route263.PATCH)
  .get("/system/accounts/:accountId/identities", ...route258.GET)
  .post("/system/accounts/:accountId/identities", ...route258.POST)
  .get("/system/accounts/:accountId/identities/:identityId", ...route257.GET)
  .delete("/system/accounts/:accountId/identities/:identityId", ...route257.DELETE)
  .post("/system/accounts/:accountId/passkey-enrollments", ...route259.POST)
  .patch("/system/accounts/:accountId/password-credentials", ...route260.PATCH)
  .get("/system/accounts/:accountId/role-bindings", ...route262.GET)
  .post("/system/accounts/:accountId/role-bindings", ...route262.POST)
  .delete("/system/accounts/:accountId/role-bindings/:bindingId", ...route261.DELETE)
  .post("/system/attachments", ...route269.POST)
  .post("/system/attachments/purge-unlinked", ...route268.POST)
  .get("/system/attachments/:attachmentId", ...route267.GET)
  .get("/system/attachments/:attachmentId/preservations", ...route266.GET)
  .post("/system/attachments/:attachmentId/preservations", ...route266.POST)
  .post("/system/attachments/:attachmentId/preservations/:preservationId/release", ...route265.POST)
  .get("/system/audit-disclosure-policies", ...route270.GET)
  .post("/system/audit-disclosure-policies", ...route270.POST)
  .get("/system/audit-events", ...route272.GET)
  .get("/system/audit-events/:eventId", ...route271.GET)
  .post("/system/auth/password/reset", ...route273.POST)
  .patch("/system/auth/password/reset", ...route273.PATCH)
  .get("/system/batch-jobs", ...route274.GET)
  .post("/system/bootstrap", ...route275.POST)
  .get("/system/connectors", ...route277.GET)
  .post("/system/connectors", ...route277.POST)
  .patch("/system/connectors/:connectorId", ...route276.PATCH)
  .get("/system/health", ...route278.GET)
  .post("/system/machine-sessions", ...route279.POST)
  .get("/system/notifications", ...route281.GET)
  .post("/system/notifications", ...route281.POST)
  .patch("/system/notifications", ...route281.PATCH)
  .get("/system/notifications/unread-count", ...route282.GET)
  .get("/system/notifications/:notification", ...route280.GET)
  .patch("/system/notifications/:notification", ...route280.PATCH)
  .delete("/system/notifications/:notification", ...route280.DELETE)
  .post("/system/passkey-recoveries", ...route283.POST)
  .get("/system/permission-definitions", ...route284.GET)
  .get("/system/principals", ...route288.GET)
  .post("/system/principals", ...route288.POST)
  .get("/system/principals/:principalId", ...route287.GET)
  .patch("/system/principals/:principalId", ...route287.PATCH)
  .get("/system/principals/:principalId/machine-credentials", ...route286.GET)
  .post("/system/principals/:principalId/machine-credentials", ...route286.POST)
  .delete("/system/principals/:principalId/machine-credentials/:credentialId", ...route285.DELETE)
  .get("/system/proposals/:number/versions/:version", ...route289.GET)
  .get("/system/roles", ...route291.GET)

const routePart35 = createRouteApp()
  .post("/system/roles", ...route291.POST)
  .get("/system/roles/:roleId", ...route290.GET)
  .patch("/system/roles/:roleId", ...route290.PATCH)
  .delete("/system/roles/:roleId", ...route290.DELETE)
  .post("/system/step-up-grants", ...route292.POST)
  .get("/talent/development", ...route294.GET)
  .post("/talent/development", ...route294.POST)
  .delete("/talent/development/:development", ...route293.DELETE)
  .get("/talent/meetings", ...route296.GET)
  .post("/talent/meetings", ...route296.POST)
  .delete("/talent/meetings/:meeting", ...route295.DELETE)
  .get("/talent/recognition", ...route298.GET)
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

const routePart36 = createRouteApp()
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
