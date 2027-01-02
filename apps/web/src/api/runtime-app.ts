// このファイルは `pnpm run gen:app` が生成する。手で編集しない。
// app.ts と同じ経路を同じ順序で登録し、route module は要求された経路の分だけ読み込む。
// Worker の入口（src/index.ts）が使う。型と全route の静的検証は app.ts が担う。

import { createAppBase } from "@/api/app-base"
import { lazyRouteHandlers } from "@/api/http/lazy-route-handlers"

type RouteModuleLoader = Parameters<typeof lazyRouteHandlers>[0]
type RouteMethod = Parameters<typeof lazyRouteHandlers>[1]

const route0: RouteModuleLoader = () => import("@/routes/accounting.billing-plans")
const route3: RouteModuleLoader = () => import("@/routes/accounting.budgets")
const route1: RouteModuleLoader = () => import("@/routes/accounting.budgets.$budget")
const route2: RouteModuleLoader = () => import("@/routes/accounting.budgets.$budget.variance")
const route4: RouteModuleLoader = () => import("@/routes/accounting.cash.accounts")
const route5: RouteModuleLoader = () => import("@/routes/accounting.cash.balances")
const route6: RouteModuleLoader = () => import("@/routes/accounting.cash.forecast")
const route7: RouteModuleLoader = () => import("@/routes/accounting.cash.movements")
const route8: RouteModuleLoader = () => import("@/routes/accounting.cash.reconciliations")
const route10: RouteModuleLoader = () => import("@/routes/accounting.expenses")
const route9: RouteModuleLoader = () =>
  import("@/routes/accounting.expenses.$expense.revisions.$revision.evidence.$attachmentId")
const route14: RouteModuleLoader = () => import("@/routes/accounting.fixed-assets")
const route11: RouteModuleLoader = () => import("@/routes/accounting.fixed-assets.$asset.schedule")
const route12: RouteModuleLoader = () => import("@/routes/accounting.fixed-assets.property-tax")
const route13: RouteModuleLoader = () => import("@/routes/accounting.fixed-assets.runs")
const route18: RouteModuleLoader = () => import("@/routes/accounting.invoices")
const route15: RouteModuleLoader = () =>
  import("@/routes/accounting.invoices.$invoice.revisions.$revision.approval-lines")
const route16: RouteModuleLoader = () => import("@/routes/accounting.invoices.payments")
const route17: RouteModuleLoader = () => import("@/routes/accounting.invoices.receivables")
const route19: RouteModuleLoader = () => import("@/routes/accounting.journals.accounts")
const route22: RouteModuleLoader = () => import("@/routes/accounting.journals.entries")
const route20: RouteModuleLoader = () =>
  import("@/routes/accounting.journals.entries.$entry.revisions.$revision.approval-lines")
const route21: RouteModuleLoader = () =>
  import("@/routes/accounting.journals.entries.$entry.revisions.$revision.evidence.$attachmentId")
const route23: RouteModuleLoader = () => import("@/routes/accounting.journals.ledgers")
const route24: RouteModuleLoader = () => import("@/routes/accounting.journals.periods")
const route25: RouteModuleLoader = () => import("@/routes/accounting.journals.trial-balances")
const route27: RouteModuleLoader = () => import("@/routes/accounting.payment-requests")
const route26: RouteModuleLoader = () =>
  import("@/routes/accounting.payment-requests.$paymentRequest.revisions.$revision.evidence.$attachmentId")
const route29: RouteModuleLoader = () => import("@/routes/accounting.payroll.results")
const route28: RouteModuleLoader = () => import("@/routes/accounting.payroll.results.totals")
const route30: RouteModuleLoader = () => import("@/routes/accounting.profitability.labor-rates")
const route31: RouteModuleLoader = () => import("@/routes/accounting.profitability.offerings")
const route32: RouteModuleLoader = () => import("@/routes/accounting.profitability.projects")
const route34: RouteModuleLoader = () => import("@/routes/accounting.revenue-schedules")
const route33: RouteModuleLoader = () => import("@/routes/accounting.revenue-schedules.totals")
const route35: RouteModuleLoader = () => import("@/routes/accounting.taxes.calculations")
const route36: RouteModuleLoader = () => import("@/routes/accounting.taxes.deductions")
const route37: RouteModuleLoader = () => import("@/routes/accounting.taxes.profiles")
const route38: RouteModuleLoader = () => import("@/routes/accounting.taxes.rules")
const route43: RouteModuleLoader = () => import("@/routes/app.collections")
const route39: RouteModuleLoader = () => import("@/routes/app.collections.exceptions")
const route40: RouteModuleLoader = () => import("@/routes/app.collections.grants")
const route41: RouteModuleLoader = () => import("@/routes/app.collections.inspect")
const route42: RouteModuleLoader = () => import("@/routes/app.collections.search")
const route45: RouteModuleLoader = () => import("@/routes/asset.bookings")
const route44: RouteModuleLoader = () => import("@/routes/asset.bookings.$booking")
const route47: RouteModuleLoader = () => import("@/routes/asset.equipment")
const route46: RouteModuleLoader = () => import("@/routes/asset.equipment.$equipment")
const route51: RouteModuleLoader = () => import("@/routes/asset.licenses")
const route48: RouteModuleLoader = () => import("@/routes/asset.licenses.$license")
const route50: RouteModuleLoader = () => import("@/routes/asset.licenses.assignments")
const route49: RouteModuleLoader = () => import("@/routes/asset.licenses.assignments.$assignment")
const route53: RouteModuleLoader = () => import("@/routes/asset.vehicles")
const route52: RouteModuleLoader = () => import("@/routes/asset.vehicles.$vehicle")
const route55: RouteModuleLoader = () => import("@/routes/attendance.leave")
const route54: RouteModuleLoader = () => import("@/routes/attendance.leave.grants")
const route56: RouteModuleLoader = () => import("@/routes/attendance.schedules")
const route58: RouteModuleLoader = () => import("@/routes/attendance.shifts")
const route57: RouteModuleLoader = () => import("@/routes/attendance.shifts.notices")
const route59: RouteModuleLoader = () => import("@/routes/attendance.totals")
const route61: RouteModuleLoader = () => import("@/routes/catalog.offerings")
const route60: RouteModuleLoader = () => import("@/routes/catalog.offerings.$offering")
const route63: RouteModuleLoader = () => import("@/routes/catalog.price-lists")
const route62: RouteModuleLoader = () => import("@/routes/catalog.price-lists.$priceList")
const route67: RouteModuleLoader = () => import("@/routes/commerce.activities")
const route64: RouteModuleLoader = () => import("@/routes/commerce.activities.$activity")
const route65: RouteModuleLoader = () => import("@/routes/commerce.activities.counts")
const route66: RouteModuleLoader = () => import("@/routes/commerce.activities.summaries")
const route69: RouteModuleLoader = () => import("@/routes/commerce.contracts")
const route68: RouteModuleLoader = () =>
  import("@/routes/commerce.contracts.$contract.revisions.$revision.documents.$attachmentId")
const route70: RouteModuleLoader = () => import("@/routes/commerce.inventory.availability")
const route71: RouteModuleLoader = () => import("@/routes/commerce.inventory.dispatches")
const route73: RouteModuleLoader = () => import("@/routes/commerce.inventory.items")
const route72: RouteModuleLoader = () => import("@/routes/commerce.inventory.items.$item")
const route75: RouteModuleLoader = () => import("@/routes/commerce.inventory.locations")
const route74: RouteModuleLoader = () => import("@/routes/commerce.inventory.locations.$location")
const route76: RouteModuleLoader = () => import("@/routes/commerce.inventory.movements")
const route77: RouteModuleLoader = () => import("@/routes/commerce.inventory.on-hand")
const route78: RouteModuleLoader = () => import("@/routes/commerce.inventory.stocktakes")
const route79: RouteModuleLoader = () => import("@/routes/commerce.inventory.valuation")
const route86: RouteModuleLoader = () => import("@/routes/commerce.opportunities")
const route80: RouteModuleLoader = () => import("@/routes/commerce.opportunities.$opportunity")
const route81: RouteModuleLoader = () => import("@/routes/commerce.opportunities.aggregate")
const route82: RouteModuleLoader = () => import("@/routes/commerce.opportunities.dashboard")
const route83: RouteModuleLoader = () => import("@/routes/commerce.opportunities.reports")
const route85: RouteModuleLoader = () => import("@/routes/commerce.opportunities.stages")
const route84: RouteModuleLoader = () => import("@/routes/commerce.opportunities.stages.$stage")
const route87: RouteModuleLoader = () => import("@/routes/commerce.orders")
const route88: RouteModuleLoader = () => import("@/routes/commerce.purchases")
const route89: RouteModuleLoader = () => import("@/routes/commerce.quotations")
const route91: RouteModuleLoader = () => import("@/routes/commerce.signatures")
const route90: RouteModuleLoader = () =>
  import("@/routes/commerce.signatures.$signature.revisions.$revision.documents.$attachmentId")
const route96: RouteModuleLoader = () => import("@/routes/commerce.targets")
const route93: RouteModuleLoader = () => import("@/routes/commerce.targets.$target")
const route92: RouteModuleLoader = () => import("@/routes/commerce.targets.$target.outlook")
const route95: RouteModuleLoader = () => import("@/routes/commerce.targets.snapshots")
const route94: RouteModuleLoader = () => import("@/routes/commerce.targets.snapshots.$snapshot")
const route97: RouteModuleLoader = () => import("@/routes/company.account-directory")
const route98: RouteModuleLoader = () => import("@/routes/company.account-employee-links")
const route107: RouteModuleLoader = () => import("@/routes/company.application-requests")
const route103: RouteModuleLoader = () =>
  import("@/routes/company.application-requests.$applicationRequest")
const route99: RouteModuleLoader = () =>
  import("@/routes/company.application-requests.$applicationRequest.approve")
const route100: RouteModuleLoader = () =>
  import("@/routes/company.application-requests.$applicationRequest.reassign-workflow-step")
const route101: RouteModuleLoader = () =>
  import("@/routes/company.application-requests.$applicationRequest.reject")
const route102: RouteModuleLoader = () =>
  import("@/routes/company.application-requests.$applicationRequest.resubmit")
const route104: RouteModuleLoader = () => import("@/routes/company.application-requests.admin")
const route105: RouteModuleLoader = () => import("@/routes/company.application-requests.inbox")
const route106: RouteModuleLoader = () => import("@/routes/company.application-requests.me")
const route108: RouteModuleLoader = () =>
  import("@/routes/company.application-requests.workflow-repairs")
const route111: RouteModuleLoader = () => import("@/routes/company.application-templates")
const route109: RouteModuleLoader = () => import("@/routes/company.application-templates.$code")
const route110: RouteModuleLoader = () =>
  import("@/routes/company.application-templates.$code.workflow")
const route113: RouteModuleLoader = () => import("@/routes/company.approval-delegations")
const route112: RouteModuleLoader = () =>
  import("@/routes/company.approval-delegations.$approvalDelegation")
const route114: RouteModuleLoader = () => import("@/routes/company.audit-event-exports")
const route116: RouteModuleLoader = () => import("@/routes/company.audit-events")
const route115: RouteModuleLoader = () => import("@/routes/company.audit-events.$eventId")
const route117: RouteModuleLoader = () => import("@/routes/company.authority-resolutions")
const route118: RouteModuleLoader = () => import("@/routes/company.bootstrap")
const route121: RouteModuleLoader = () => import("@/routes/company.calendars")
const route119: RouteModuleLoader = () => import("@/routes/company.calendars.$calendar")
const route120: RouteModuleLoader = () => import("@/routes/company.calendars.business-days")
const route122: RouteModuleLoader = () => import("@/routes/company.capabilities")
const route123: RouteModuleLoader = () => import("@/routes/company.changes")
const route124: RouteModuleLoader = () => import("@/routes/company.current-profile")
const route126: RouteModuleLoader = () => import("@/routes/company.dashboard")
const route125: RouteModuleLoader = () => import("@/routes/company.dashboard.management")
const route127: RouteModuleLoader = () => import("@/routes/company.definitions")
const route129: RouteModuleLoader = () => import("@/routes/company.employee-directory")
const route128: RouteModuleLoader = () => import("@/routes/company.employee-directory.$code")
const route130: RouteModuleLoader = () => import("@/routes/company.employee-lifecycle.$code.events")
const route131: RouteModuleLoader = () => import("@/routes/company.employee-lifecycle.$code.state")
const route132: RouteModuleLoader = () => import("@/routes/company.employee-lifecycle.offboarding")
const route133: RouteModuleLoader = () => import("@/routes/company.employee-registrations")
const route134: RouteModuleLoader = () => import("@/routes/company.employees")
const route135: RouteModuleLoader = () => import("@/routes/company.employment-start-corrections")
const route136: RouteModuleLoader = () => import("@/routes/company.employments")
const route137: RouteModuleLoader = () => import("@/routes/company.external-identity-imports")
const route138: RouteModuleLoader = () => import("@/routes/company.features")
const route139: RouteModuleLoader = () => import("@/routes/company.grade-assignment-history")
const route140: RouteModuleLoader = () => import("@/routes/company.inbox.counts")
const route141: RouteModuleLoader = () => import("@/routes/company.my-direct-reports")
const route142: RouteModuleLoader = () => import("@/routes/company.my-organization-units")
const route143: RouteModuleLoader = () => import("@/routes/company.my-profile")
const route144: RouteModuleLoader = () => import("@/routes/company.my-unit-access")
const route145: RouteModuleLoader = () => import("@/routes/company.notifications")
const route146: RouteModuleLoader = () => import("@/routes/company.officers")
const route147: RouteModuleLoader = () => import("@/routes/company.organization-changes")
const route148: RouteModuleLoader = () => import("@/routes/company.organization-profile")
const route149: RouteModuleLoader = () => import("@/routes/company.organization-snapshots")
const route150: RouteModuleLoader = () => import("@/routes/company.organization-tree")
const route153: RouteModuleLoader = () => import("@/routes/company.organization-units")
const route152: RouteModuleLoader = () => import("@/routes/company.organization-units.$code")
const route151: RouteModuleLoader = () =>
  import("@/routes/company.organization-units.$code.members")
const route154: RouteModuleLoader = () => import("@/routes/company.people")
const route155: RouteModuleLoader = () => import("@/routes/company.person-external-accounts")
const route157: RouteModuleLoader = () => import("@/routes/company.personal-data-erasure-requests")
const route156: RouteModuleLoader = () =>
  import("@/routes/company.personal-data-erasure-requests.$personalDataErasureRequest.execute")
const route158: RouteModuleLoader = () => import("@/routes/company.personnel-action-events")
const route159: RouteModuleLoader = () => import("@/routes/company.personnel-action-executions")
const route160: RouteModuleLoader = () => import("@/routes/company.personnel-action-requests")
const route161: RouteModuleLoader = () => import("@/routes/company.personnel-actions")
const route162: RouteModuleLoader = () => import("@/routes/company.personnel-annotations")
const route163: RouteModuleLoader = () => import("@/routes/company.profile")
const route164: RouteModuleLoader = () => import("@/routes/company.reporting-lines.$employeeCode")
const route165: RouteModuleLoader = () =>
  import("@/routes/company.resource-history.$type.$resource")
const route166: RouteModuleLoader = () => import("@/routes/company.unit-roles")
const route171: RouteModuleLoader = () => import("@/routes/company.units")
const route170: RouteModuleLoader = () => import("@/routes/company.units.$unit")
const route167: RouteModuleLoader = () => import("@/routes/company.units.$unit.members.$account")
const route168: RouteModuleLoader = () => import("@/routes/company.units.$unit.privacy")
const route169: RouteModuleLoader = () => import("@/routes/company.units.$unit.roles.$role")
const route172: RouteModuleLoader = () => import("@/routes/compliance.incident-deadlines")
const route178: RouteModuleLoader = () => import("@/routes/compliance.incidents")
const route177: RouteModuleLoader = () => import("@/routes/compliance.incidents.$incident")
const route173: RouteModuleLoader = () => import("@/routes/compliance.incidents.$incident.entries")
const route174: RouteModuleLoader = () =>
  import("@/routes/compliance.incidents.$incident.judgments")
const route175: RouteModuleLoader = () =>
  import("@/routes/compliance.incidents.$incident.reminders")
const route176: RouteModuleLoader = () => import("@/routes/compliance.incidents.$incident.reports")
const route179: RouteModuleLoader = () => import("@/routes/compliance.privacy-notices")
const route180: RouteModuleLoader = () => import("@/routes/compliance.privacy-provisions")
const route186: RouteModuleLoader = () => import("@/routes/compliance.privacy-requests")
const route181: RouteModuleLoader = () =>
  import("@/routes/compliance.privacy-requests.$privacyRequest.actions")
const route182: RouteModuleLoader = () =>
  import("@/routes/compliance.privacy-requests.$privacyRequest.disclosures")
const route183: RouteModuleLoader = () =>
  import("@/routes/compliance.privacy-requests.$privacyRequest.erasures")
const route184: RouteModuleLoader = () =>
  import("@/routes/compliance.privacy-requests.$privacyRequest.health-erasures")
const route185: RouteModuleLoader = () =>
  import("@/routes/compliance.privacy-requests.$privacyRequest.verifications")
const route187: RouteModuleLoader = () => import("@/routes/compliance.whistleblowing-access-events")
const route188: RouteModuleLoader = () => import("@/routes/compliance.whistleblowing-designations")
const route189: RouteModuleLoader = () => import("@/routes/compliance.whistleblowing-entries")
const route190: RouteModuleLoader = () => import("@/routes/compliance.whistleblowing-exclusions")
const route191: RouteModuleLoader = () => import("@/routes/compliance.whistleblowing-follow-ups")
const route192: RouteModuleLoader = () => import("@/routes/compliance.whistleblowing-handlers")
const route193: RouteModuleLoader = () => import("@/routes/compliance.whistleblowing-notices")
const route194: RouteModuleLoader = () =>
  import("@/routes/compliance.whistleblowing-report-contents")
const route195: RouteModuleLoader = () =>
  import("@/routes/compliance.whistleblowing-report-revisions")
const route196: RouteModuleLoader = () => import("@/routes/compliance.whistleblowing-reports")
const route197: RouteModuleLoader = () => import("@/routes/compliance.whistleblowing-submissions")
const route198: RouteModuleLoader = () => import("@/routes/compliance.whistleblowing-summaries")
const route204: RouteModuleLoader = () => import("@/routes/external.affiliations")
const route203: RouteModuleLoader = () => import("@/routes/external.affiliations.$affiliation")
const route200: RouteModuleLoader = () =>
  import("@/routes/external.affiliations.$affiliation.notes")
const route199: RouteModuleLoader = () =>
  import("@/routes/external.affiliations.$affiliation.notes.$note")
const route202: RouteModuleLoader = () =>
  import("@/routes/external.affiliations.$affiliation.roles")
const route201: RouteModuleLoader = () =>
  import("@/routes/external.affiliations.$affiliation.roles.$role")
const route206: RouteModuleLoader = () => import("@/routes/external.bank-accounts")
const route205: RouteModuleLoader = () => import("@/routes/external.bank-accounts.$bankAccount")
const route208: RouteModuleLoader = () => import("@/routes/external.contacts")
const route207: RouteModuleLoader = () => import("@/routes/external.contacts.$contact")
const route210: RouteModuleLoader = () => import("@/routes/external.counterparties")
const route209: RouteModuleLoader = () => import("@/routes/external.counterparties.$counterparty")
const route212: RouteModuleLoader = () => import("@/routes/external.credit-limits")
const route211: RouteModuleLoader = () => import("@/routes/external.credit-limits.effective")
const route222: RouteModuleLoader = () => import("@/routes/external.organizations")
const route218: RouteModuleLoader = () => import("@/routes/external.organizations.$organization")
const route213: RouteModuleLoader = () =>
  import("@/routes/external.organizations.$organization.chart")
const route215: RouteModuleLoader = () =>
  import("@/routes/external.organizations.$organization.departments")
const route214: RouteModuleLoader = () =>
  import("@/routes/external.organizations.$organization.departments.$department")
const route217: RouteModuleLoader = () =>
  import("@/routes/external.organizations.$organization.notes")
const route216: RouteModuleLoader = () =>
  import("@/routes/external.organizations.$organization.notes.$note")
const route219: RouteModuleLoader = () => import("@/routes/external.organizations.registrations")
const route221: RouteModuleLoader = () => import("@/routes/external.organizations.relations")
const route220: RouteModuleLoader = () =>
  import("@/routes/external.organizations.relations.$relation")
const route227: RouteModuleLoader = () => import("@/routes/external.people")
const route225: RouteModuleLoader = () => import("@/routes/external.people.$person")
const route224: RouteModuleLoader = () => import("@/routes/external.people.$person.notes")
const route223: RouteModuleLoader = () => import("@/routes/external.people.$person.notes.$note")
const route226: RouteModuleLoader = () => import("@/routes/external.people.registrations")
const route229: RouteModuleLoader = () => import("@/routes/external.screenings")
const route228: RouteModuleLoader = () => import("@/routes/external.screenings.$screening")
const route235: RouteModuleLoader = () => import("@/routes/goal.objectives")
const route230: RouteModuleLoader = () => import("@/routes/goal.objectives.$objective")
const route232: RouteModuleLoader = () => import("@/routes/goal.objectives.indicators")
const route231: RouteModuleLoader = () => import("@/routes/goal.objectives.indicators.$indicator")
const route234: RouteModuleLoader = () => import("@/routes/goal.objectives.measurements")
const route233: RouteModuleLoader = () =>
  import("@/routes/goal.objectives.measurements.$measurement")
const route241: RouteModuleLoader = () => import("@/routes/governance.meetings")
const route240: RouteModuleLoader = () => import("@/routes/governance.meetings.$meeting")
const route236: RouteModuleLoader = () => import("@/routes/governance.meetings.$meeting.minutes")
const route237: RouteModuleLoader = () =>
  import("@/routes/governance.meetings.$meeting.resolutions")
const route238: RouteModuleLoader = () =>
  import("@/routes/governance.meetings.$meeting.revisions.$revision.documents.$attachmentId")
const route239: RouteModuleLoader = () => import("@/routes/governance.meetings.$meeting.signatures")
const route246: RouteModuleLoader = () => import("@/routes/governance.regulations")
const route242: RouteModuleLoader = () =>
  import("@/routes/governance.regulations.$regulation.acknowledgments")
const route243: RouteModuleLoader = () =>
  import("@/routes/governance.regulations.$regulation.events")
const route244: RouteModuleLoader = () =>
  import("@/routes/governance.regulations.$regulation.revisions.$revision.documents.$attachmentId")
const route245: RouteModuleLoader = () => import("@/routes/governance.regulations.effective")
const route247: RouteModuleLoader = () => import("@/routes/governance.resolution-articles")
const route248: RouteModuleLoader = () => import("@/routes/governance.resolution-inspections")
const route249: RouteModuleLoader = () => import("@/routes/governance.shareholder-classes")
const route250: RouteModuleLoader = () => import("@/routes/governance.shareholder-inspections")
const route251: RouteModuleLoader = () => import("@/routes/governance.shareholder-movements")
const route252: RouteModuleLoader = () => import("@/routes/governance.shareholder-register")
const route255: RouteModuleLoader = () => import("@/routes/governance.shareholders")
const route254: RouteModuleLoader = () => import("@/routes/governance.shareholders.$shareholder")
const route253: RouteModuleLoader = () =>
  import("@/routes/governance.shareholders.$shareholder.links")
const route258: RouteModuleLoader = () => import("@/routes/governance.written-resolutions")
const route257: RouteModuleLoader = () =>
  import("@/routes/governance.written-resolutions.$writtenResolution")
const route256: RouteModuleLoader = () =>
  import("@/routes/governance.written-resolutions.$writtenResolution.consents")
const route262: RouteModuleLoader = () => import("@/routes/knowledge.announcements")
const route261: RouteModuleLoader = () => import("@/routes/knowledge.announcements.$announcement")
const route259: RouteModuleLoader = () =>
  import("@/routes/knowledge.announcements.$announcement.acknowledgments")
const route260: RouteModuleLoader = () =>
  import("@/routes/knowledge.announcements.$announcement.reminders")
const route264: RouteModuleLoader = () => import("@/routes/knowledge.documents")
const route263: RouteModuleLoader = () => import("@/routes/knowledge.documents.$document")
const route268: RouteModuleLoader = () => import("@/routes/knowledge.files")
const route267: RouteModuleLoader = () => import("@/routes/knowledge.files.$file")
const route265: RouteModuleLoader = () =>
  import("@/routes/knowledge.files.$file.links.$type.$record")
const route266: RouteModuleLoader = () =>
  import("@/routes/knowledge.files.$file.revisions.$revision.attachments.$attachmentId")
const route274: RouteModuleLoader = () => import("@/routes/marketing.campaigns")
const route270: RouteModuleLoader = () => import("@/routes/marketing.campaigns.$campaign")
const route269: RouteModuleLoader = () =>
  import("@/routes/marketing.campaigns.$campaign.members.$type.$record")
const route272: RouteModuleLoader = () => import("@/routes/marketing.campaigns.members")
const route271: RouteModuleLoader = () => import("@/routes/marketing.campaigns.members.additions")
const route273: RouteModuleLoader = () => import("@/routes/marketing.campaigns.summaries")
const route277: RouteModuleLoader = () => import("@/routes/marketing.leads")
const route276: RouteModuleLoader = () => import("@/routes/marketing.leads.$lead")
const route275: RouteModuleLoader = () => import("@/routes/marketing.leads.$lead.conversion")
const route279: RouteModuleLoader = () => import("@/routes/safety.accidents")
const route278: RouteModuleLoader = () => import("@/routes/safety.accidents.reports")
const route281: RouteModuleLoader = () => import("@/routes/safety.committees")
const route280: RouteModuleLoader = () => import("@/routes/safety.committees.meetings")
const route282: RouteModuleLoader = () => import("@/routes/safety.driving.activities")
const route283: RouteModuleLoader = () => import("@/routes/safety.driving.alcohol-checks")
const route284: RouteModuleLoader = () => import("@/routes/safety.driving.detectors")
const route285: RouteModuleLoader = () => import("@/routes/safety.driving.logs")
const route286: RouteModuleLoader = () => import("@/routes/safety.driving.maintenances")
const route287: RouteModuleLoader = () => import("@/routes/safety.driving.managers")
const route288: RouteModuleLoader = () => import("@/routes/safety.health.access-events")
const route289: RouteModuleLoader = () => import("@/routes/safety.health.designations")
const route291: RouteModuleLoader = () => import("@/routes/safety.health.records")
const route290: RouteModuleLoader = () => import("@/routes/safety.health.records.$record")
const route297: RouteModuleLoader = () => import("@/routes/support.feedback")
const route294: RouteModuleLoader = () => import("@/routes/support.feedback.$feedback")
const route292: RouteModuleLoader = () => import("@/routes/support.feedback.$feedback.changes")
const route293: RouteModuleLoader = () => import("@/routes/support.feedback.$feedback.replies")
const route296: RouteModuleLoader = () => import("@/routes/support.feedback.labels")
const route295: RouteModuleLoader = () => import("@/routes/support.feedback.labels.$label")
const route304: RouteModuleLoader = () => import("@/routes/support.inquiries")
const route298: RouteModuleLoader = () => import("@/routes/support.inquiries.$inquiry.entries")
const route299: RouteModuleLoader = () => import("@/routes/support.inquiries.$inquiry.erasure")
const route300: RouteModuleLoader = () => import("@/routes/support.inquiries.$inquiry.harassment")
const route301: RouteModuleLoader = () => import("@/routes/support.inquiries.$inquiry.links")
const route302: RouteModuleLoader = () => import("@/routes/support.inquiries.assignees")
const route303: RouteModuleLoader = () => import("@/routes/support.inquiries.disclosure")
const route312: RouteModuleLoader = () => import("@/routes/system.accounts")
const route311: RouteModuleLoader = () => import("@/routes/system.accounts.$accountId")
const route306: RouteModuleLoader = () => import("@/routes/system.accounts.$accountId.identities")
const route305: RouteModuleLoader = () =>
  import("@/routes/system.accounts.$accountId.identities.$identityId")
const route307: RouteModuleLoader = () =>
  import("@/routes/system.accounts.$accountId.passkey-enrollments")
const route308: RouteModuleLoader = () =>
  import("@/routes/system.accounts.$accountId.password-credentials")
const route310: RouteModuleLoader = () =>
  import("@/routes/system.accounts.$accountId.role-bindings")
const route309: RouteModuleLoader = () =>
  import("@/routes/system.accounts.$accountId.role-bindings.$bindingId")
const route315: RouteModuleLoader = () => import("@/routes/system.applications")
const route314: RouteModuleLoader = () => import("@/routes/system.applications.$application")
const route313: RouteModuleLoader = () => import("@/routes/system.applications.$application.access")
const route320: RouteModuleLoader = () => import("@/routes/system.attachments")
const route318: RouteModuleLoader = () => import("@/routes/system.attachments.$attachmentId")
const route317: RouteModuleLoader = () =>
  import("@/routes/system.attachments.$attachmentId.preservations")
const route316: RouteModuleLoader = () =>
  import("@/routes/system.attachments.$attachmentId.preservations.$preservationId.release")
const route319: RouteModuleLoader = () => import("@/routes/system.attachments.purge-unlinked")
const route321: RouteModuleLoader = () => import("@/routes/system.audit-disclosure-policies")
const route323: RouteModuleLoader = () => import("@/routes/system.audit-events")
const route322: RouteModuleLoader = () => import("@/routes/system.audit-events.$eventId")
const route324: RouteModuleLoader = () => import("@/routes/system.auth.password.reset")
const route325: RouteModuleLoader = () => import("@/routes/system.batch-jobs")
const route326: RouteModuleLoader = () => import("@/routes/system.bootstrap")
const route328: RouteModuleLoader = () => import("@/routes/system.connectors")
const route327: RouteModuleLoader = () => import("@/routes/system.connectors.$connectorId")
const route329: RouteModuleLoader = () => import("@/routes/system.health")
const route330: RouteModuleLoader = () => import("@/routes/system.machine-sessions")
const route333: RouteModuleLoader = () => import("@/routes/system.notifications")
const route331: RouteModuleLoader = () => import("@/routes/system.notifications.$notification")
const route332: RouteModuleLoader = () => import("@/routes/system.notifications.messages")
const route334: RouteModuleLoader = () => import("@/routes/system.notifications.unread-count")
const route335: RouteModuleLoader = () => import("@/routes/system.operation-controls")
const route336: RouteModuleLoader = () => import("@/routes/system.passkey-recoveries")
const route337: RouteModuleLoader = () => import("@/routes/system.permission-definitions")
const route341: RouteModuleLoader = () => import("@/routes/system.principals")
const route340: RouteModuleLoader = () => import("@/routes/system.principals.$principalId")
const route339: RouteModuleLoader = () =>
  import("@/routes/system.principals.$principalId.machine-credentials")
const route338: RouteModuleLoader = () =>
  import("@/routes/system.principals.$principalId.machine-credentials.$credentialId")
const route343: RouteModuleLoader = () => import("@/routes/system.roles")
const route342: RouteModuleLoader = () => import("@/routes/system.roles.$roleId")
const route344: RouteModuleLoader = () => import("@/routes/system.step-up-grants")
const route346: RouteModuleLoader = () => import("@/routes/talent.development")
const route345: RouteModuleLoader = () => import("@/routes/talent.development.$development")
const route348: RouteModuleLoader = () => import("@/routes/talent.meetings")
const route347: RouteModuleLoader = () => import("@/routes/talent.meetings.$meeting")
const route350: RouteModuleLoader = () => import("@/routes/talent.recognition")
const route349: RouteModuleLoader = () => import("@/routes/talent.recognition.$recognition")
const route352: RouteModuleLoader = () => import("@/routes/talent.recruitments.applications")
const route351: RouteModuleLoader = () =>
  import("@/routes/talent.recruitments.applications.$application.revisions.$revision.documents.$attachmentId")
const route353: RouteModuleLoader = () => import("@/routes/talent.recruitments.erasures")
const route354: RouteModuleLoader = () => import("@/routes/talent.recruitments.postings")
const route356: RouteModuleLoader = () => import("@/routes/talent.responses")
const route355: RouteModuleLoader = () => import("@/routes/talent.responses.$response")
const route358: RouteModuleLoader = () => import("@/routes/talent.reviews.cycles")
const route357: RouteModuleLoader = () => import("@/routes/talent.reviews.cycles.$cycle")
const route362: RouteModuleLoader = () => import("@/routes/talent.reviews.sheets")
const route361: RouteModuleLoader = () => import("@/routes/talent.reviews.sheets.$sheet")
const route359: RouteModuleLoader = () => import("@/routes/talent.reviews.sheets.$sheet.commands")
const route360: RouteModuleLoader = () => import("@/routes/talent.reviews.sheets.$sheet.history")
const route364: RouteModuleLoader = () => import("@/routes/talent.surveys")
const route363: RouteModuleLoader = () => import("@/routes/talent.surveys.$survey")
const route367: RouteModuleLoader = () => import("@/routes/work.plans.phases")
const route366: RouteModuleLoader = () => import("@/routes/work.plans.phases.$phase")
const route365: RouteModuleLoader = () => import("@/routes/work.plans.phases.$phase.impact")
const route369: RouteModuleLoader = () => import("@/routes/work.plans.reports")
const route368: RouteModuleLoader = () => import("@/routes/work.plans.reports.$report")
const route372: RouteModuleLoader = () => import("@/routes/work.projects")
const route370: RouteModuleLoader = () => import("@/routes/work.projects.$record")
const route371: RouteModuleLoader = () => import("@/routes/work.projects.handovers")
const route375: RouteModuleLoader = () => import("@/routes/work.routines.definitions")
const route374: RouteModuleLoader = () => import("@/routes/work.routines.definitions.$slug")
const route373: RouteModuleLoader = () =>
  import("@/routes/work.routines.definitions.$slug.replacement")
const route376: RouteModuleLoader = () => import("@/routes/work.routines.heartbeats")
const route378: RouteModuleLoader = () => import("@/routes/work.routines.runs")
const route377: RouteModuleLoader = () => import("@/routes/work.routines.runs.$run")
const route379: RouteModuleLoader = () => import("@/routes/work.routines.statistics")
const route391: RouteModuleLoader = () => import("@/routes/work.tasks")
const route390: RouteModuleLoader = () => import("@/routes/work.tasks.$task")
const route380: RouteModuleLoader = () => import("@/routes/work.tasks.$task.accept")
const route381: RouteModuleLoader = () => import("@/routes/work.tasks.$task.approve")
const route382: RouteModuleLoader = () => import("@/routes/work.tasks.$task.cancel")
const route383: RouteModuleLoader = () => import("@/routes/work.tasks.$task.evidence.$attachmentId")
const route386: RouteModuleLoader = () => import("@/routes/work.tasks.$task.handovers")
const route384: RouteModuleLoader = () => import("@/routes/work.tasks.$task.handovers.accept")
const route385: RouteModuleLoader = () => import("@/routes/work.tasks.$task.handovers.decline")
const route387: RouteModuleLoader = () => import("@/routes/work.tasks.$task.history")
const route388: RouteModuleLoader = () => import("@/routes/work.tasks.$task.results")
const route389: RouteModuleLoader = () => import("@/routes/work.tasks.$task.return")

const ROUTES: ReadonlyArray<readonly [RouteMethod, string, RouteModuleLoader]> = [
  ["GET", "/accounting/billing-plans", route0],
  ["POST", "/accounting/billing-plans", route0],
  ["GET", "/accounting/budgets", route3],
  ["POST", "/accounting/budgets", route3],
  ["DELETE", "/accounting/budgets/:budget", route1],
  ["GET", "/accounting/budgets/:budget/variance", route2],
  ["GET", "/accounting/cash/accounts", route4],
  ["POST", "/accounting/cash/accounts", route4],
  ["GET", "/accounting/cash/balances", route5],
  ["POST", "/accounting/cash/balances", route5],
  ["GET", "/accounting/cash/forecast", route6],
  ["GET", "/accounting/cash/movements", route7],
  ["POST", "/accounting/cash/movements", route7],
  ["GET", "/accounting/cash/reconciliations", route8],
  ["GET", "/accounting/expenses", route10],
  ["POST", "/accounting/expenses", route10],
  ["GET", "/accounting/expenses/:expense/revisions/:revision/evidence/:attachmentId", route9],
  ["GET", "/accounting/fixed-assets", route14],
  ["POST", "/accounting/fixed-assets", route14],
  ["GET", "/accounting/fixed-assets/property-tax", route12],
  ["GET", "/accounting/fixed-assets/runs", route13],
  ["POST", "/accounting/fixed-assets/runs", route13],
  ["GET", "/accounting/fixed-assets/:asset/schedule", route11],
  ["GET", "/accounting/invoices", route18],
  ["POST", "/accounting/invoices", route18],
  ["GET", "/accounting/invoices/payments", route16],
  ["POST", "/accounting/invoices/payments", route16],
  ["GET", "/accounting/invoices/receivables", route17],
  ["GET", "/accounting/invoices/:invoice/revisions/:revision/approval-lines", route15],
  ["GET", "/accounting/journals/accounts", route19],
  ["POST", "/accounting/journals/accounts", route19],
  ["GET", "/accounting/journals/entries", route22],
  ["POST", "/accounting/journals/entries", route22],
  ["GET", "/accounting/journals/entries/:entry/revisions/:revision/approval-lines", route20],
  [
    "GET",
    "/accounting/journals/entries/:entry/revisions/:revision/evidence/:attachmentId",
    route21,
  ],
  ["GET", "/accounting/journals/ledgers", route23],
  ["GET", "/accounting/journals/periods", route24],
  ["POST", "/accounting/journals/periods", route24],
  ["GET", "/accounting/journals/trial-balances", route25],
  ["GET", "/accounting/payment-requests", route27],
  ["POST", "/accounting/payment-requests", route27],
  [
    "GET",
    "/accounting/payment-requests/:paymentRequest/revisions/:revision/evidence/:attachmentId",
    route26,
  ],
  ["GET", "/accounting/payroll/results", route29],
  ["POST", "/accounting/payroll/results", route29],
  ["GET", "/accounting/payroll/results/totals", route28],
  ["GET", "/accounting/profitability/labor-rates", route30],
  ["POST", "/accounting/profitability/labor-rates", route30],
  ["GET", "/accounting/profitability/offerings", route31],
  ["GET", "/accounting/profitability/projects", route32],
  ["GET", "/accounting/revenue-schedules", route34],
  ["POST", "/accounting/revenue-schedules", route34],
  ["GET", "/accounting/revenue-schedules/totals", route33],
  ["POST", "/accounting/taxes/calculations", route35],
  ["POST", "/accounting/taxes/deductions", route36],
  ["GET", "/accounting/taxes/profiles", route37],
  ["POST", "/accounting/taxes/profiles", route37],
  ["GET", "/accounting/taxes/rules", route38],
  ["POST", "/app/collections", route43],
  ["POST", "/app/collections/exceptions", route39],
  ["POST", "/app/collections/grants", route40],
  ["POST", "/app/collections/inspect", route41],
  ["POST", "/app/collections/search", route42],
  ["GET", "/asset/bookings", route45],
  ["POST", "/asset/bookings", route45],
  ["DELETE", "/asset/bookings/:booking", route44],
  ["GET", "/asset/equipment", route47],
  ["POST", "/asset/equipment", route47],
  ["DELETE", "/asset/equipment/:equipment", route46],
  ["GET", "/asset/licenses", route51],
  ["POST", "/asset/licenses", route51],
  ["GET", "/asset/licenses/assignments", route50],
  ["POST", "/asset/licenses/assignments", route50],
  ["DELETE", "/asset/licenses/assignments/:assignment", route49],
  ["DELETE", "/asset/licenses/:license", route48],
  ["GET", "/asset/vehicles", route53],
  ["POST", "/asset/vehicles", route53],
  ["DELETE", "/asset/vehicles/:vehicle", route52],
  ["GET", "/attendance/leave", route55],
  ["POST", "/attendance/leave", route55],
  ["GET", "/attendance/leave/grants", route54],
  ["POST", "/attendance/leave/grants", route54],
  ["GET", "/attendance/schedules", route56],
  ["POST", "/attendance/schedules", route56],
  ["GET", "/attendance/shifts", route58],
  ["POST", "/attendance/shifts", route58],
  ["GET", "/attendance/shifts/notices", route57],
  ["POST", "/attendance/shifts/notices", route57],
  ["GET", "/attendance/totals", route59],
  ["GET", "/catalog/offerings", route61],
  ["POST", "/catalog/offerings", route61],
  ["DELETE", "/catalog/offerings/:offering", route60],
  ["GET", "/catalog/price-lists", route63],
  ["POST", "/catalog/price-lists", route63],
  ["DELETE", "/catalog/price-lists/:priceList", route62],
  ["GET", "/commerce/activities", route67],
  ["POST", "/commerce/activities", route67],
  ["GET", "/commerce/activities/counts", route65],
  ["GET", "/commerce/activities/summaries", route66],
  ["DELETE", "/commerce/activities/:activity", route64],
  ["GET", "/commerce/contracts", route69],
  ["POST", "/commerce/contracts", route69],
  ["GET", "/commerce/contracts/:contract/revisions/:revision/documents/:attachmentId", route68],
  ["GET", "/commerce/inventory/availability", route70],
  ["GET", "/commerce/inventory/dispatches", route71],
  ["POST", "/commerce/inventory/dispatches", route71],
  ["GET", "/commerce/inventory/items", route73],
  ["POST", "/commerce/inventory/items", route73],
  ["DELETE", "/commerce/inventory/items/:item", route72],
  ["GET", "/commerce/inventory/locations", route75],
  ["POST", "/commerce/inventory/locations", route75],
  ["DELETE", "/commerce/inventory/locations/:location", route74],
  ["GET", "/commerce/inventory/movements", route76],
  ["POST", "/commerce/inventory/movements", route76],
  ["GET", "/commerce/inventory/on-hand", route77],
  ["GET", "/commerce/inventory/stocktakes", route78],
  ["POST", "/commerce/inventory/stocktakes", route78],
  ["GET", "/commerce/inventory/valuation", route79],
  ["GET", "/commerce/opportunities", route86],
  ["POST", "/commerce/opportunities", route86],
  ["GET", "/commerce/opportunities/aggregate", route81],
  ["GET", "/commerce/opportunities/dashboard", route82],
  ["GET", "/commerce/opportunities/reports", route83],
  ["POST", "/commerce/opportunities/reports", route83],
  ["GET", "/commerce/opportunities/stages", route85],
  ["POST", "/commerce/opportunities/stages", route85],
  ["DELETE", "/commerce/opportunities/stages/:stage", route84],
  ["DELETE", "/commerce/opportunities/:opportunity", route80],
  ["GET", "/commerce/orders", route87],
  ["POST", "/commerce/orders", route87],
  ["GET", "/commerce/purchases", route88],
  ["POST", "/commerce/purchases", route88],
  ["GET", "/commerce/quotations", route89],
  ["POST", "/commerce/quotations", route89],
  ["GET", "/commerce/signatures", route91],
  ["POST", "/commerce/signatures", route91],
  ["GET", "/commerce/signatures/:signature/revisions/:revision/documents/:attachmentId", route90],
  ["GET", "/commerce/targets", route96],
  ["POST", "/commerce/targets", route96],
  ["GET", "/commerce/targets/snapshots", route95],
  ["POST", "/commerce/targets/snapshots", route95],
  ["DELETE", "/commerce/targets/snapshots/:snapshot", route94],
  ["DELETE", "/commerce/targets/:target", route93],
  ["GET", "/commerce/targets/:target/outlook", route92],
  ["GET", "/company/account-directory", route97],
  ["GET", "/company/account-employee-links", route98],
  ["POST", "/company/account-employee-links", route98],
  ["GET", "/company/application-requests", route107],
  ["POST", "/company/application-requests", route107],
  ["GET", "/company/application-requests/admin", route104],
  ["GET", "/company/application-requests/inbox", route105],
  ["GET", "/company/application-requests/me", route106],
  ["GET", "/company/application-requests/workflow-repairs", route108],
  ["GET", "/company/application-requests/:applicationRequest", route103],
  ["DELETE", "/company/application-requests/:applicationRequest", route103],
  ["POST", "/company/application-requests/:applicationRequest/approve", route99],
  ["POST", "/company/application-requests/:applicationRequest/reassign-workflow-step", route100],
  ["POST", "/company/application-requests/:applicationRequest/reject", route101],
  ["POST", "/company/application-requests/:applicationRequest/resubmit", route102],
  ["GET", "/company/application-templates", route111],
  ["POST", "/company/application-templates", route111],
  ["GET", "/company/application-templates/:code", route109],
  ["PUT", "/company/application-templates/:code", route109],
  ["DELETE", "/company/application-templates/:code", route109],
  ["GET", "/company/application-templates/:code/workflow", route110],
  ["PUT", "/company/application-templates/:code/workflow", route110],
  ["GET", "/company/approval-delegations", route113],
  ["POST", "/company/approval-delegations", route113],
  ["DELETE", "/company/approval-delegations/:approvalDelegation", route112],
  ["POST", "/company/audit-event-exports", route114],
  ["GET", "/company/audit-events", route116],
  ["GET", "/company/audit-events/:eventId", route115],
  ["POST", "/company/authority-resolutions", route117],
  ["POST", "/company/bootstrap", route118],
  ["GET", "/company/calendars", route121],
  ["POST", "/company/calendars", route121],
  ["GET", "/company/calendars/business-days", route120],
  ["DELETE", "/company/calendars/:calendar", route119],
  ["GET", "/company/capabilities", route122],
  ["GET", "/company/changes", route123],
  ["GET", "/company/current-profile", route124],
  ["GET", "/company/dashboard", route126],
  ["GET", "/company/dashboard/management", route125],
  ["GET", "/company/definitions", route127],
  ["POST", "/company/definitions", route127],
  ["GET", "/company/employee-directory", route129],
  ["GET", "/company/employee-directory/:code", route128],
  ["PUT", "/company/employee-directory/:code", route128],
  ["GET", "/company/employee-lifecycle/offboarding", route132],
  ["POST", "/company/employee-lifecycle/offboarding", route132],
  ["GET", "/company/employee-lifecycle/:code/events", route130],
  ["GET", "/company/employee-lifecycle/:code/state", route131],
  ["POST", "/company/employee-registrations", route133],
  ["GET", "/company/employees", route134],
  ["POST", "/company/employees", route134],
  ["GET", "/company/employment-start-corrections", route135],
  ["POST", "/company/employment-start-corrections", route135],
  ["GET", "/company/employments", route136],
  ["POST", "/company/employments", route136],
  ["POST", "/company/external-identity-imports", route137],
  ["GET", "/company/features", route138],
  ["GET", "/company/grade-assignment-history", route139],
  ["GET", "/company/inbox/counts", route140],
  ["GET", "/company/my-direct-reports", route141],
  ["GET", "/company/my-organization-units", route142],
  ["GET", "/company/my-profile", route143],
  ["PUT", "/company/my-profile", route143],
  ["GET", "/company/my-unit-access", route144],
  ["POST", "/company/notifications", route145],
  ["GET", "/company/officers", route146],
  ["POST", "/company/officers", route146],
  ["POST", "/company/organization-changes", route147],
  ["GET", "/company/organization-profile", route148],
  ["PUT", "/company/organization-profile", route148],
  ["GET", "/company/organization-snapshots", route149],
  ["GET", "/company/organization-tree", route150],
  ["GET", "/company/organization-units", route153],
  ["POST", "/company/organization-units", route153],
  ["GET", "/company/organization-units/:code", route152],
  ["PUT", "/company/organization-units/:code", route152],
  ["DELETE", "/company/organization-units/:code", route152],
  ["GET", "/company/organization-units/:code/members", route151],
  ["GET", "/company/people", route154],
  ["POST", "/company/people", route154],
  ["GET", "/company/person-external-accounts", route155],
  ["POST", "/company/person-external-accounts", route155],
  ["POST", "/company/personal-data-erasure-requests", route157],
  ["POST", "/company/personal-data-erasure-requests/:personalDataErasureRequest/execute", route156],
  ["GET", "/company/personnel-action-events", route158],
  ["POST", "/company/personnel-action-executions", route159],
  ["GET", "/company/personnel-action-requests", route160],
  ["POST", "/company/personnel-action-requests", route160],
  ["GET", "/company/personnel-actions", route161],
  ["GET", "/company/personnel-annotations", route162],
  ["GET", "/company/profile", route163],
  ["POST", "/company/profile", route163],
  ["GET", "/company/reporting-lines/:employeeCode", route164],
  ["GET", "/company/resource-history/:type/:resource", route165],
  ["GET", "/company/unit-roles", route166],
  ["GET", "/company/units", route171],
  ["POST", "/company/units", route171],
  ["GET", "/company/units/:unit", route170],
  ["PUT", "/company/units/:unit", route170],
  ["PUT", "/company/units/:unit/members/:account", route167],
  ["DELETE", "/company/units/:unit/members/:account", route167],
  ["PUT", "/company/units/:unit/privacy", route168],
  ["PUT", "/company/units/:unit/roles/:role", route169],
  ["DELETE", "/company/units/:unit/roles/:role", route169],
  ["GET", "/compliance/incident-deadlines", route172],
  ["GET", "/compliance/incidents", route178],
  ["POST", "/compliance/incidents", route178],
  ["GET", "/compliance/incidents/:incident", route177],
  ["GET", "/compliance/incidents/:incident/entries", route173],
  ["POST", "/compliance/incidents/:incident/entries", route173],
  ["POST", "/compliance/incidents/:incident/judgments", route174],
  ["POST", "/compliance/incidents/:incident/reminders", route175],
  ["POST", "/compliance/incidents/:incident/reports", route176],
  ["GET", "/compliance/privacy-notices", route179],
  ["POST", "/compliance/privacy-notices", route179],
  ["GET", "/compliance/privacy-provisions", route180],
  ["POST", "/compliance/privacy-provisions", route180],
  ["GET", "/compliance/privacy-requests", route186],
  ["POST", "/compliance/privacy-requests", route186],
  ["GET", "/compliance/privacy-requests/:privacyRequest/actions", route181],
  ["POST", "/compliance/privacy-requests/:privacyRequest/actions", route181],
  ["POST", "/compliance/privacy-requests/:privacyRequest/disclosures", route182],
  ["POST", "/compliance/privacy-requests/:privacyRequest/erasures", route183],
  ["POST", "/compliance/privacy-requests/:privacyRequest/health-erasures", route184],
  ["GET", "/compliance/privacy-requests/:privacyRequest/verifications", route185],
  ["POST", "/compliance/privacy-requests/:privacyRequest/verifications", route185],
  ["GET", "/compliance/whistleblowing-access-events", route187],
  ["GET", "/compliance/whistleblowing-designations", route188],
  ["POST", "/compliance/whistleblowing-designations", route188],
  ["POST", "/compliance/whistleblowing-entries", route189],
  ["GET", "/compliance/whistleblowing-exclusions", route190],
  ["POST", "/compliance/whistleblowing-exclusions", route190],
  ["POST", "/compliance/whistleblowing-follow-ups", route191],
  ["GET", "/compliance/whistleblowing-handlers", route192],
  ["GET", "/compliance/whistleblowing-notices", route193],
  ["POST", "/compliance/whistleblowing-notices", route193],
  ["GET", "/compliance/whistleblowing-report-contents", route194],
  ["POST", "/compliance/whistleblowing-report-revisions", route195],
  ["GET", "/compliance/whistleblowing-reports", route196],
  ["POST", "/compliance/whistleblowing-submissions", route197],
  ["GET", "/compliance/whistleblowing-summaries", route198],
  ["GET", "/external/affiliations", route204],
  ["POST", "/external/affiliations", route204],
  ["DELETE", "/external/affiliations/:affiliation", route203],
  ["GET", "/external/affiliations/:affiliation/notes", route200],
  ["POST", "/external/affiliations/:affiliation/notes", route200],
  ["DELETE", "/external/affiliations/:affiliation/notes/:note", route199],
  ["GET", "/external/affiliations/:affiliation/roles", route202],
  ["POST", "/external/affiliations/:affiliation/roles", route202],
  ["DELETE", "/external/affiliations/:affiliation/roles/:role", route201],
  ["GET", "/external/bank-accounts", route206],
  ["POST", "/external/bank-accounts", route206],
  ["DELETE", "/external/bank-accounts/:bankAccount", route205],
  ["GET", "/external/contacts", route208],
  ["POST", "/external/contacts", route208],
  ["DELETE", "/external/contacts/:contact", route207],
  ["GET", "/external/counterparties", route210],
  ["POST", "/external/counterparties", route210],
  ["DELETE", "/external/counterparties/:counterparty", route209],
  ["GET", "/external/credit-limits", route212],
  ["POST", "/external/credit-limits", route212],
  ["GET", "/external/credit-limits/effective", route211],
  ["GET", "/external/organizations", route222],
  ["POST", "/external/organizations", route222],
  ["POST", "/external/organizations/registrations", route219],
  ["GET", "/external/organizations/relations", route221],
  ["POST", "/external/organizations/relations", route221],
  ["DELETE", "/external/organizations/relations/:relation", route220],
  ["DELETE", "/external/organizations/:organization", route218],
  ["GET", "/external/organizations/:organization/chart", route213],
  ["GET", "/external/organizations/:organization/departments", route215],
  ["POST", "/external/organizations/:organization/departments", route215],
  ["DELETE", "/external/organizations/:organization/departments/:department", route214],
  ["GET", "/external/organizations/:organization/notes", route217],
  ["POST", "/external/organizations/:organization/notes", route217],
  ["DELETE", "/external/organizations/:organization/notes/:note", route216],
  ["GET", "/external/people", route227],
  ["POST", "/external/people", route227],
  ["POST", "/external/people/registrations", route226],
  ["DELETE", "/external/people/:person", route225],
  ["GET", "/external/people/:person/notes", route224],
  ["POST", "/external/people/:person/notes", route224],
  ["DELETE", "/external/people/:person/notes/:note", route223],
  ["GET", "/external/screenings", route229],
  ["POST", "/external/screenings", route229],
  ["DELETE", "/external/screenings/:screening", route228],
  ["GET", "/goal/objectives", route235],
  ["POST", "/goal/objectives", route235],
  ["GET", "/goal/objectives/indicators", route232],
  ["POST", "/goal/objectives/indicators", route232],
  ["DELETE", "/goal/objectives/indicators/:indicator", route231],
  ["GET", "/goal/objectives/measurements", route234],
  ["POST", "/goal/objectives/measurements", route234],
  ["DELETE", "/goal/objectives/measurements/:measurement", route233],
  ["DELETE", "/goal/objectives/:objective", route230],
  ["GET", "/governance/meetings", route241],
  ["POST", "/governance/meetings", route241],
  ["GET", "/governance/meetings/:meeting", route240],
  ["POST", "/governance/meetings/:meeting/minutes", route236],
  ["POST", "/governance/meetings/:meeting/resolutions", route237],
  ["GET", "/governance/meetings/:meeting/revisions/:revision/documents/:attachmentId", route238],
  ["POST", "/governance/meetings/:meeting/signatures", route239],
  ["GET", "/governance/regulations", route246],
  ["POST", "/governance/regulations", route246],
  ["GET", "/governance/regulations/effective", route245],
  ["GET", "/governance/regulations/:regulation/acknowledgments", route242],
  ["POST", "/governance/regulations/:regulation/acknowledgments", route242],
  ["GET", "/governance/regulations/:regulation/events", route243],
  ["POST", "/governance/regulations/:regulation/events", route243],
  [
    "GET",
    "/governance/regulations/:regulation/revisions/:revision/documents/:attachmentId",
    route244,
  ],
  ["GET", "/governance/resolution-articles", route247],
  ["POST", "/governance/resolution-articles", route247],
  ["GET", "/governance/resolution-inspections", route248],
  ["POST", "/governance/resolution-inspections", route248],
  ["GET", "/governance/shareholder-classes", route249],
  ["POST", "/governance/shareholder-classes", route249],
  ["GET", "/governance/shareholder-inspections", route250],
  ["POST", "/governance/shareholder-inspections", route250],
  ["GET", "/governance/shareholder-movements", route251],
  ["POST", "/governance/shareholder-movements", route251],
  ["GET", "/governance/shareholder-register", route252],
  ["GET", "/governance/shareholders", route255],
  ["POST", "/governance/shareholders", route255],
  ["GET", "/governance/shareholders/:shareholder", route254],
  ["POST", "/governance/shareholders/:shareholder/links", route253],
  ["GET", "/governance/written-resolutions", route258],
  ["POST", "/governance/written-resolutions", route258],
  ["GET", "/governance/written-resolutions/:writtenResolution", route257],
  ["POST", "/governance/written-resolutions/:writtenResolution/consents", route256],
  ["GET", "/knowledge/announcements", route262],
  ["POST", "/knowledge/announcements", route262],
  ["DELETE", "/knowledge/announcements/:announcement", route261],
  ["GET", "/knowledge/announcements/:announcement/acknowledgments", route259],
  ["POST", "/knowledge/announcements/:announcement/acknowledgments", route259],
  ["POST", "/knowledge/announcements/:announcement/reminders", route260],
  ["GET", "/knowledge/documents", route264],
  ["POST", "/knowledge/documents", route264],
  ["DELETE", "/knowledge/documents/:document", route263],
  ["GET", "/knowledge/files", route268],
  ["POST", "/knowledge/files", route268],
  ["DELETE", "/knowledge/files/:file", route267],
  ["PUT", "/knowledge/files/:file/links/:type/:record", route265],
  ["DELETE", "/knowledge/files/:file/links/:type/:record", route265],
  ["GET", "/knowledge/files/:file/revisions/:revision/attachments/:attachmentId", route266],
  ["GET", "/marketing/campaigns", route274],
  ["POST", "/marketing/campaigns", route274],
  ["GET", "/marketing/campaigns/members", route272],
  ["POST", "/marketing/campaigns/members", route272],
  ["POST", "/marketing/campaigns/members/additions", route271],
  ["GET", "/marketing/campaigns/summaries", route273],
  ["DELETE", "/marketing/campaigns/:campaign", route270],
  ["DELETE", "/marketing/campaigns/:campaign/members/:type/:record", route269],
  ["GET", "/marketing/leads", route277],
  ["POST", "/marketing/leads", route277],
  ["DELETE", "/marketing/leads/:lead", route276],
  ["POST", "/marketing/leads/:lead/conversion", route275],
  ["GET", "/safety/accidents", route279],
  ["POST", "/safety/accidents", route279],
  ["GET", "/safety/accidents/reports", route278],
  ["POST", "/safety/accidents/reports", route278],
  ["GET", "/safety/committees", route281],
  ["POST", "/safety/committees", route281],
  ["GET", "/safety/committees/meetings", route280],
  ["POST", "/safety/committees/meetings", route280],
  ["GET", "/safety/driving/activities", route282],
  ["POST", "/safety/driving/activities", route282],
  ["GET", "/safety/driving/alcohol-checks", route283],
  ["POST", "/safety/driving/alcohol-checks", route283],
  ["GET", "/safety/driving/detectors", route284],
  ["POST", "/safety/driving/detectors", route284],
  ["GET", "/safety/driving/logs", route285],
  ["POST", "/safety/driving/logs", route285],
  ["GET", "/safety/driving/maintenances", route286],
  ["POST", "/safety/driving/maintenances", route286],
  ["GET", "/safety/driving/managers", route287],
  ["POST", "/safety/driving/managers", route287],
  ["GET", "/safety/health/access-events", route288],
  ["GET", "/safety/health/designations", route289],
  ["POST", "/safety/health/designations", route289],
  ["GET", "/safety/health/records", route291],
  ["POST", "/safety/health/records", route291],
  ["GET", "/safety/health/records/:record", route290],
  ["GET", "/support/feedback", route297],
  ["POST", "/support/feedback", route297],
  ["GET", "/support/feedback/labels", route296],
  ["POST", "/support/feedback/labels", route296],
  ["DELETE", "/support/feedback/labels/:label", route295],
  ["DELETE", "/support/feedback/:feedback", route294],
  ["POST", "/support/feedback/:feedback/changes", route292],
  ["GET", "/support/feedback/:feedback/replies", route293],
  ["POST", "/support/feedback/:feedback/replies", route293],
  ["GET", "/support/inquiries", route304],
  ["POST", "/support/inquiries", route304],
  ["GET", "/support/inquiries/assignees", route302],
  ["GET", "/support/inquiries/disclosure", route303],
  ["GET", "/support/inquiries/:inquiry/entries", route298],
  ["POST", "/support/inquiries/:inquiry/entries", route298],
  ["POST", "/support/inquiries/:inquiry/erasure", route299],
  ["GET", "/support/inquiries/:inquiry/harassment", route300],
  ["POST", "/support/inquiries/:inquiry/harassment", route300],
  ["GET", "/support/inquiries/:inquiry/links", route301],
  ["POST", "/support/inquiries/:inquiry/links", route301],
  ["GET", "/system/accounts", route312],
  ["POST", "/system/accounts", route312],
  ["GET", "/system/accounts/:accountId", route311],
  ["PATCH", "/system/accounts/:accountId", route311],
  ["GET", "/system/accounts/:accountId/identities", route306],
  ["POST", "/system/accounts/:accountId/identities", route306],
  ["GET", "/system/accounts/:accountId/identities/:identityId", route305],
  ["DELETE", "/system/accounts/:accountId/identities/:identityId", route305],
  ["POST", "/system/accounts/:accountId/passkey-enrollments", route307],
  ["PATCH", "/system/accounts/:accountId/password-credentials", route308],
  ["GET", "/system/accounts/:accountId/role-bindings", route310],
  ["POST", "/system/accounts/:accountId/role-bindings", route310],
  ["DELETE", "/system/accounts/:accountId/role-bindings/:bindingId", route309],
  ["GET", "/system/applications", route315],
  ["POST", "/system/applications", route315],
  ["PATCH", "/system/applications/:application", route314],
  ["GET", "/system/applications/:application/access", route313],
  ["POST", "/system/attachments", route320],
  ["POST", "/system/attachments/purge-unlinked", route319],
  ["GET", "/system/attachments/:attachmentId", route318],
  ["GET", "/system/attachments/:attachmentId/preservations", route317],
  ["POST", "/system/attachments/:attachmentId/preservations", route317],
  ["POST", "/system/attachments/:attachmentId/preservations/:preservationId/release", route316],
  ["GET", "/system/audit-disclosure-policies", route321],
  ["POST", "/system/audit-disclosure-policies", route321],
  ["GET", "/system/audit-events", route323],
  ["GET", "/system/audit-events/:eventId", route322],
  ["POST", "/system/auth/password/reset", route324],
  ["PATCH", "/system/auth/password/reset", route324],
  ["GET", "/system/batch-jobs", route325],
  ["POST", "/system/bootstrap", route326],
  ["GET", "/system/connectors", route328],
  ["POST", "/system/connectors", route328],
  ["PATCH", "/system/connectors/:connectorId", route327],
  ["GET", "/system/health", route329],
  ["POST", "/system/machine-sessions", route330],
  ["GET", "/system/notifications", route333],
  ["POST", "/system/notifications", route333],
  ["PATCH", "/system/notifications", route333],
  ["GET", "/system/notifications/messages", route332],
  ["POST", "/system/notifications/messages", route332],
  ["GET", "/system/notifications/unread-count", route334],
  ["GET", "/system/notifications/:notification", route331],
  ["PATCH", "/system/notifications/:notification", route331],
  ["DELETE", "/system/notifications/:notification", route331],
  ["GET", "/system/operation-controls", route335],
  ["POST", "/system/passkey-recoveries", route336],
  ["GET", "/system/permission-definitions", route337],
  ["GET", "/system/principals", route341],
  ["POST", "/system/principals", route341],
  ["GET", "/system/principals/:principalId", route340],
  ["PATCH", "/system/principals/:principalId", route340],
  ["GET", "/system/principals/:principalId/machine-credentials", route339],
  ["POST", "/system/principals/:principalId/machine-credentials", route339],
  ["DELETE", "/system/principals/:principalId/machine-credentials/:credentialId", route338],
  ["GET", "/system/roles", route343],
  ["POST", "/system/roles", route343],
  ["GET", "/system/roles/:roleId", route342],
  ["PATCH", "/system/roles/:roleId", route342],
  ["DELETE", "/system/roles/:roleId", route342],
  ["POST", "/system/step-up-grants", route344],
  ["GET", "/talent/development", route346],
  ["POST", "/talent/development", route346],
  ["DELETE", "/talent/development/:development", route345],
  ["GET", "/talent/meetings", route348],
  ["POST", "/talent/meetings", route348],
  ["DELETE", "/talent/meetings/:meeting", route347],
  ["GET", "/talent/recognition", route350],
  ["POST", "/talent/recognition", route350],
  ["DELETE", "/talent/recognition/:recognition", route349],
  ["GET", "/talent/recruitments/applications", route352],
  ["POST", "/talent/recruitments/applications", route352],
  [
    "GET",
    "/talent/recruitments/applications/:application/revisions/:revision/documents/:attachmentId",
    route351,
  ],
  ["GET", "/talent/recruitments/erasures", route353],
  ["POST", "/talent/recruitments/erasures", route353],
  ["GET", "/talent/recruitments/postings", route354],
  ["POST", "/talent/recruitments/postings", route354],
  ["GET", "/talent/responses", route356],
  ["POST", "/talent/responses", route356],
  ["DELETE", "/talent/responses/:response", route355],
  ["GET", "/talent/reviews/cycles", route358],
  ["POST", "/talent/reviews/cycles", route358],
  ["GET", "/talent/reviews/cycles/:cycle", route357],
  ["GET", "/talent/reviews/sheets", route362],
  ["POST", "/talent/reviews/sheets", route362],
  ["GET", "/talent/reviews/sheets/:sheet", route361],
  ["POST", "/talent/reviews/sheets/:sheet/commands", route359],
  ["GET", "/talent/reviews/sheets/:sheet/history", route360],
  ["GET", "/talent/surveys", route364],
  ["POST", "/talent/surveys", route364],
  ["DELETE", "/talent/surveys/:survey", route363],
  ["GET", "/work/plans/phases", route367],
  ["POST", "/work/plans/phases", route367],
  ["DELETE", "/work/plans/phases/:phase", route366],
  ["GET", "/work/plans/phases/:phase/impact", route365],
  ["GET", "/work/plans/reports", route369],
  ["POST", "/work/plans/reports", route369],
  ["DELETE", "/work/plans/reports/:report", route368],
  ["GET", "/work/projects", route372],
  ["POST", "/work/projects", route372],
  ["POST", "/work/projects/handovers", route371],
  ["DELETE", "/work/projects/:record", route370],
  ["GET", "/work/routines/definitions", route375],
  ["POST", "/work/routines/definitions", route375],
  ["DELETE", "/work/routines/definitions/:slug", route374],
  ["POST", "/work/routines/definitions/:slug/replacement", route373],
  ["GET", "/work/routines/heartbeats", route376],
  ["POST", "/work/routines/heartbeats", route376],
  ["GET", "/work/routines/runs", route378],
  ["POST", "/work/routines/runs", route378],
  ["DELETE", "/work/routines/runs/:run", route377],
  ["GET", "/work/routines/statistics", route379],
  ["GET", "/work/tasks", route391],
  ["POST", "/work/tasks", route391],
  ["GET", "/work/tasks/:task", route390],
  ["DELETE", "/work/tasks/:task", route390],
  ["POST", "/work/tasks/:task/accept", route380],
  ["POST", "/work/tasks/:task/approve", route381],
  ["POST", "/work/tasks/:task/cancel", route382],
  ["GET", "/work/tasks/:task/evidence/:attachmentId", route383],
  ["POST", "/work/tasks/:task/handovers", route386],
  ["POST", "/work/tasks/:task/handovers/accept", route384],
  ["POST", "/work/tasks/:task/handovers/decline", route385],
  ["GET", "/work/tasks/:task/history", route387],
  ["POST", "/work/tasks/:task/results", route388],
  ["POST", "/work/tasks/:task/return", route389],
]

export function createRuntimeApp() {
  const app = createAppBase()
  for (const [method, path, load] of ROUTES) {
    app.on(method, path, lazyRouteHandlers(load, method, path))
  }
  return app
}
