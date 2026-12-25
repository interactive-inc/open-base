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
import * as route19 from "@/routes/accounting.taxes.calculations"
import * as route20 from "@/routes/accounting.taxes.deductions"
import * as route21 from "@/routes/accounting.taxes.profiles"
import * as route22 from "@/routes/accounting.taxes.rules"
import * as route27 from "@/routes/app.collections"
import * as route23 from "@/routes/app.collections.exceptions"
import * as route24 from "@/routes/app.collections.grants"
import * as route25 from "@/routes/app.collections.inspect"
import * as route26 from "@/routes/app.collections.search"
import * as route29 from "@/routes/asset.bookings"
import * as route28 from "@/routes/asset.bookings.$booking"
import * as route31 from "@/routes/asset.equipment"
import * as route30 from "@/routes/asset.equipment.$equipment"
import * as route35 from "@/routes/asset.licenses"
import * as route32 from "@/routes/asset.licenses.$license"
import * as route34 from "@/routes/asset.licenses.assignments"
import * as route33 from "@/routes/asset.licenses.assignments.$assignment"
import * as route37 from "@/routes/asset.vehicles"
import * as route36 from "@/routes/asset.vehicles.$vehicle"
import * as route38 from "@/routes/attendance.leave"
import * as route39 from "@/routes/attendance.schedules"
import * as route40 from "@/routes/attendance.shifts"
import * as route42 from "@/routes/catalog.offerings"
import * as route41 from "@/routes/catalog.offerings.$offering"
import * as route44 from "@/routes/catalog.price-lists"
import * as route43 from "@/routes/catalog.price-lists.$priceList"
import * as route48 from "@/routes/commerce.activities"
import * as route45 from "@/routes/commerce.activities.$activity"
import * as route46 from "@/routes/commerce.activities.counts"
import * as route47 from "@/routes/commerce.activities.summaries"
import * as route50 from "@/routes/commerce.contracts"
import * as route49 from "@/routes/commerce.contracts.$contract.revisions.$revision.documents.$attachmentId"
import * as route52 from "@/routes/commerce.inventory.items"
import * as route51 from "@/routes/commerce.inventory.items.$item"
import * as route54 from "@/routes/commerce.inventory.locations"
import * as route53 from "@/routes/commerce.inventory.locations.$location"
import * as route55 from "@/routes/commerce.inventory.movements"
import * as route56 from "@/routes/commerce.inventory.on-hand"
import * as route57 from "@/routes/commerce.inventory.stocktakes"
import * as route58 from "@/routes/commerce.inventory.valuation"
import * as route62 from "@/routes/commerce.opportunities"
import * as route59 from "@/routes/commerce.opportunities.$opportunity"
import * as route61 from "@/routes/commerce.opportunities.stages"
import * as route60 from "@/routes/commerce.opportunities.stages.$stage"
import * as route63 from "@/routes/commerce.orders"
import * as route64 from "@/routes/commerce.purchases"
import * as route65 from "@/routes/commerce.quotations"
import * as route67 from "@/routes/commerce.signatures"
import * as route66 from "@/routes/commerce.signatures.$signature.revisions.$revision.documents.$attachmentId"
import * as route72 from "@/routes/commerce.targets"
import * as route69 from "@/routes/commerce.targets.$target"
import * as route68 from "@/routes/commerce.targets.$target.outlook"
import * as route71 from "@/routes/commerce.targets.snapshots"
import * as route70 from "@/routes/commerce.targets.snapshots.$snapshot"
import * as route73 from "@/routes/company.account-directory"
import * as route74 from "@/routes/company.account-employee-links"
import * as route83 from "@/routes/company.application-requests"
import * as route79 from "@/routes/company.application-requests.$applicationRequest"
import * as route75 from "@/routes/company.application-requests.$applicationRequest.approve"
import * as route76 from "@/routes/company.application-requests.$applicationRequest.reassign-workflow-step"
import * as route77 from "@/routes/company.application-requests.$applicationRequest.reject"
import * as route78 from "@/routes/company.application-requests.$applicationRequest.resubmit"
import * as route80 from "@/routes/company.application-requests.admin"
import * as route81 from "@/routes/company.application-requests.inbox"
import * as route82 from "@/routes/company.application-requests.me"
import * as route84 from "@/routes/company.application-requests.workflow-repairs"
import * as route87 from "@/routes/company.application-templates"
import * as route85 from "@/routes/company.application-templates.$code"
import * as route86 from "@/routes/company.application-templates.$code.workflow"
import * as route89 from "@/routes/company.approval-delegations"
import * as route88 from "@/routes/company.approval-delegations.$approvalDelegation"
import * as route90 from "@/routes/company.audit-event-exports"
import * as route92 from "@/routes/company.audit-events"
import * as route91 from "@/routes/company.audit-events.$eventId"
import * as route93 from "@/routes/company.authority-resolutions"
import * as route94 from "@/routes/company.bootstrap"
import * as route95 from "@/routes/company.capabilities"
import * as route96 from "@/routes/company.changes"
import * as route97 from "@/routes/company.current-profile"
import * as route99 from "@/routes/company.dashboard"
import * as route98 from "@/routes/company.dashboard.management"
import * as route100 from "@/routes/company.definitions"
import * as route102 from "@/routes/company.employee-directory"
import * as route101 from "@/routes/company.employee-directory.$code"
import * as route103 from "@/routes/company.employee-lifecycle.$code.events"
import * as route104 from "@/routes/company.employee-lifecycle.$code.state"
import * as route105 from "@/routes/company.employee-registrations"
import * as route106 from "@/routes/company.employees"
import * as route107 from "@/routes/company.employment-start-corrections"
import * as route108 from "@/routes/company.employments"
import * as route109 from "@/routes/company.external-identity-imports"
import * as route110 from "@/routes/company.features"
import * as route111 from "@/routes/company.grade-assignment-history"
import * as route112 from "@/routes/company.inbox.counts"
import * as route113 from "@/routes/company.my-direct-reports"
import * as route114 from "@/routes/company.my-organization-units"
import * as route115 from "@/routes/company.my-profile"
import * as route116 from "@/routes/company.my-unit-access"
import * as route117 from "@/routes/company.notifications"
import * as route118 from "@/routes/company.officers"
import * as route119 from "@/routes/company.organization-changes"
import * as route120 from "@/routes/company.organization-profile"
import * as route121 from "@/routes/company.organization-snapshots"
import * as route122 from "@/routes/company.organization-tree"
import * as route125 from "@/routes/company.organization-units"
import * as route124 from "@/routes/company.organization-units.$code"
import * as route123 from "@/routes/company.organization-units.$code.members"
import * as route126 from "@/routes/company.people"
import * as route127 from "@/routes/company.person-external-accounts"
import * as route129 from "@/routes/company.personal-data-erasure-requests"
import * as route128 from "@/routes/company.personal-data-erasure-requests.$personalDataErasureRequest.execute"
import * as route130 from "@/routes/company.personnel-action-events"
import * as route131 from "@/routes/company.personnel-action-executions"
import * as route132 from "@/routes/company.personnel-action-requests"
import * as route133 from "@/routes/company.personnel-actions"
import * as route134 from "@/routes/company.personnel-annotations"
import * as route135 from "@/routes/company.profile"
import * as route136 from "@/routes/company.reporting-lines.$employeeCode"
import * as route137 from "@/routes/company.resource-history.$type.$resource"
import * as route138 from "@/routes/company.unit-roles"
import * as route143 from "@/routes/company.units"
import * as route142 from "@/routes/company.units.$unit"
import * as route139 from "@/routes/company.units.$unit.members.$account"
import * as route140 from "@/routes/company.units.$unit.privacy"
import * as route141 from "@/routes/company.units.$unit.roles.$role"
import * as route144 from "@/routes/compliance.incident-deadlines"
import * as route150 from "@/routes/compliance.incidents"
import * as route149 from "@/routes/compliance.incidents.$incident"
import * as route145 from "@/routes/compliance.incidents.$incident.entries"
import * as route146 from "@/routes/compliance.incidents.$incident.judgments"
import * as route147 from "@/routes/compliance.incidents.$incident.reminders"
import * as route148 from "@/routes/compliance.incidents.$incident.reports"
import * as route151 from "@/routes/compliance.privacy-notices"
import * as route152 from "@/routes/compliance.privacy-provisions"
import * as route157 from "@/routes/compliance.privacy-requests"
import * as route153 from "@/routes/compliance.privacy-requests.$privacyRequest.actions"
import * as route154 from "@/routes/compliance.privacy-requests.$privacyRequest.disclosures"
import * as route155 from "@/routes/compliance.privacy-requests.$privacyRequest.erasures"
import * as route156 from "@/routes/compliance.privacy-requests.$privacyRequest.verifications"
import * as route158 from "@/routes/compliance.whistleblowing-access-events"
import * as route159 from "@/routes/compliance.whistleblowing-designations"
import * as route160 from "@/routes/compliance.whistleblowing-entries"
import * as route161 from "@/routes/compliance.whistleblowing-exclusions"
import * as route162 from "@/routes/compliance.whistleblowing-follow-ups"
import * as route163 from "@/routes/compliance.whistleblowing-handlers"
import * as route164 from "@/routes/compliance.whistleblowing-notices"
import * as route165 from "@/routes/compliance.whistleblowing-report-contents"
import * as route166 from "@/routes/compliance.whistleblowing-report-revisions"
import * as route167 from "@/routes/compliance.whistleblowing-reports"
import * as route168 from "@/routes/compliance.whistleblowing-submissions"
import * as route169 from "@/routes/compliance.whistleblowing-summaries"
import * as route175 from "@/routes/external.affiliations"
import * as route174 from "@/routes/external.affiliations.$affiliation"
import * as route171 from "@/routes/external.affiliations.$affiliation.notes"
import * as route170 from "@/routes/external.affiliations.$affiliation.notes.$note"
import * as route173 from "@/routes/external.affiliations.$affiliation.roles"
import * as route172 from "@/routes/external.affiliations.$affiliation.roles.$role"
import * as route177 from "@/routes/external.bank-accounts"
import * as route176 from "@/routes/external.bank-accounts.$bankAccount"
import * as route179 from "@/routes/external.contacts"
import * as route178 from "@/routes/external.contacts.$contact"
import * as route181 from "@/routes/external.counterparties"
import * as route180 from "@/routes/external.counterparties.$counterparty"
import * as route183 from "@/routes/external.credit-limits"
import * as route182 from "@/routes/external.credit-limits.effective"
import * as route191 from "@/routes/external.organizations"
import * as route189 from "@/routes/external.organizations.$organization"
import * as route184 from "@/routes/external.organizations.$organization.chart"
import * as route186 from "@/routes/external.organizations.$organization.departments"
import * as route185 from "@/routes/external.organizations.$organization.departments.$department"
import * as route188 from "@/routes/external.organizations.$organization.notes"
import * as route187 from "@/routes/external.organizations.$organization.notes.$note"
import * as route190 from "@/routes/external.organizations.registrations"
import * as route196 from "@/routes/external.people"
import * as route194 from "@/routes/external.people.$person"
import * as route193 from "@/routes/external.people.$person.notes"
import * as route192 from "@/routes/external.people.$person.notes.$note"
import * as route195 from "@/routes/external.people.registrations"
import * as route198 from "@/routes/external.screenings"
import * as route197 from "@/routes/external.screenings.$screening"
import * as route204 from "@/routes/goal.objectives"
import * as route199 from "@/routes/goal.objectives.$objective"
import * as route201 from "@/routes/goal.objectives.indicators"
import * as route200 from "@/routes/goal.objectives.indicators.$indicator"
import * as route203 from "@/routes/goal.objectives.measurements"
import * as route202 from "@/routes/goal.objectives.measurements.$measurement"
import * as route209 from "@/routes/governance.meetings"
import * as route208 from "@/routes/governance.meetings.$meeting"
import * as route205 from "@/routes/governance.meetings.$meeting.minutes"
import * as route206 from "@/routes/governance.meetings.$meeting.resolutions"
import * as route207 from "@/routes/governance.meetings.$meeting.signatures"
import * as route214 from "@/routes/governance.regulations"
import * as route210 from "@/routes/governance.regulations.$regulation.acknowledgments"
import * as route211 from "@/routes/governance.regulations.$regulation.events"
import * as route212 from "@/routes/governance.regulations.$regulation.revisions.$revision.documents.$attachmentId"
import * as route213 from "@/routes/governance.regulations.effective"
import * as route215 from "@/routes/governance.resolution-articles"
import * as route216 from "@/routes/governance.resolution-inspections"
import * as route217 from "@/routes/governance.shareholder-classes"
import * as route218 from "@/routes/governance.shareholder-inspections"
import * as route219 from "@/routes/governance.shareholder-movements"
import * as route220 from "@/routes/governance.shareholder-register"
import * as route223 from "@/routes/governance.shareholders"
import * as route222 from "@/routes/governance.shareholders.$shareholder"
import * as route221 from "@/routes/governance.shareholders.$shareholder.links"
import * as route226 from "@/routes/governance.written-resolutions"
import * as route225 from "@/routes/governance.written-resolutions.$writtenResolution"
import * as route224 from "@/routes/governance.written-resolutions.$writtenResolution.consents"
import * as route230 from "@/routes/knowledge.announcements"
import * as route229 from "@/routes/knowledge.announcements.$announcement"
import * as route227 from "@/routes/knowledge.announcements.$announcement.acknowledgments"
import * as route228 from "@/routes/knowledge.announcements.$announcement.reminders"
import * as route232 from "@/routes/knowledge.documents"
import * as route231 from "@/routes/knowledge.documents.$document"
import * as route238 from "@/routes/marketing.campaigns"
import * as route234 from "@/routes/marketing.campaigns.$campaign"
import * as route233 from "@/routes/marketing.campaigns.$campaign.members.$type.$record"
import * as route236 from "@/routes/marketing.campaigns.members"
import * as route235 from "@/routes/marketing.campaigns.members.additions"
import * as route237 from "@/routes/marketing.campaigns.summaries"
import * as route240 from "@/routes/marketing.leads"
import * as route239 from "@/routes/marketing.leads.$lead"
import * as route242 from "@/routes/safety.accidents"
import * as route241 from "@/routes/safety.accidents.reports"
import * as route244 from "@/routes/safety.committees"
import * as route243 from "@/routes/safety.committees.meetings"
import * as route245 from "@/routes/safety.driving.alcohol-checks"
import * as route246 from "@/routes/safety.driving.detectors"
import * as route247 from "@/routes/safety.driving.logs"
import * as route248 from "@/routes/safety.driving.maintenances"
import * as route249 from "@/routes/safety.driving.managers"
import * as route250 from "@/routes/safety.health.access-events"
import * as route251 from "@/routes/safety.health.designations"
import * as route253 from "@/routes/safety.health.records"
import * as route252 from "@/routes/safety.health.records.$record"
import * as route259 from "@/routes/support.inquiries"
import * as route254 from "@/routes/support.inquiries.$inquiry.entries"
import * as route255 from "@/routes/support.inquiries.$inquiry.erasure"
import * as route256 from "@/routes/support.inquiries.$inquiry.harassment"
import * as route257 from "@/routes/support.inquiries.$inquiry.links"
import * as route258 from "@/routes/support.inquiries.disclosure"
import * as route267 from "@/routes/system.accounts"
import * as route266 from "@/routes/system.accounts.$accountId"
import * as route261 from "@/routes/system.accounts.$accountId.identities"
import * as route260 from "@/routes/system.accounts.$accountId.identities.$identityId"
import * as route262 from "@/routes/system.accounts.$accountId.passkey-enrollments"
import * as route263 from "@/routes/system.accounts.$accountId.password-credentials"
import * as route265 from "@/routes/system.accounts.$accountId.role-bindings"
import * as route264 from "@/routes/system.accounts.$accountId.role-bindings.$bindingId"
import * as route272 from "@/routes/system.attachments"
import * as route270 from "@/routes/system.attachments.$attachmentId"
import * as route269 from "@/routes/system.attachments.$attachmentId.preservations"
import * as route268 from "@/routes/system.attachments.$attachmentId.preservations.$preservationId.release"
import * as route271 from "@/routes/system.attachments.purge-unlinked"
import * as route273 from "@/routes/system.audit-disclosure-policies"
import * as route275 from "@/routes/system.audit-events"
import * as route274 from "@/routes/system.audit-events.$eventId"
import * as route276 from "@/routes/system.auth.password.reset"
import * as route277 from "@/routes/system.batch-jobs"
import * as route278 from "@/routes/system.bootstrap"
import * as route280 from "@/routes/system.connectors"
import * as route279 from "@/routes/system.connectors.$connectorId"
import * as route281 from "@/routes/system.health"
import * as route282 from "@/routes/system.machine-sessions"
import * as route284 from "@/routes/system.notifications"
import * as route283 from "@/routes/system.notifications.$notification"
import * as route285 from "@/routes/system.notifications.unread-count"
import * as route286 from "@/routes/system.passkey-recoveries"
import * as route287 from "@/routes/system.permission-definitions"
import * as route291 from "@/routes/system.principals"
import * as route290 from "@/routes/system.principals.$principalId"
import * as route289 from "@/routes/system.principals.$principalId.machine-credentials"
import * as route288 from "@/routes/system.principals.$principalId.machine-credentials.$credentialId"
import * as route292 from "@/routes/system.proposals.$number.versions.$version"
import * as route294 from "@/routes/system.roles"
import * as route293 from "@/routes/system.roles.$roleId"
import * as route295 from "@/routes/system.step-up-grants"
import * as route297 from "@/routes/talent.development"
import * as route296 from "@/routes/talent.development.$development"
import * as route299 from "@/routes/talent.meetings"
import * as route298 from "@/routes/talent.meetings.$meeting"
import * as route301 from "@/routes/talent.recognition"
import * as route300 from "@/routes/talent.recognition.$recognition"
import * as route302 from "@/routes/talent.recruitments.applications"
import * as route303 from "@/routes/talent.recruitments.erasures"
import * as route304 from "@/routes/talent.recruitments.postings"
import * as route306 from "@/routes/talent.responses"
import * as route305 from "@/routes/talent.responses.$response"
import * as route308 from "@/routes/talent.reviews.cycles"
import * as route307 from "@/routes/talent.reviews.cycles.$cycle"
import * as route312 from "@/routes/talent.reviews.sheets"
import * as route311 from "@/routes/talent.reviews.sheets.$sheet"
import * as route309 from "@/routes/talent.reviews.sheets.$sheet.commands"
import * as route310 from "@/routes/talent.reviews.sheets.$sheet.history"
import * as route314 from "@/routes/talent.surveys"
import * as route313 from "@/routes/talent.surveys.$survey"
import * as route317 from "@/routes/work.plans.phases"
import * as route316 from "@/routes/work.plans.phases.$phase"
import * as route315 from "@/routes/work.plans.phases.$phase.impact"
import * as route319 from "@/routes/work.plans.reports"
import * as route318 from "@/routes/work.plans.reports.$report"
import * as route321 from "@/routes/work.projects"
import * as route320 from "@/routes/work.projects.$record"
import * as route324 from "@/routes/work.routines.definitions"
import * as route323 from "@/routes/work.routines.definitions.$slug"
import * as route322 from "@/routes/work.routines.definitions.$slug.replacement"
import * as route326 from "@/routes/work.routines.runs"
import * as route325 from "@/routes/work.routines.runs.$run"
import * as route338 from "@/routes/work.tasks"
import * as route337 from "@/routes/work.tasks.$task"
import * as route327 from "@/routes/work.tasks.$task.accept"
import * as route328 from "@/routes/work.tasks.$task.approve"
import * as route329 from "@/routes/work.tasks.$task.cancel"
import * as route330 from "@/routes/work.tasks.$task.evidence.$attachmentId"
import * as route333 from "@/routes/work.tasks.$task.handovers"
import * as route331 from "@/routes/work.tasks.$task.handovers.accept"
import * as route332 from "@/routes/work.tasks.$task.handovers.decline"
import * as route334 from "@/routes/work.tasks.$task.history"
import * as route335 from "@/routes/work.tasks.$task.results"
import * as route336 from "@/routes/work.tasks.$task.return"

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
  .post("/accounting/taxes/calculations", ...route19.POST)
  .post("/accounting/taxes/deductions", ...route20.POST)
  .get("/accounting/taxes/profiles", ...route21.GET)
  .post("/accounting/taxes/profiles", ...route21.POST)
  .get("/accounting/taxes/rules", ...route22.GET)
  .post("/app/collections", ...route27.POST)
  .post("/app/collections/exceptions", ...route23.POST)
  .post("/app/collections/grants", ...route24.POST)
  .post("/app/collections/inspect", ...route25.POST)
  .post("/app/collections/search", ...route26.POST)
  .get("/asset/bookings", ...route29.GET)
  .post("/asset/bookings", ...route29.POST)
  .delete("/asset/bookings/:booking", ...route28.DELETE)
  .get("/asset/equipment", ...route31.GET)
  .post("/asset/equipment", ...route31.POST)
  .delete("/asset/equipment/:equipment", ...route30.DELETE)
  .get("/asset/licenses", ...route35.GET)
  .post("/asset/licenses", ...route35.POST)
  .get("/asset/licenses/assignments", ...route34.GET)

const routePart1 = createRouteApp()
  .post("/asset/licenses/assignments", ...route34.POST)
  .delete("/asset/licenses/assignments/:assignment", ...route33.DELETE)
  .delete("/asset/licenses/:license", ...route32.DELETE)
  .get("/asset/vehicles", ...route37.GET)
  .post("/asset/vehicles", ...route37.POST)
  .delete("/asset/vehicles/:vehicle", ...route36.DELETE)
  .get("/attendance/leave", ...route38.GET)
  .post("/attendance/leave", ...route38.POST)
  .get("/attendance/schedules", ...route39.GET)
  .post("/attendance/schedules", ...route39.POST)
  .get("/attendance/shifts", ...route40.GET)
  .post("/attendance/shifts", ...route40.POST)
  .get("/catalog/offerings", ...route42.GET)
  .post("/catalog/offerings", ...route42.POST)
  .delete("/catalog/offerings/:offering", ...route41.DELETE)
  .get("/catalog/price-lists", ...route44.GET)
  .post("/catalog/price-lists", ...route44.POST)
  .delete("/catalog/price-lists/:priceList", ...route43.DELETE)
  .get("/commerce/activities", ...route48.GET)
  .post("/commerce/activities", ...route48.POST)
  .get("/commerce/activities/counts", ...route46.GET)
  .get("/commerce/activities/summaries", ...route47.GET)
  .delete("/commerce/activities/:activity", ...route45.DELETE)
  .get("/commerce/contracts", ...route50.GET)
  .post("/commerce/contracts", ...route50.POST)
  .get("/commerce/contracts/:contract/revisions/:revision/documents/:attachmentId", ...route49.GET)
  .get("/commerce/inventory/items", ...route52.GET)
  .post("/commerce/inventory/items", ...route52.POST)
  .delete("/commerce/inventory/items/:item", ...route51.DELETE)
  .get("/commerce/inventory/locations", ...route54.GET)
  .post("/commerce/inventory/locations", ...route54.POST)
  .delete("/commerce/inventory/locations/:location", ...route53.DELETE)
  .get("/commerce/inventory/movements", ...route55.GET)
  .post("/commerce/inventory/movements", ...route55.POST)
  .get("/commerce/inventory/on-hand", ...route56.GET)
  .get("/commerce/inventory/stocktakes", ...route57.GET)
  .post("/commerce/inventory/stocktakes", ...route57.POST)
  .get("/commerce/inventory/valuation", ...route58.GET)
  .get("/commerce/opportunities", ...route62.GET)
  .post("/commerce/opportunities", ...route62.POST)
  .get("/commerce/opportunities/stages", ...route61.GET)
  .post("/commerce/opportunities/stages", ...route61.POST)
  .delete("/commerce/opportunities/stages/:stage", ...route60.DELETE)
  .delete("/commerce/opportunities/:opportunity", ...route59.DELETE)
  .get("/commerce/orders", ...route63.GET)
  .post("/commerce/orders", ...route63.POST)
  .get("/commerce/purchases", ...route64.GET)
  .post("/commerce/purchases", ...route64.POST)

const routePart2 = createRouteApp()
  .get("/commerce/quotations", ...route65.GET)
  .post("/commerce/quotations", ...route65.POST)
  .get("/commerce/signatures", ...route67.GET)
  .post("/commerce/signatures", ...route67.POST)
  .get(
    "/commerce/signatures/:signature/revisions/:revision/documents/:attachmentId",
    ...route66.GET,
  )
  .get("/commerce/targets", ...route72.GET)
  .post("/commerce/targets", ...route72.POST)
  .get("/commerce/targets/snapshots", ...route71.GET)
  .post("/commerce/targets/snapshots", ...route71.POST)
  .delete("/commerce/targets/snapshots/:snapshot", ...route70.DELETE)
  .delete("/commerce/targets/:target", ...route69.DELETE)
  .get("/commerce/targets/:target/outlook", ...route68.GET)
  .get("/company/account-directory", ...route73.GET)
  .get("/company/account-employee-links", ...route74.GET)
  .post("/company/account-employee-links", ...route74.POST)

const routePart3 = createRouteApp().get("/company/application-requests", ...route83.GET)

const routePart4 = createRouteApp().post("/company/application-requests", ...route83.POST)

const routePart5 = createRouteApp().get("/company/application-requests/admin", ...route80.GET)

const routePart6 = createRouteApp().get("/company/application-requests/inbox", ...route81.GET)

const routePart7 = createRouteApp().get("/company/application-requests/me", ...route82.GET)

const routePart8 = createRouteApp().get(
  "/company/application-requests/workflow-repairs",
  ...route84.GET,
)

const routePart9 = createRouteApp().get(
  "/company/application-requests/:applicationRequest",
  ...route79.GET,
)

const routePart10 = createRouteApp().put(
  "/company/application-requests/:applicationRequest",
  ...route79.PUT,
)

const routePart11 = createRouteApp().delete(
  "/company/application-requests/:applicationRequest",
  ...route79.DELETE,
)

const routePart12 = createRouteApp().post(
  "/company/application-requests/:applicationRequest/approve",
  ...route75.POST,
)

const routePart13 = createRouteApp().post(
  "/company/application-requests/:applicationRequest/reassign-workflow-step",
  ...route76.POST,
)

const routePart14 = createRouteApp().post(
  "/company/application-requests/:applicationRequest/reject",
  ...route77.POST,
)

const routePart15 = createRouteApp().post(
  "/company/application-requests/:applicationRequest/resubmit",
  ...route78.POST,
)

const routePart16 = createRouteApp().get("/company/application-templates", ...route87.GET)

const routePart17 = createRouteApp().post("/company/application-templates", ...route87.POST)

const routePart18 = createRouteApp().get("/company/application-templates/:code", ...route85.GET)

const routePart19 = createRouteApp().put("/company/application-templates/:code", ...route85.PUT)

const routePart20 = createRouteApp().delete(
  "/company/application-templates/:code",
  ...route85.DELETE,
)

const routePart21 = createRouteApp().get(
  "/company/application-templates/:code/workflow",
  ...route86.GET,
)

const routePart22 = createRouteApp().put(
  "/company/application-templates/:code/workflow",
  ...route86.PUT,
)

const routePart23 = createRouteApp().get("/company/approval-delegations", ...route89.GET)

const routePart24 = createRouteApp().post("/company/approval-delegations", ...route89.POST)

const routePart25 = createRouteApp().delete(
  "/company/approval-delegations/:approvalDelegation",
  ...route88.DELETE,
)

const routePart26 = createRouteApp()
  .post("/company/audit-event-exports", ...route90.POST)
  .get("/company/audit-events", ...route92.GET)
  .get("/company/audit-events/:eventId", ...route91.GET)
  .post("/company/authority-resolutions", ...route93.POST)
  .post("/company/bootstrap", ...route94.POST)
  .get("/company/capabilities", ...route95.GET)
  .get("/company/changes", ...route96.GET)
  .get("/company/current-profile", ...route97.GET)
  .get("/company/dashboard", ...route99.GET)
  .get("/company/dashboard/management", ...route98.GET)
  .get("/company/definitions", ...route100.GET)
  .post("/company/definitions", ...route100.POST)
  .get("/company/employee-directory", ...route102.GET)
  .get("/company/employee-directory/:code", ...route101.GET)
  .put("/company/employee-directory/:code", ...route101.PUT)
  .get("/company/employee-lifecycle/:code/events", ...route103.GET)
  .get("/company/employee-lifecycle/:code/state", ...route104.GET)
  .post("/company/employee-registrations", ...route105.POST)
  .get("/company/employees", ...route106.GET)
  .post("/company/employees", ...route106.POST)
  .get("/company/employment-start-corrections", ...route107.GET)
  .post("/company/employment-start-corrections", ...route107.POST)
  .get("/company/employments", ...route108.GET)
  .post("/company/employments", ...route108.POST)
  .post("/company/external-identity-imports", ...route109.POST)
  .get("/company/features", ...route110.GET)
  .get("/company/grade-assignment-history", ...route111.GET)
  .get("/company/inbox/counts", ...route112.GET)
  .get("/company/my-direct-reports", ...route113.GET)
  .get("/company/my-organization-units", ...route114.GET)
  .get("/company/my-profile", ...route115.GET)
  .put("/company/my-profile", ...route115.PUT)
  .get("/company/my-unit-access", ...route116.GET)
  .post("/company/notifications", ...route117.POST)
  .get("/company/officers", ...route118.GET)
  .post("/company/officers", ...route118.POST)
  .post("/company/organization-changes", ...route119.POST)
  .get("/company/organization-profile", ...route120.GET)
  .put("/company/organization-profile", ...route120.PUT)
  .get("/company/organization-snapshots", ...route121.GET)
  .get("/company/organization-tree", ...route122.GET)
  .get("/company/organization-units", ...route125.GET)
  .post("/company/organization-units", ...route125.POST)
  .get("/company/organization-units/:code", ...route124.GET)
  .put("/company/organization-units/:code", ...route124.PUT)
  .delete("/company/organization-units/:code", ...route124.DELETE)
  .get("/company/organization-units/:code/members", ...route123.GET)
  .get("/company/people", ...route126.GET)

const routePart27 = createRouteApp()
  .post("/company/people", ...route126.POST)
  .get("/company/person-external-accounts", ...route127.GET)
  .post("/company/person-external-accounts", ...route127.POST)
  .post("/company/personal-data-erasure-requests", ...route129.POST)
  .post(
    "/company/personal-data-erasure-requests/:personalDataErasureRequest/execute",
    ...route128.POST,
  )
  .get("/company/personnel-action-events", ...route130.GET)
  .post("/company/personnel-action-executions", ...route131.POST)

const routePart28 = createRouteApp().get("/company/personnel-action-requests", ...route132.GET)

const routePart29 = createRouteApp().post("/company/personnel-action-requests", ...route132.POST)

const routePart30 = createRouteApp()
  .get("/company/personnel-actions", ...route133.GET)
  .get("/company/personnel-annotations", ...route134.GET)
  .get("/company/profile", ...route135.GET)
  .post("/company/profile", ...route135.POST)
  .get("/company/reporting-lines/:employeeCode", ...route136.GET)
  .get("/company/resource-history/:type/:resource", ...route137.GET)
  .get("/company/unit-roles", ...route138.GET)
  .get("/company/units", ...route143.GET)
  .post("/company/units", ...route143.POST)
  .get("/company/units/:unit", ...route142.GET)
  .put("/company/units/:unit", ...route142.PUT)
  .put("/company/units/:unit/members/:account", ...route139.PUT)
  .delete("/company/units/:unit/members/:account", ...route139.DELETE)
  .put("/company/units/:unit/privacy", ...route140.PUT)
  .put("/company/units/:unit/roles/:role", ...route141.PUT)
  .delete("/company/units/:unit/roles/:role", ...route141.DELETE)
  .get("/compliance/incident-deadlines", ...route144.GET)
  .get("/compliance/incidents", ...route150.GET)
  .post("/compliance/incidents", ...route150.POST)
  .get("/compliance/incidents/:incident", ...route149.GET)
  .get("/compliance/incidents/:incident/entries", ...route145.GET)
  .post("/compliance/incidents/:incident/entries", ...route145.POST)
  .post("/compliance/incidents/:incident/judgments", ...route146.POST)
  .post("/compliance/incidents/:incident/reminders", ...route147.POST)
  .post("/compliance/incidents/:incident/reports", ...route148.POST)
  .get("/compliance/privacy-notices", ...route151.GET)
  .post("/compliance/privacy-notices", ...route151.POST)
  .get("/compliance/privacy-provisions", ...route152.GET)
  .post("/compliance/privacy-provisions", ...route152.POST)
  .get("/compliance/privacy-requests", ...route157.GET)
  .post("/compliance/privacy-requests", ...route157.POST)
  .get("/compliance/privacy-requests/:privacyRequest/actions", ...route153.GET)
  .post("/compliance/privacy-requests/:privacyRequest/actions", ...route153.POST)
  .post("/compliance/privacy-requests/:privacyRequest/disclosures", ...route154.POST)
  .post("/compliance/privacy-requests/:privacyRequest/erasures", ...route155.POST)
  .get("/compliance/privacy-requests/:privacyRequest/verifications", ...route156.GET)
  .post("/compliance/privacy-requests/:privacyRequest/verifications", ...route156.POST)
  .get("/compliance/whistleblowing-access-events", ...route158.GET)
  .get("/compliance/whistleblowing-designations", ...route159.GET)
  .post("/compliance/whistleblowing-designations", ...route159.POST)
  .post("/compliance/whistleblowing-entries", ...route160.POST)
  .get("/compliance/whistleblowing-exclusions", ...route161.GET)
  .post("/compliance/whistleblowing-exclusions", ...route161.POST)
  .post("/compliance/whistleblowing-follow-ups", ...route162.POST)
  .get("/compliance/whistleblowing-handlers", ...route163.GET)
  .get("/compliance/whistleblowing-notices", ...route164.GET)
  .post("/compliance/whistleblowing-notices", ...route164.POST)
  .get("/compliance/whistleblowing-report-contents", ...route165.GET)

const routePart31 = createRouteApp()
  .post("/compliance/whistleblowing-report-revisions", ...route166.POST)
  .get("/compliance/whistleblowing-reports", ...route167.GET)
  .post("/compliance/whistleblowing-submissions", ...route168.POST)
  .get("/compliance/whistleblowing-summaries", ...route169.GET)
  .get("/external/affiliations", ...route175.GET)
  .post("/external/affiliations", ...route175.POST)
  .delete("/external/affiliations/:affiliation", ...route174.DELETE)
  .get("/external/affiliations/:affiliation/notes", ...route171.GET)
  .post("/external/affiliations/:affiliation/notes", ...route171.POST)
  .delete("/external/affiliations/:affiliation/notes/:note", ...route170.DELETE)
  .get("/external/affiliations/:affiliation/roles", ...route173.GET)
  .post("/external/affiliations/:affiliation/roles", ...route173.POST)
  .delete("/external/affiliations/:affiliation/roles/:role", ...route172.DELETE)
  .get("/external/bank-accounts", ...route177.GET)
  .post("/external/bank-accounts", ...route177.POST)
  .delete("/external/bank-accounts/:bankAccount", ...route176.DELETE)
  .get("/external/contacts", ...route179.GET)
  .post("/external/contacts", ...route179.POST)
  .delete("/external/contacts/:contact", ...route178.DELETE)
  .get("/external/counterparties", ...route181.GET)
  .post("/external/counterparties", ...route181.POST)
  .delete("/external/counterparties/:counterparty", ...route180.DELETE)
  .get("/external/credit-limits", ...route183.GET)
  .post("/external/credit-limits", ...route183.POST)
  .get("/external/credit-limits/effective", ...route182.GET)
  .get("/external/organizations", ...route191.GET)
  .post("/external/organizations", ...route191.POST)
  .post("/external/organizations/registrations", ...route190.POST)
  .delete("/external/organizations/:organization", ...route189.DELETE)
  .get("/external/organizations/:organization/chart", ...route184.GET)
  .get("/external/organizations/:organization/departments", ...route186.GET)
  .post("/external/organizations/:organization/departments", ...route186.POST)
  .delete("/external/organizations/:organization/departments/:department", ...route185.DELETE)
  .get("/external/organizations/:organization/notes", ...route188.GET)
  .post("/external/organizations/:organization/notes", ...route188.POST)
  .delete("/external/organizations/:organization/notes/:note", ...route187.DELETE)
  .get("/external/people", ...route196.GET)
  .post("/external/people", ...route196.POST)
  .post("/external/people/registrations", ...route195.POST)
  .delete("/external/people/:person", ...route194.DELETE)
  .get("/external/people/:person/notes", ...route193.GET)
  .post("/external/people/:person/notes", ...route193.POST)
  .delete("/external/people/:person/notes/:note", ...route192.DELETE)
  .get("/external/screenings", ...route198.GET)
  .post("/external/screenings", ...route198.POST)
  .delete("/external/screenings/:screening", ...route197.DELETE)
  .get("/goal/objectives", ...route204.GET)
  .post("/goal/objectives", ...route204.POST)

const routePart32 = createRouteApp()
  .get("/goal/objectives/indicators", ...route201.GET)
  .post("/goal/objectives/indicators", ...route201.POST)
  .delete("/goal/objectives/indicators/:indicator", ...route200.DELETE)
  .get("/goal/objectives/measurements", ...route203.GET)
  .post("/goal/objectives/measurements", ...route203.POST)
  .delete("/goal/objectives/measurements/:measurement", ...route202.DELETE)
  .delete("/goal/objectives/:objective", ...route199.DELETE)
  .get("/governance/meetings", ...route209.GET)
  .post("/governance/meetings", ...route209.POST)
  .get("/governance/meetings/:meeting", ...route208.GET)
  .post("/governance/meetings/:meeting/minutes", ...route205.POST)
  .post("/governance/meetings/:meeting/resolutions", ...route206.POST)
  .post("/governance/meetings/:meeting/signatures", ...route207.POST)
  .get("/governance/regulations", ...route214.GET)
  .post("/governance/regulations", ...route214.POST)
  .get("/governance/regulations/effective", ...route213.GET)
  .get("/governance/regulations/:regulation/acknowledgments", ...route210.GET)
  .post("/governance/regulations/:regulation/acknowledgments", ...route210.POST)
  .get("/governance/regulations/:regulation/events", ...route211.GET)
  .post("/governance/regulations/:regulation/events", ...route211.POST)
  .get(
    "/governance/regulations/:regulation/revisions/:revision/documents/:attachmentId",
    ...route212.GET,
  )
  .get("/governance/resolution-articles", ...route215.GET)
  .post("/governance/resolution-articles", ...route215.POST)
  .get("/governance/resolution-inspections", ...route216.GET)
  .post("/governance/resolution-inspections", ...route216.POST)
  .get("/governance/shareholder-classes", ...route217.GET)
  .post("/governance/shareholder-classes", ...route217.POST)
  .get("/governance/shareholder-inspections", ...route218.GET)
  .post("/governance/shareholder-inspections", ...route218.POST)
  .get("/governance/shareholder-movements", ...route219.GET)
  .post("/governance/shareholder-movements", ...route219.POST)
  .get("/governance/shareholder-register", ...route220.GET)
  .get("/governance/shareholders", ...route223.GET)
  .post("/governance/shareholders", ...route223.POST)
  .get("/governance/shareholders/:shareholder", ...route222.GET)
  .post("/governance/shareholders/:shareholder/links", ...route221.POST)
  .get("/governance/written-resolutions", ...route226.GET)
  .post("/governance/written-resolutions", ...route226.POST)
  .get("/governance/written-resolutions/:writtenResolution", ...route225.GET)
  .post("/governance/written-resolutions/:writtenResolution/consents", ...route224.POST)
  .get("/knowledge/announcements", ...route230.GET)
  .post("/knowledge/announcements", ...route230.POST)
  .delete("/knowledge/announcements/:announcement", ...route229.DELETE)
  .get("/knowledge/announcements/:announcement/acknowledgments", ...route227.GET)
  .post("/knowledge/announcements/:announcement/acknowledgments", ...route227.POST)
  .post("/knowledge/announcements/:announcement/reminders", ...route228.POST)
  .get("/knowledge/documents", ...route232.GET)
  .post("/knowledge/documents", ...route232.POST)

const routePart33 = createRouteApp()
  .delete("/knowledge/documents/:document", ...route231.DELETE)
  .get("/marketing/campaigns", ...route238.GET)
  .post("/marketing/campaigns", ...route238.POST)
  .get("/marketing/campaigns/members", ...route236.GET)
  .post("/marketing/campaigns/members", ...route236.POST)
  .post("/marketing/campaigns/members/additions", ...route235.POST)
  .get("/marketing/campaigns/summaries", ...route237.GET)
  .delete("/marketing/campaigns/:campaign", ...route234.DELETE)
  .delete("/marketing/campaigns/:campaign/members/:type/:record", ...route233.DELETE)
  .get("/marketing/leads", ...route240.GET)
  .post("/marketing/leads", ...route240.POST)
  .delete("/marketing/leads/:lead", ...route239.DELETE)
  .get("/safety/accidents", ...route242.GET)
  .post("/safety/accidents", ...route242.POST)
  .get("/safety/accidents/reports", ...route241.GET)
  .post("/safety/accidents/reports", ...route241.POST)
  .get("/safety/committees", ...route244.GET)
  .post("/safety/committees", ...route244.POST)
  .get("/safety/committees/meetings", ...route243.GET)
  .post("/safety/committees/meetings", ...route243.POST)
  .get("/safety/driving/alcohol-checks", ...route245.GET)
  .post("/safety/driving/alcohol-checks", ...route245.POST)
  .get("/safety/driving/detectors", ...route246.GET)
  .post("/safety/driving/detectors", ...route246.POST)
  .get("/safety/driving/logs", ...route247.GET)
  .post("/safety/driving/logs", ...route247.POST)
  .get("/safety/driving/maintenances", ...route248.GET)
  .post("/safety/driving/maintenances", ...route248.POST)
  .get("/safety/driving/managers", ...route249.GET)
  .post("/safety/driving/managers", ...route249.POST)
  .get("/safety/health/access-events", ...route250.GET)
  .get("/safety/health/designations", ...route251.GET)
  .post("/safety/health/designations", ...route251.POST)
  .get("/safety/health/records", ...route253.GET)
  .post("/safety/health/records", ...route253.POST)
  .get("/safety/health/records/:record", ...route252.GET)
  .get("/support/inquiries", ...route259.GET)
  .post("/support/inquiries", ...route259.POST)
  .get("/support/inquiries/disclosure", ...route258.GET)
  .get("/support/inquiries/:inquiry/entries", ...route254.GET)
  .post("/support/inquiries/:inquiry/entries", ...route254.POST)
  .post("/support/inquiries/:inquiry/erasure", ...route255.POST)
  .get("/support/inquiries/:inquiry/harassment", ...route256.GET)
  .post("/support/inquiries/:inquiry/harassment", ...route256.POST)
  .get("/support/inquiries/:inquiry/links", ...route257.GET)
  .post("/support/inquiries/:inquiry/links", ...route257.POST)
  .get("/system/accounts", ...route267.GET)
  .post("/system/accounts", ...route267.POST)

const routePart34 = createRouteApp()
  .get("/system/accounts/:accountId", ...route266.GET)
  .patch("/system/accounts/:accountId", ...route266.PATCH)
  .get("/system/accounts/:accountId/identities", ...route261.GET)
  .post("/system/accounts/:accountId/identities", ...route261.POST)
  .get("/system/accounts/:accountId/identities/:identityId", ...route260.GET)
  .delete("/system/accounts/:accountId/identities/:identityId", ...route260.DELETE)
  .post("/system/accounts/:accountId/passkey-enrollments", ...route262.POST)
  .patch("/system/accounts/:accountId/password-credentials", ...route263.PATCH)
  .get("/system/accounts/:accountId/role-bindings", ...route265.GET)
  .post("/system/accounts/:accountId/role-bindings", ...route265.POST)
  .delete("/system/accounts/:accountId/role-bindings/:bindingId", ...route264.DELETE)
  .post("/system/attachments", ...route272.POST)
  .post("/system/attachments/purge-unlinked", ...route271.POST)
  .get("/system/attachments/:attachmentId", ...route270.GET)
  .get("/system/attachments/:attachmentId/preservations", ...route269.GET)
  .post("/system/attachments/:attachmentId/preservations", ...route269.POST)
  .post("/system/attachments/:attachmentId/preservations/:preservationId/release", ...route268.POST)
  .get("/system/audit-disclosure-policies", ...route273.GET)
  .post("/system/audit-disclosure-policies", ...route273.POST)
  .get("/system/audit-events", ...route275.GET)
  .get("/system/audit-events/:eventId", ...route274.GET)
  .post("/system/auth/password/reset", ...route276.POST)
  .patch("/system/auth/password/reset", ...route276.PATCH)
  .get("/system/batch-jobs", ...route277.GET)
  .post("/system/bootstrap", ...route278.POST)
  .get("/system/connectors", ...route280.GET)
  .post("/system/connectors", ...route280.POST)
  .patch("/system/connectors/:connectorId", ...route279.PATCH)
  .get("/system/health", ...route281.GET)
  .post("/system/machine-sessions", ...route282.POST)
  .get("/system/notifications", ...route284.GET)
  .post("/system/notifications", ...route284.POST)
  .patch("/system/notifications", ...route284.PATCH)
  .get("/system/notifications/unread-count", ...route285.GET)
  .get("/system/notifications/:notification", ...route283.GET)
  .patch("/system/notifications/:notification", ...route283.PATCH)
  .delete("/system/notifications/:notification", ...route283.DELETE)
  .post("/system/passkey-recoveries", ...route286.POST)
  .get("/system/permission-definitions", ...route287.GET)
  .get("/system/principals", ...route291.GET)
  .post("/system/principals", ...route291.POST)
  .get("/system/principals/:principalId", ...route290.GET)
  .patch("/system/principals/:principalId", ...route290.PATCH)
  .get("/system/principals/:principalId/machine-credentials", ...route289.GET)
  .post("/system/principals/:principalId/machine-credentials", ...route289.POST)
  .delete("/system/principals/:principalId/machine-credentials/:credentialId", ...route288.DELETE)
  .get("/system/proposals/:number/versions/:version", ...route292.GET)
  .get("/system/roles", ...route294.GET)

const routePart35 = createRouteApp()
  .post("/system/roles", ...route294.POST)
  .get("/system/roles/:roleId", ...route293.GET)
  .patch("/system/roles/:roleId", ...route293.PATCH)
  .delete("/system/roles/:roleId", ...route293.DELETE)
  .post("/system/step-up-grants", ...route295.POST)
  .get("/talent/development", ...route297.GET)
  .post("/talent/development", ...route297.POST)
  .delete("/talent/development/:development", ...route296.DELETE)
  .get("/talent/meetings", ...route299.GET)
  .post("/talent/meetings", ...route299.POST)
  .delete("/talent/meetings/:meeting", ...route298.DELETE)
  .get("/talent/recognition", ...route301.GET)
  .post("/talent/recognition", ...route301.POST)
  .delete("/talent/recognition/:recognition", ...route300.DELETE)
  .get("/talent/recruitments/applications", ...route302.GET)
  .post("/talent/recruitments/applications", ...route302.POST)
  .get("/talent/recruitments/erasures", ...route303.GET)
  .post("/talent/recruitments/erasures", ...route303.POST)
  .get("/talent/recruitments/postings", ...route304.GET)
  .post("/talent/recruitments/postings", ...route304.POST)
  .get("/talent/responses", ...route306.GET)
  .post("/talent/responses", ...route306.POST)
  .delete("/talent/responses/:response", ...route305.DELETE)
  .get("/talent/reviews/cycles", ...route308.GET)
  .post("/talent/reviews/cycles", ...route308.POST)
  .get("/talent/reviews/cycles/:cycle", ...route307.GET)
  .get("/talent/reviews/sheets", ...route312.GET)
  .post("/talent/reviews/sheets", ...route312.POST)
  .get("/talent/reviews/sheets/:sheet", ...route311.GET)
  .post("/talent/reviews/sheets/:sheet/commands", ...route309.POST)
  .get("/talent/reviews/sheets/:sheet/history", ...route310.GET)
  .get("/talent/surveys", ...route314.GET)
  .post("/talent/surveys", ...route314.POST)
  .delete("/talent/surveys/:survey", ...route313.DELETE)
  .get("/work/plans/phases", ...route317.GET)
  .post("/work/plans/phases", ...route317.POST)
  .delete("/work/plans/phases/:phase", ...route316.DELETE)
  .get("/work/plans/phases/:phase/impact", ...route315.GET)
  .get("/work/plans/reports", ...route319.GET)
  .post("/work/plans/reports", ...route319.POST)
  .delete("/work/plans/reports/:report", ...route318.DELETE)
  .get("/work/projects", ...route321.GET)
  .post("/work/projects", ...route321.POST)
  .delete("/work/projects/:record", ...route320.DELETE)
  .get("/work/routines/definitions", ...route324.GET)
  .post("/work/routines/definitions", ...route324.POST)
  .delete("/work/routines/definitions/:slug", ...route323.DELETE)
  .post("/work/routines/definitions/:slug/replacement", ...route322.POST)

const routePart36 = createRouteApp()
  .get("/work/routines/runs", ...route326.GET)
  .post("/work/routines/runs", ...route326.POST)
  .delete("/work/routines/runs/:run", ...route325.DELETE)
  .get("/work/tasks", ...route338.GET)
  .post("/work/tasks", ...route338.POST)
  .get("/work/tasks/:task", ...route337.GET)
  .delete("/work/tasks/:task", ...route337.DELETE)
  .post("/work/tasks/:task/accept", ...route327.POST)
  .post("/work/tasks/:task/approve", ...route328.POST)
  .post("/work/tasks/:task/cancel", ...route329.POST)
  .get("/work/tasks/:task/evidence/:attachmentId", ...route330.GET)
  .post("/work/tasks/:task/handovers", ...route333.POST)
  .post("/work/tasks/:task/handovers/accept", ...route331.POST)
  .post("/work/tasks/:task/handovers/decline", ...route332.POST)
  .get("/work/tasks/:task/history", ...route334.GET)
  .post("/work/tasks/:task/results", ...route335.POST)
  .post("/work/tasks/:task/return", ...route336.POST)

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
