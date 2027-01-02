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
const route5: RouteModuleLoader = () => import("@/routes/accounting.expenses")
const route4: RouteModuleLoader = () =>
  import("@/routes/accounting.expenses.$expense.revisions.$revision.evidence.$attachmentId")
const route9: RouteModuleLoader = () => import("@/routes/accounting.fixed-assets")
const route6: RouteModuleLoader = () => import("@/routes/accounting.fixed-assets.$asset.schedule")
const route7: RouteModuleLoader = () => import("@/routes/accounting.fixed-assets.property-tax")
const route8: RouteModuleLoader = () => import("@/routes/accounting.fixed-assets.runs")
const route13: RouteModuleLoader = () => import("@/routes/accounting.invoices")
const route10: RouteModuleLoader = () =>
  import("@/routes/accounting.invoices.$invoice.revisions.$revision.approval-lines")
const route11: RouteModuleLoader = () => import("@/routes/accounting.invoices.payments")
const route12: RouteModuleLoader = () => import("@/routes/accounting.invoices.receivables")
const route14: RouteModuleLoader = () => import("@/routes/accounting.journals.accounts")
const route17: RouteModuleLoader = () => import("@/routes/accounting.journals.entries")
const route15: RouteModuleLoader = () =>
  import("@/routes/accounting.journals.entries.$entry.revisions.$revision.approval-lines")
const route16: RouteModuleLoader = () =>
  import("@/routes/accounting.journals.entries.$entry.revisions.$revision.evidence.$attachmentId")
const route18: RouteModuleLoader = () => import("@/routes/accounting.journals.ledgers")
const route19: RouteModuleLoader = () => import("@/routes/accounting.journals.periods")
const route20: RouteModuleLoader = () => import("@/routes/accounting.journals.trial-balances")
const route22: RouteModuleLoader = () => import("@/routes/accounting.payment-requests")
const route21: RouteModuleLoader = () =>
  import("@/routes/accounting.payment-requests.$paymentRequest.revisions.$revision.evidence.$attachmentId")
const route24: RouteModuleLoader = () => import("@/routes/accounting.payroll.results")
const route23: RouteModuleLoader = () => import("@/routes/accounting.payroll.results.totals")
const route25: RouteModuleLoader = () => import("@/routes/accounting.profitability.labor-rates")
const route26: RouteModuleLoader = () => import("@/routes/accounting.profitability.offerings")
const route27: RouteModuleLoader = () => import("@/routes/accounting.profitability.projects")
const route29: RouteModuleLoader = () => import("@/routes/accounting.revenue-schedules")
const route28: RouteModuleLoader = () => import("@/routes/accounting.revenue-schedules.totals")
const route30: RouteModuleLoader = () => import("@/routes/accounting.taxes.calculations")
const route31: RouteModuleLoader = () => import("@/routes/accounting.taxes.deductions")
const route32: RouteModuleLoader = () => import("@/routes/accounting.taxes.profiles")
const route33: RouteModuleLoader = () => import("@/routes/accounting.taxes.rules")
const route38: RouteModuleLoader = () => import("@/routes/app.collections")
const route34: RouteModuleLoader = () => import("@/routes/app.collections.exceptions")
const route35: RouteModuleLoader = () => import("@/routes/app.collections.grants")
const route36: RouteModuleLoader = () => import("@/routes/app.collections.inspect")
const route37: RouteModuleLoader = () => import("@/routes/app.collections.search")
const route40: RouteModuleLoader = () => import("@/routes/asset.bookings")
const route39: RouteModuleLoader = () => import("@/routes/asset.bookings.$booking")
const route42: RouteModuleLoader = () => import("@/routes/asset.equipment")
const route41: RouteModuleLoader = () => import("@/routes/asset.equipment.$equipment")
const route46: RouteModuleLoader = () => import("@/routes/asset.licenses")
const route43: RouteModuleLoader = () => import("@/routes/asset.licenses.$license")
const route45: RouteModuleLoader = () => import("@/routes/asset.licenses.assignments")
const route44: RouteModuleLoader = () => import("@/routes/asset.licenses.assignments.$assignment")
const route48: RouteModuleLoader = () => import("@/routes/asset.vehicles")
const route47: RouteModuleLoader = () => import("@/routes/asset.vehicles.$vehicle")
const route50: RouteModuleLoader = () => import("@/routes/attendance.leave")
const route49: RouteModuleLoader = () => import("@/routes/attendance.leave.grants")
const route51: RouteModuleLoader = () => import("@/routes/attendance.schedules")
const route53: RouteModuleLoader = () => import("@/routes/attendance.shifts")
const route52: RouteModuleLoader = () => import("@/routes/attendance.shifts.notices")
const route54: RouteModuleLoader = () => import("@/routes/attendance.totals")
const route56: RouteModuleLoader = () => import("@/routes/catalog.offerings")
const route55: RouteModuleLoader = () => import("@/routes/catalog.offerings.$offering")
const route58: RouteModuleLoader = () => import("@/routes/catalog.price-lists")
const route57: RouteModuleLoader = () => import("@/routes/catalog.price-lists.$priceList")
const route62: RouteModuleLoader = () => import("@/routes/commerce.activities")
const route59: RouteModuleLoader = () => import("@/routes/commerce.activities.$activity")
const route60: RouteModuleLoader = () => import("@/routes/commerce.activities.counts")
const route61: RouteModuleLoader = () => import("@/routes/commerce.activities.summaries")
const route64: RouteModuleLoader = () => import("@/routes/commerce.contracts")
const route63: RouteModuleLoader = () =>
  import("@/routes/commerce.contracts.$contract.revisions.$revision.documents.$attachmentId")
const route65: RouteModuleLoader = () => import("@/routes/commerce.inventory.availability")
const route66: RouteModuleLoader = () => import("@/routes/commerce.inventory.dispatches")
const route68: RouteModuleLoader = () => import("@/routes/commerce.inventory.items")
const route67: RouteModuleLoader = () => import("@/routes/commerce.inventory.items.$item")
const route70: RouteModuleLoader = () => import("@/routes/commerce.inventory.locations")
const route69: RouteModuleLoader = () => import("@/routes/commerce.inventory.locations.$location")
const route71: RouteModuleLoader = () => import("@/routes/commerce.inventory.movements")
const route72: RouteModuleLoader = () => import("@/routes/commerce.inventory.on-hand")
const route73: RouteModuleLoader = () => import("@/routes/commerce.inventory.stocktakes")
const route74: RouteModuleLoader = () => import("@/routes/commerce.inventory.valuation")
const route81: RouteModuleLoader = () => import("@/routes/commerce.opportunities")
const route75: RouteModuleLoader = () => import("@/routes/commerce.opportunities.$opportunity")
const route76: RouteModuleLoader = () => import("@/routes/commerce.opportunities.aggregate")
const route77: RouteModuleLoader = () => import("@/routes/commerce.opportunities.dashboard")
const route78: RouteModuleLoader = () => import("@/routes/commerce.opportunities.reports")
const route80: RouteModuleLoader = () => import("@/routes/commerce.opportunities.stages")
const route79: RouteModuleLoader = () => import("@/routes/commerce.opportunities.stages.$stage")
const route82: RouteModuleLoader = () => import("@/routes/commerce.orders")
const route83: RouteModuleLoader = () => import("@/routes/commerce.purchases")
const route84: RouteModuleLoader = () => import("@/routes/commerce.quotations")
const route86: RouteModuleLoader = () => import("@/routes/commerce.signatures")
const route85: RouteModuleLoader = () =>
  import("@/routes/commerce.signatures.$signature.revisions.$revision.documents.$attachmentId")
const route91: RouteModuleLoader = () => import("@/routes/commerce.targets")
const route88: RouteModuleLoader = () => import("@/routes/commerce.targets.$target")
const route87: RouteModuleLoader = () => import("@/routes/commerce.targets.$target.outlook")
const route90: RouteModuleLoader = () => import("@/routes/commerce.targets.snapshots")
const route89: RouteModuleLoader = () => import("@/routes/commerce.targets.snapshots.$snapshot")
const route92: RouteModuleLoader = () => import("@/routes/company.account-directory")
const route93: RouteModuleLoader = () => import("@/routes/company.account-employee-links")
const route102: RouteModuleLoader = () => import("@/routes/company.application-requests")
const route98: RouteModuleLoader = () =>
  import("@/routes/company.application-requests.$applicationRequest")
const route94: RouteModuleLoader = () =>
  import("@/routes/company.application-requests.$applicationRequest.approve")
const route95: RouteModuleLoader = () =>
  import("@/routes/company.application-requests.$applicationRequest.reassign-workflow-step")
const route96: RouteModuleLoader = () =>
  import("@/routes/company.application-requests.$applicationRequest.reject")
const route97: RouteModuleLoader = () =>
  import("@/routes/company.application-requests.$applicationRequest.resubmit")
const route99: RouteModuleLoader = () => import("@/routes/company.application-requests.admin")
const route100: RouteModuleLoader = () => import("@/routes/company.application-requests.inbox")
const route101: RouteModuleLoader = () => import("@/routes/company.application-requests.me")
const route103: RouteModuleLoader = () =>
  import("@/routes/company.application-requests.workflow-repairs")
const route106: RouteModuleLoader = () => import("@/routes/company.application-templates")
const route104: RouteModuleLoader = () => import("@/routes/company.application-templates.$code")
const route105: RouteModuleLoader = () =>
  import("@/routes/company.application-templates.$code.workflow")
const route108: RouteModuleLoader = () => import("@/routes/company.approval-delegations")
const route107: RouteModuleLoader = () =>
  import("@/routes/company.approval-delegations.$approvalDelegation")
const route109: RouteModuleLoader = () => import("@/routes/company.audit-event-exports")
const route111: RouteModuleLoader = () => import("@/routes/company.audit-events")
const route110: RouteModuleLoader = () => import("@/routes/company.audit-events.$eventId")
const route112: RouteModuleLoader = () => import("@/routes/company.authority-resolutions")
const route113: RouteModuleLoader = () => import("@/routes/company.bootstrap")
const route116: RouteModuleLoader = () => import("@/routes/company.calendars")
const route114: RouteModuleLoader = () => import("@/routes/company.calendars.$calendar")
const route115: RouteModuleLoader = () => import("@/routes/company.calendars.business-days")
const route117: RouteModuleLoader = () => import("@/routes/company.capabilities")
const route118: RouteModuleLoader = () => import("@/routes/company.changes")
const route119: RouteModuleLoader = () => import("@/routes/company.current-profile")
const route121: RouteModuleLoader = () => import("@/routes/company.dashboard")
const route120: RouteModuleLoader = () => import("@/routes/company.dashboard.management")
const route122: RouteModuleLoader = () => import("@/routes/company.definitions")
const route124: RouteModuleLoader = () => import("@/routes/company.employee-directory")
const route123: RouteModuleLoader = () => import("@/routes/company.employee-directory.$code")
const route125: RouteModuleLoader = () => import("@/routes/company.employee-lifecycle.$code.events")
const route126: RouteModuleLoader = () => import("@/routes/company.employee-lifecycle.$code.state")
const route127: RouteModuleLoader = () => import("@/routes/company.employee-lifecycle.offboarding")
const route128: RouteModuleLoader = () => import("@/routes/company.employee-registrations")
const route129: RouteModuleLoader = () => import("@/routes/company.employees")
const route130: RouteModuleLoader = () => import("@/routes/company.employment-start-corrections")
const route131: RouteModuleLoader = () => import("@/routes/company.employments")
const route132: RouteModuleLoader = () => import("@/routes/company.external-identity-imports")
const route133: RouteModuleLoader = () => import("@/routes/company.features")
const route134: RouteModuleLoader = () => import("@/routes/company.grade-assignment-history")
const route135: RouteModuleLoader = () => import("@/routes/company.inbox.counts")
const route136: RouteModuleLoader = () => import("@/routes/company.my-direct-reports")
const route137: RouteModuleLoader = () => import("@/routes/company.my-organization-units")
const route138: RouteModuleLoader = () => import("@/routes/company.my-profile")
const route139: RouteModuleLoader = () => import("@/routes/company.my-unit-access")
const route140: RouteModuleLoader = () => import("@/routes/company.notifications")
const route141: RouteModuleLoader = () => import("@/routes/company.officers")
const route142: RouteModuleLoader = () => import("@/routes/company.organization-changes")
const route143: RouteModuleLoader = () => import("@/routes/company.organization-profile")
const route144: RouteModuleLoader = () => import("@/routes/company.organization-snapshots")
const route145: RouteModuleLoader = () => import("@/routes/company.organization-tree")
const route148: RouteModuleLoader = () => import("@/routes/company.organization-units")
const route147: RouteModuleLoader = () => import("@/routes/company.organization-units.$code")
const route146: RouteModuleLoader = () =>
  import("@/routes/company.organization-units.$code.members")
const route149: RouteModuleLoader = () => import("@/routes/company.people")
const route150: RouteModuleLoader = () => import("@/routes/company.person-external-accounts")
const route152: RouteModuleLoader = () => import("@/routes/company.personal-data-erasure-requests")
const route151: RouteModuleLoader = () =>
  import("@/routes/company.personal-data-erasure-requests.$personalDataErasureRequest.execute")
const route153: RouteModuleLoader = () => import("@/routes/company.personnel-action-events")
const route154: RouteModuleLoader = () => import("@/routes/company.personnel-action-executions")
const route155: RouteModuleLoader = () => import("@/routes/company.personnel-action-requests")
const route156: RouteModuleLoader = () => import("@/routes/company.personnel-actions")
const route157: RouteModuleLoader = () => import("@/routes/company.personnel-annotations")
const route158: RouteModuleLoader = () => import("@/routes/company.profile")
const route159: RouteModuleLoader = () => import("@/routes/company.reporting-lines.$employeeCode")
const route160: RouteModuleLoader = () =>
  import("@/routes/company.resource-history.$type.$resource")
const route161: RouteModuleLoader = () => import("@/routes/company.unit-roles")
const route166: RouteModuleLoader = () => import("@/routes/company.units")
const route165: RouteModuleLoader = () => import("@/routes/company.units.$unit")
const route162: RouteModuleLoader = () => import("@/routes/company.units.$unit.members.$account")
const route163: RouteModuleLoader = () => import("@/routes/company.units.$unit.privacy")
const route164: RouteModuleLoader = () => import("@/routes/company.units.$unit.roles.$role")
const route167: RouteModuleLoader = () => import("@/routes/compliance.incident-deadlines")
const route173: RouteModuleLoader = () => import("@/routes/compliance.incidents")
const route172: RouteModuleLoader = () => import("@/routes/compliance.incidents.$incident")
const route168: RouteModuleLoader = () => import("@/routes/compliance.incidents.$incident.entries")
const route169: RouteModuleLoader = () =>
  import("@/routes/compliance.incidents.$incident.judgments")
const route170: RouteModuleLoader = () =>
  import("@/routes/compliance.incidents.$incident.reminders")
const route171: RouteModuleLoader = () => import("@/routes/compliance.incidents.$incident.reports")
const route174: RouteModuleLoader = () => import("@/routes/compliance.privacy-notices")
const route175: RouteModuleLoader = () => import("@/routes/compliance.privacy-provisions")
const route181: RouteModuleLoader = () => import("@/routes/compliance.privacy-requests")
const route176: RouteModuleLoader = () =>
  import("@/routes/compliance.privacy-requests.$privacyRequest.actions")
const route177: RouteModuleLoader = () =>
  import("@/routes/compliance.privacy-requests.$privacyRequest.disclosures")
const route178: RouteModuleLoader = () =>
  import("@/routes/compliance.privacy-requests.$privacyRequest.erasures")
const route179: RouteModuleLoader = () =>
  import("@/routes/compliance.privacy-requests.$privacyRequest.health-erasures")
const route180: RouteModuleLoader = () =>
  import("@/routes/compliance.privacy-requests.$privacyRequest.verifications")
const route182: RouteModuleLoader = () => import("@/routes/compliance.whistleblowing-access-events")
const route183: RouteModuleLoader = () => import("@/routes/compliance.whistleblowing-designations")
const route184: RouteModuleLoader = () => import("@/routes/compliance.whistleblowing-entries")
const route185: RouteModuleLoader = () => import("@/routes/compliance.whistleblowing-exclusions")
const route186: RouteModuleLoader = () => import("@/routes/compliance.whistleblowing-follow-ups")
const route187: RouteModuleLoader = () => import("@/routes/compliance.whistleblowing-handlers")
const route188: RouteModuleLoader = () => import("@/routes/compliance.whistleblowing-notices")
const route189: RouteModuleLoader = () =>
  import("@/routes/compliance.whistleblowing-report-contents")
const route190: RouteModuleLoader = () =>
  import("@/routes/compliance.whistleblowing-report-revisions")
const route191: RouteModuleLoader = () => import("@/routes/compliance.whistleblowing-reports")
const route192: RouteModuleLoader = () => import("@/routes/compliance.whistleblowing-submissions")
const route193: RouteModuleLoader = () => import("@/routes/compliance.whistleblowing-summaries")
const route199: RouteModuleLoader = () => import("@/routes/external.affiliations")
const route198: RouteModuleLoader = () => import("@/routes/external.affiliations.$affiliation")
const route195: RouteModuleLoader = () =>
  import("@/routes/external.affiliations.$affiliation.notes")
const route194: RouteModuleLoader = () =>
  import("@/routes/external.affiliations.$affiliation.notes.$note")
const route197: RouteModuleLoader = () =>
  import("@/routes/external.affiliations.$affiliation.roles")
const route196: RouteModuleLoader = () =>
  import("@/routes/external.affiliations.$affiliation.roles.$role")
const route201: RouteModuleLoader = () => import("@/routes/external.bank-accounts")
const route200: RouteModuleLoader = () => import("@/routes/external.bank-accounts.$bankAccount")
const route203: RouteModuleLoader = () => import("@/routes/external.contacts")
const route202: RouteModuleLoader = () => import("@/routes/external.contacts.$contact")
const route205: RouteModuleLoader = () => import("@/routes/external.counterparties")
const route204: RouteModuleLoader = () => import("@/routes/external.counterparties.$counterparty")
const route207: RouteModuleLoader = () => import("@/routes/external.credit-limits")
const route206: RouteModuleLoader = () => import("@/routes/external.credit-limits.effective")
const route217: RouteModuleLoader = () => import("@/routes/external.organizations")
const route213: RouteModuleLoader = () => import("@/routes/external.organizations.$organization")
const route208: RouteModuleLoader = () =>
  import("@/routes/external.organizations.$organization.chart")
const route210: RouteModuleLoader = () =>
  import("@/routes/external.organizations.$organization.departments")
const route209: RouteModuleLoader = () =>
  import("@/routes/external.organizations.$organization.departments.$department")
const route212: RouteModuleLoader = () =>
  import("@/routes/external.organizations.$organization.notes")
const route211: RouteModuleLoader = () =>
  import("@/routes/external.organizations.$organization.notes.$note")
const route214: RouteModuleLoader = () => import("@/routes/external.organizations.registrations")
const route216: RouteModuleLoader = () => import("@/routes/external.organizations.relations")
const route215: RouteModuleLoader = () =>
  import("@/routes/external.organizations.relations.$relation")
const route222: RouteModuleLoader = () => import("@/routes/external.people")
const route220: RouteModuleLoader = () => import("@/routes/external.people.$person")
const route219: RouteModuleLoader = () => import("@/routes/external.people.$person.notes")
const route218: RouteModuleLoader = () => import("@/routes/external.people.$person.notes.$note")
const route221: RouteModuleLoader = () => import("@/routes/external.people.registrations")
const route224: RouteModuleLoader = () => import("@/routes/external.screenings")
const route223: RouteModuleLoader = () => import("@/routes/external.screenings.$screening")
const route230: RouteModuleLoader = () => import("@/routes/goal.objectives")
const route225: RouteModuleLoader = () => import("@/routes/goal.objectives.$objective")
const route227: RouteModuleLoader = () => import("@/routes/goal.objectives.indicators")
const route226: RouteModuleLoader = () => import("@/routes/goal.objectives.indicators.$indicator")
const route229: RouteModuleLoader = () => import("@/routes/goal.objectives.measurements")
const route228: RouteModuleLoader = () =>
  import("@/routes/goal.objectives.measurements.$measurement")
const route236: RouteModuleLoader = () => import("@/routes/governance.meetings")
const route235: RouteModuleLoader = () => import("@/routes/governance.meetings.$meeting")
const route231: RouteModuleLoader = () => import("@/routes/governance.meetings.$meeting.minutes")
const route232: RouteModuleLoader = () =>
  import("@/routes/governance.meetings.$meeting.resolutions")
const route233: RouteModuleLoader = () =>
  import("@/routes/governance.meetings.$meeting.revisions.$revision.documents.$attachmentId")
const route234: RouteModuleLoader = () => import("@/routes/governance.meetings.$meeting.signatures")
const route241: RouteModuleLoader = () => import("@/routes/governance.regulations")
const route237: RouteModuleLoader = () =>
  import("@/routes/governance.regulations.$regulation.acknowledgments")
const route238: RouteModuleLoader = () =>
  import("@/routes/governance.regulations.$regulation.events")
const route239: RouteModuleLoader = () =>
  import("@/routes/governance.regulations.$regulation.revisions.$revision.documents.$attachmentId")
const route240: RouteModuleLoader = () => import("@/routes/governance.regulations.effective")
const route242: RouteModuleLoader = () => import("@/routes/governance.resolution-articles")
const route243: RouteModuleLoader = () => import("@/routes/governance.resolution-inspections")
const route244: RouteModuleLoader = () => import("@/routes/governance.shareholder-classes")
const route245: RouteModuleLoader = () => import("@/routes/governance.shareholder-inspections")
const route246: RouteModuleLoader = () => import("@/routes/governance.shareholder-movements")
const route247: RouteModuleLoader = () => import("@/routes/governance.shareholder-register")
const route250: RouteModuleLoader = () => import("@/routes/governance.shareholders")
const route249: RouteModuleLoader = () => import("@/routes/governance.shareholders.$shareholder")
const route248: RouteModuleLoader = () =>
  import("@/routes/governance.shareholders.$shareholder.links")
const route253: RouteModuleLoader = () => import("@/routes/governance.written-resolutions")
const route252: RouteModuleLoader = () =>
  import("@/routes/governance.written-resolutions.$writtenResolution")
const route251: RouteModuleLoader = () =>
  import("@/routes/governance.written-resolutions.$writtenResolution.consents")
const route257: RouteModuleLoader = () => import("@/routes/knowledge.announcements")
const route256: RouteModuleLoader = () => import("@/routes/knowledge.announcements.$announcement")
const route254: RouteModuleLoader = () =>
  import("@/routes/knowledge.announcements.$announcement.acknowledgments")
const route255: RouteModuleLoader = () =>
  import("@/routes/knowledge.announcements.$announcement.reminders")
const route259: RouteModuleLoader = () => import("@/routes/knowledge.documents")
const route258: RouteModuleLoader = () => import("@/routes/knowledge.documents.$document")
const route263: RouteModuleLoader = () => import("@/routes/knowledge.files")
const route262: RouteModuleLoader = () => import("@/routes/knowledge.files.$file")
const route260: RouteModuleLoader = () =>
  import("@/routes/knowledge.files.$file.links.$type.$record")
const route261: RouteModuleLoader = () =>
  import("@/routes/knowledge.files.$file.revisions.$revision.attachments.$attachmentId")
const route269: RouteModuleLoader = () => import("@/routes/marketing.campaigns")
const route265: RouteModuleLoader = () => import("@/routes/marketing.campaigns.$campaign")
const route264: RouteModuleLoader = () =>
  import("@/routes/marketing.campaigns.$campaign.members.$type.$record")
const route267: RouteModuleLoader = () => import("@/routes/marketing.campaigns.members")
const route266: RouteModuleLoader = () => import("@/routes/marketing.campaigns.members.additions")
const route268: RouteModuleLoader = () => import("@/routes/marketing.campaigns.summaries")
const route272: RouteModuleLoader = () => import("@/routes/marketing.leads")
const route271: RouteModuleLoader = () => import("@/routes/marketing.leads.$lead")
const route270: RouteModuleLoader = () => import("@/routes/marketing.leads.$lead.conversion")
const route274: RouteModuleLoader = () => import("@/routes/safety.accidents")
const route273: RouteModuleLoader = () => import("@/routes/safety.accidents.reports")
const route276: RouteModuleLoader = () => import("@/routes/safety.committees")
const route275: RouteModuleLoader = () => import("@/routes/safety.committees.meetings")
const route277: RouteModuleLoader = () => import("@/routes/safety.driving.activities")
const route278: RouteModuleLoader = () => import("@/routes/safety.driving.alcohol-checks")
const route279: RouteModuleLoader = () => import("@/routes/safety.driving.detectors")
const route280: RouteModuleLoader = () => import("@/routes/safety.driving.logs")
const route281: RouteModuleLoader = () => import("@/routes/safety.driving.maintenances")
const route282: RouteModuleLoader = () => import("@/routes/safety.driving.managers")
const route283: RouteModuleLoader = () => import("@/routes/safety.health.access-events")
const route284: RouteModuleLoader = () => import("@/routes/safety.health.designations")
const route286: RouteModuleLoader = () => import("@/routes/safety.health.records")
const route285: RouteModuleLoader = () => import("@/routes/safety.health.records.$record")
const route292: RouteModuleLoader = () => import("@/routes/support.feedback")
const route289: RouteModuleLoader = () => import("@/routes/support.feedback.$feedback")
const route287: RouteModuleLoader = () => import("@/routes/support.feedback.$feedback.changes")
const route288: RouteModuleLoader = () => import("@/routes/support.feedback.$feedback.replies")
const route291: RouteModuleLoader = () => import("@/routes/support.feedback.labels")
const route290: RouteModuleLoader = () => import("@/routes/support.feedback.labels.$label")
const route299: RouteModuleLoader = () => import("@/routes/support.inquiries")
const route293: RouteModuleLoader = () => import("@/routes/support.inquiries.$inquiry.entries")
const route294: RouteModuleLoader = () => import("@/routes/support.inquiries.$inquiry.erasure")
const route295: RouteModuleLoader = () => import("@/routes/support.inquiries.$inquiry.harassment")
const route296: RouteModuleLoader = () => import("@/routes/support.inquiries.$inquiry.links")
const route297: RouteModuleLoader = () => import("@/routes/support.inquiries.assignees")
const route298: RouteModuleLoader = () => import("@/routes/support.inquiries.disclosure")
const route307: RouteModuleLoader = () => import("@/routes/system.accounts")
const route306: RouteModuleLoader = () => import("@/routes/system.accounts.$accountId")
const route301: RouteModuleLoader = () => import("@/routes/system.accounts.$accountId.identities")
const route300: RouteModuleLoader = () =>
  import("@/routes/system.accounts.$accountId.identities.$identityId")
const route302: RouteModuleLoader = () =>
  import("@/routes/system.accounts.$accountId.passkey-enrollments")
const route303: RouteModuleLoader = () =>
  import("@/routes/system.accounts.$accountId.password-credentials")
const route305: RouteModuleLoader = () =>
  import("@/routes/system.accounts.$accountId.role-bindings")
const route304: RouteModuleLoader = () =>
  import("@/routes/system.accounts.$accountId.role-bindings.$bindingId")
const route310: RouteModuleLoader = () => import("@/routes/system.applications")
const route309: RouteModuleLoader = () => import("@/routes/system.applications.$application")
const route308: RouteModuleLoader = () => import("@/routes/system.applications.$application.access")
const route315: RouteModuleLoader = () => import("@/routes/system.attachments")
const route313: RouteModuleLoader = () => import("@/routes/system.attachments.$attachmentId")
const route312: RouteModuleLoader = () =>
  import("@/routes/system.attachments.$attachmentId.preservations")
const route311: RouteModuleLoader = () =>
  import("@/routes/system.attachments.$attachmentId.preservations.$preservationId.release")
const route314: RouteModuleLoader = () => import("@/routes/system.attachments.purge-unlinked")
const route316: RouteModuleLoader = () => import("@/routes/system.audit-disclosure-policies")
const route318: RouteModuleLoader = () => import("@/routes/system.audit-events")
const route317: RouteModuleLoader = () => import("@/routes/system.audit-events.$eventId")
const route319: RouteModuleLoader = () => import("@/routes/system.auth.password.reset")
const route320: RouteModuleLoader = () => import("@/routes/system.batch-jobs")
const route321: RouteModuleLoader = () => import("@/routes/system.bootstrap")
const route323: RouteModuleLoader = () => import("@/routes/system.connectors")
const route322: RouteModuleLoader = () => import("@/routes/system.connectors.$connectorId")
const route324: RouteModuleLoader = () => import("@/routes/system.health")
const route325: RouteModuleLoader = () => import("@/routes/system.machine-sessions")
const route328: RouteModuleLoader = () => import("@/routes/system.notifications")
const route326: RouteModuleLoader = () => import("@/routes/system.notifications.$notification")
const route327: RouteModuleLoader = () => import("@/routes/system.notifications.messages")
const route329: RouteModuleLoader = () => import("@/routes/system.notifications.unread-count")
const route330: RouteModuleLoader = () => import("@/routes/system.operation-controls")
const route331: RouteModuleLoader = () => import("@/routes/system.passkey-recoveries")
const route332: RouteModuleLoader = () => import("@/routes/system.permission-definitions")
const route336: RouteModuleLoader = () => import("@/routes/system.principals")
const route335: RouteModuleLoader = () => import("@/routes/system.principals.$principalId")
const route334: RouteModuleLoader = () =>
  import("@/routes/system.principals.$principalId.machine-credentials")
const route333: RouteModuleLoader = () =>
  import("@/routes/system.principals.$principalId.machine-credentials.$credentialId")
const route338: RouteModuleLoader = () => import("@/routes/system.roles")
const route337: RouteModuleLoader = () => import("@/routes/system.roles.$roleId")
const route339: RouteModuleLoader = () => import("@/routes/system.step-up-grants")
const route341: RouteModuleLoader = () => import("@/routes/talent.development")
const route340: RouteModuleLoader = () => import("@/routes/talent.development.$development")
const route343: RouteModuleLoader = () => import("@/routes/talent.meetings")
const route342: RouteModuleLoader = () => import("@/routes/talent.meetings.$meeting")
const route345: RouteModuleLoader = () => import("@/routes/talent.recognition")
const route344: RouteModuleLoader = () => import("@/routes/talent.recognition.$recognition")
const route347: RouteModuleLoader = () => import("@/routes/talent.recruitments.applications")
const route346: RouteModuleLoader = () =>
  import("@/routes/talent.recruitments.applications.$application.revisions.$revision.documents.$attachmentId")
const route348: RouteModuleLoader = () => import("@/routes/talent.recruitments.erasures")
const route349: RouteModuleLoader = () => import("@/routes/talent.recruitments.postings")
const route351: RouteModuleLoader = () => import("@/routes/talent.responses")
const route350: RouteModuleLoader = () => import("@/routes/talent.responses.$response")
const route353: RouteModuleLoader = () => import("@/routes/talent.reviews.cycles")
const route352: RouteModuleLoader = () => import("@/routes/talent.reviews.cycles.$cycle")
const route357: RouteModuleLoader = () => import("@/routes/talent.reviews.sheets")
const route356: RouteModuleLoader = () => import("@/routes/talent.reviews.sheets.$sheet")
const route354: RouteModuleLoader = () => import("@/routes/talent.reviews.sheets.$sheet.commands")
const route355: RouteModuleLoader = () => import("@/routes/talent.reviews.sheets.$sheet.history")
const route359: RouteModuleLoader = () => import("@/routes/talent.surveys")
const route358: RouteModuleLoader = () => import("@/routes/talent.surveys.$survey")
const route362: RouteModuleLoader = () => import("@/routes/work.plans.phases")
const route361: RouteModuleLoader = () => import("@/routes/work.plans.phases.$phase")
const route360: RouteModuleLoader = () => import("@/routes/work.plans.phases.$phase.impact")
const route364: RouteModuleLoader = () => import("@/routes/work.plans.reports")
const route363: RouteModuleLoader = () => import("@/routes/work.plans.reports.$report")
const route367: RouteModuleLoader = () => import("@/routes/work.projects")
const route365: RouteModuleLoader = () => import("@/routes/work.projects.$record")
const route366: RouteModuleLoader = () => import("@/routes/work.projects.handovers")
const route370: RouteModuleLoader = () => import("@/routes/work.routines.definitions")
const route369: RouteModuleLoader = () => import("@/routes/work.routines.definitions.$slug")
const route368: RouteModuleLoader = () =>
  import("@/routes/work.routines.definitions.$slug.replacement")
const route372: RouteModuleLoader = () => import("@/routes/work.routines.runs")
const route371: RouteModuleLoader = () => import("@/routes/work.routines.runs.$run")
const route384: RouteModuleLoader = () => import("@/routes/work.tasks")
const route383: RouteModuleLoader = () => import("@/routes/work.tasks.$task")
const route373: RouteModuleLoader = () => import("@/routes/work.tasks.$task.accept")
const route374: RouteModuleLoader = () => import("@/routes/work.tasks.$task.approve")
const route375: RouteModuleLoader = () => import("@/routes/work.tasks.$task.cancel")
const route376: RouteModuleLoader = () => import("@/routes/work.tasks.$task.evidence.$attachmentId")
const route379: RouteModuleLoader = () => import("@/routes/work.tasks.$task.handovers")
const route377: RouteModuleLoader = () => import("@/routes/work.tasks.$task.handovers.accept")
const route378: RouteModuleLoader = () => import("@/routes/work.tasks.$task.handovers.decline")
const route380: RouteModuleLoader = () => import("@/routes/work.tasks.$task.history")
const route381: RouteModuleLoader = () => import("@/routes/work.tasks.$task.results")
const route382: RouteModuleLoader = () => import("@/routes/work.tasks.$task.return")

const ROUTES: ReadonlyArray<readonly [RouteMethod, string, RouteModuleLoader]> = [
  ["GET", "/accounting/billing-plans", route0],
  ["POST", "/accounting/billing-plans", route0],
  ["GET", "/accounting/budgets", route3],
  ["POST", "/accounting/budgets", route3],
  ["DELETE", "/accounting/budgets/:budget", route1],
  ["GET", "/accounting/budgets/:budget/variance", route2],
  ["GET", "/accounting/expenses", route5],
  ["POST", "/accounting/expenses", route5],
  ["GET", "/accounting/expenses/:expense/revisions/:revision/evidence/:attachmentId", route4],
  ["GET", "/accounting/fixed-assets", route9],
  ["POST", "/accounting/fixed-assets", route9],
  ["GET", "/accounting/fixed-assets/property-tax", route7],
  ["GET", "/accounting/fixed-assets/runs", route8],
  ["POST", "/accounting/fixed-assets/runs", route8],
  ["GET", "/accounting/fixed-assets/:asset/schedule", route6],
  ["GET", "/accounting/invoices", route13],
  ["POST", "/accounting/invoices", route13],
  ["GET", "/accounting/invoices/payments", route11],
  ["POST", "/accounting/invoices/payments", route11],
  ["GET", "/accounting/invoices/receivables", route12],
  ["GET", "/accounting/invoices/:invoice/revisions/:revision/approval-lines", route10],
  ["GET", "/accounting/journals/accounts", route14],
  ["POST", "/accounting/journals/accounts", route14],
  ["GET", "/accounting/journals/entries", route17],
  ["POST", "/accounting/journals/entries", route17],
  ["GET", "/accounting/journals/entries/:entry/revisions/:revision/approval-lines", route15],
  [
    "GET",
    "/accounting/journals/entries/:entry/revisions/:revision/evidence/:attachmentId",
    route16,
  ],
  ["GET", "/accounting/journals/ledgers", route18],
  ["GET", "/accounting/journals/periods", route19],
  ["POST", "/accounting/journals/periods", route19],
  ["GET", "/accounting/journals/trial-balances", route20],
  ["GET", "/accounting/payment-requests", route22],
  ["POST", "/accounting/payment-requests", route22],
  [
    "GET",
    "/accounting/payment-requests/:paymentRequest/revisions/:revision/evidence/:attachmentId",
    route21,
  ],
  ["GET", "/accounting/payroll/results", route24],
  ["POST", "/accounting/payroll/results", route24],
  ["GET", "/accounting/payroll/results/totals", route23],
  ["GET", "/accounting/profitability/labor-rates", route25],
  ["POST", "/accounting/profitability/labor-rates", route25],
  ["GET", "/accounting/profitability/offerings", route26],
  ["GET", "/accounting/profitability/projects", route27],
  ["GET", "/accounting/revenue-schedules", route29],
  ["POST", "/accounting/revenue-schedules", route29],
  ["GET", "/accounting/revenue-schedules/totals", route28],
  ["POST", "/accounting/taxes/calculations", route30],
  ["POST", "/accounting/taxes/deductions", route31],
  ["GET", "/accounting/taxes/profiles", route32],
  ["POST", "/accounting/taxes/profiles", route32],
  ["GET", "/accounting/taxes/rules", route33],
  ["POST", "/app/collections", route38],
  ["POST", "/app/collections/exceptions", route34],
  ["POST", "/app/collections/grants", route35],
  ["POST", "/app/collections/inspect", route36],
  ["POST", "/app/collections/search", route37],
  ["GET", "/asset/bookings", route40],
  ["POST", "/asset/bookings", route40],
  ["DELETE", "/asset/bookings/:booking", route39],
  ["GET", "/asset/equipment", route42],
  ["POST", "/asset/equipment", route42],
  ["DELETE", "/asset/equipment/:equipment", route41],
  ["GET", "/asset/licenses", route46],
  ["POST", "/asset/licenses", route46],
  ["GET", "/asset/licenses/assignments", route45],
  ["POST", "/asset/licenses/assignments", route45],
  ["DELETE", "/asset/licenses/assignments/:assignment", route44],
  ["DELETE", "/asset/licenses/:license", route43],
  ["GET", "/asset/vehicles", route48],
  ["POST", "/asset/vehicles", route48],
  ["DELETE", "/asset/vehicles/:vehicle", route47],
  ["GET", "/attendance/leave", route50],
  ["POST", "/attendance/leave", route50],
  ["GET", "/attendance/leave/grants", route49],
  ["POST", "/attendance/leave/grants", route49],
  ["GET", "/attendance/schedules", route51],
  ["POST", "/attendance/schedules", route51],
  ["GET", "/attendance/shifts", route53],
  ["POST", "/attendance/shifts", route53],
  ["GET", "/attendance/shifts/notices", route52],
  ["POST", "/attendance/shifts/notices", route52],
  ["GET", "/attendance/totals", route54],
  ["GET", "/catalog/offerings", route56],
  ["POST", "/catalog/offerings", route56],
  ["DELETE", "/catalog/offerings/:offering", route55],
  ["GET", "/catalog/price-lists", route58],
  ["POST", "/catalog/price-lists", route58],
  ["DELETE", "/catalog/price-lists/:priceList", route57],
  ["GET", "/commerce/activities", route62],
  ["POST", "/commerce/activities", route62],
  ["GET", "/commerce/activities/counts", route60],
  ["GET", "/commerce/activities/summaries", route61],
  ["DELETE", "/commerce/activities/:activity", route59],
  ["GET", "/commerce/contracts", route64],
  ["POST", "/commerce/contracts", route64],
  ["GET", "/commerce/contracts/:contract/revisions/:revision/documents/:attachmentId", route63],
  ["GET", "/commerce/inventory/availability", route65],
  ["GET", "/commerce/inventory/dispatches", route66],
  ["POST", "/commerce/inventory/dispatches", route66],
  ["GET", "/commerce/inventory/items", route68],
  ["POST", "/commerce/inventory/items", route68],
  ["DELETE", "/commerce/inventory/items/:item", route67],
  ["GET", "/commerce/inventory/locations", route70],
  ["POST", "/commerce/inventory/locations", route70],
  ["DELETE", "/commerce/inventory/locations/:location", route69],
  ["GET", "/commerce/inventory/movements", route71],
  ["POST", "/commerce/inventory/movements", route71],
  ["GET", "/commerce/inventory/on-hand", route72],
  ["GET", "/commerce/inventory/stocktakes", route73],
  ["POST", "/commerce/inventory/stocktakes", route73],
  ["GET", "/commerce/inventory/valuation", route74],
  ["GET", "/commerce/opportunities", route81],
  ["POST", "/commerce/opportunities", route81],
  ["GET", "/commerce/opportunities/aggregate", route76],
  ["GET", "/commerce/opportunities/dashboard", route77],
  ["GET", "/commerce/opportunities/reports", route78],
  ["POST", "/commerce/opportunities/reports", route78],
  ["GET", "/commerce/opportunities/stages", route80],
  ["POST", "/commerce/opportunities/stages", route80],
  ["DELETE", "/commerce/opportunities/stages/:stage", route79],
  ["DELETE", "/commerce/opportunities/:opportunity", route75],
  ["GET", "/commerce/orders", route82],
  ["POST", "/commerce/orders", route82],
  ["GET", "/commerce/purchases", route83],
  ["POST", "/commerce/purchases", route83],
  ["GET", "/commerce/quotations", route84],
  ["POST", "/commerce/quotations", route84],
  ["GET", "/commerce/signatures", route86],
  ["POST", "/commerce/signatures", route86],
  ["GET", "/commerce/signatures/:signature/revisions/:revision/documents/:attachmentId", route85],
  ["GET", "/commerce/targets", route91],
  ["POST", "/commerce/targets", route91],
  ["GET", "/commerce/targets/snapshots", route90],
  ["POST", "/commerce/targets/snapshots", route90],
  ["DELETE", "/commerce/targets/snapshots/:snapshot", route89],
  ["DELETE", "/commerce/targets/:target", route88],
  ["GET", "/commerce/targets/:target/outlook", route87],
  ["GET", "/company/account-directory", route92],
  ["GET", "/company/account-employee-links", route93],
  ["POST", "/company/account-employee-links", route93],
  ["GET", "/company/application-requests", route102],
  ["POST", "/company/application-requests", route102],
  ["GET", "/company/application-requests/admin", route99],
  ["GET", "/company/application-requests/inbox", route100],
  ["GET", "/company/application-requests/me", route101],
  ["GET", "/company/application-requests/workflow-repairs", route103],
  ["GET", "/company/application-requests/:applicationRequest", route98],
  ["DELETE", "/company/application-requests/:applicationRequest", route98],
  ["POST", "/company/application-requests/:applicationRequest/approve", route94],
  ["POST", "/company/application-requests/:applicationRequest/reassign-workflow-step", route95],
  ["POST", "/company/application-requests/:applicationRequest/reject", route96],
  ["POST", "/company/application-requests/:applicationRequest/resubmit", route97],
  ["GET", "/company/application-templates", route106],
  ["POST", "/company/application-templates", route106],
  ["GET", "/company/application-templates/:code", route104],
  ["PUT", "/company/application-templates/:code", route104],
  ["DELETE", "/company/application-templates/:code", route104],
  ["GET", "/company/application-templates/:code/workflow", route105],
  ["PUT", "/company/application-templates/:code/workflow", route105],
  ["GET", "/company/approval-delegations", route108],
  ["POST", "/company/approval-delegations", route108],
  ["DELETE", "/company/approval-delegations/:approvalDelegation", route107],
  ["POST", "/company/audit-event-exports", route109],
  ["GET", "/company/audit-events", route111],
  ["GET", "/company/audit-events/:eventId", route110],
  ["POST", "/company/authority-resolutions", route112],
  ["POST", "/company/bootstrap", route113],
  ["GET", "/company/calendars", route116],
  ["POST", "/company/calendars", route116],
  ["GET", "/company/calendars/business-days", route115],
  ["DELETE", "/company/calendars/:calendar", route114],
  ["GET", "/company/capabilities", route117],
  ["GET", "/company/changes", route118],
  ["GET", "/company/current-profile", route119],
  ["GET", "/company/dashboard", route121],
  ["GET", "/company/dashboard/management", route120],
  ["GET", "/company/definitions", route122],
  ["POST", "/company/definitions", route122],
  ["GET", "/company/employee-directory", route124],
  ["GET", "/company/employee-directory/:code", route123],
  ["PUT", "/company/employee-directory/:code", route123],
  ["GET", "/company/employee-lifecycle/offboarding", route127],
  ["POST", "/company/employee-lifecycle/offboarding", route127],
  ["GET", "/company/employee-lifecycle/:code/events", route125],
  ["GET", "/company/employee-lifecycle/:code/state", route126],
  ["POST", "/company/employee-registrations", route128],
  ["GET", "/company/employees", route129],
  ["POST", "/company/employees", route129],
  ["GET", "/company/employment-start-corrections", route130],
  ["POST", "/company/employment-start-corrections", route130],
  ["GET", "/company/employments", route131],
  ["POST", "/company/employments", route131],
  ["POST", "/company/external-identity-imports", route132],
  ["GET", "/company/features", route133],
  ["GET", "/company/grade-assignment-history", route134],
  ["GET", "/company/inbox/counts", route135],
  ["GET", "/company/my-direct-reports", route136],
  ["GET", "/company/my-organization-units", route137],
  ["GET", "/company/my-profile", route138],
  ["PUT", "/company/my-profile", route138],
  ["GET", "/company/my-unit-access", route139],
  ["POST", "/company/notifications", route140],
  ["GET", "/company/officers", route141],
  ["POST", "/company/officers", route141],
  ["POST", "/company/organization-changes", route142],
  ["GET", "/company/organization-profile", route143],
  ["PUT", "/company/organization-profile", route143],
  ["GET", "/company/organization-snapshots", route144],
  ["GET", "/company/organization-tree", route145],
  ["GET", "/company/organization-units", route148],
  ["POST", "/company/organization-units", route148],
  ["GET", "/company/organization-units/:code", route147],
  ["PUT", "/company/organization-units/:code", route147],
  ["DELETE", "/company/organization-units/:code", route147],
  ["GET", "/company/organization-units/:code/members", route146],
  ["GET", "/company/people", route149],
  ["POST", "/company/people", route149],
  ["GET", "/company/person-external-accounts", route150],
  ["POST", "/company/person-external-accounts", route150],
  ["POST", "/company/personal-data-erasure-requests", route152],
  ["POST", "/company/personal-data-erasure-requests/:personalDataErasureRequest/execute", route151],
  ["GET", "/company/personnel-action-events", route153],
  ["POST", "/company/personnel-action-executions", route154],
  ["GET", "/company/personnel-action-requests", route155],
  ["POST", "/company/personnel-action-requests", route155],
  ["GET", "/company/personnel-actions", route156],
  ["GET", "/company/personnel-annotations", route157],
  ["GET", "/company/profile", route158],
  ["POST", "/company/profile", route158],
  ["GET", "/company/reporting-lines/:employeeCode", route159],
  ["GET", "/company/resource-history/:type/:resource", route160],
  ["GET", "/company/unit-roles", route161],
  ["GET", "/company/units", route166],
  ["POST", "/company/units", route166],
  ["GET", "/company/units/:unit", route165],
  ["PUT", "/company/units/:unit", route165],
  ["PUT", "/company/units/:unit/members/:account", route162],
  ["DELETE", "/company/units/:unit/members/:account", route162],
  ["PUT", "/company/units/:unit/privacy", route163],
  ["PUT", "/company/units/:unit/roles/:role", route164],
  ["DELETE", "/company/units/:unit/roles/:role", route164],
  ["GET", "/compliance/incident-deadlines", route167],
  ["GET", "/compliance/incidents", route173],
  ["POST", "/compliance/incidents", route173],
  ["GET", "/compliance/incidents/:incident", route172],
  ["GET", "/compliance/incidents/:incident/entries", route168],
  ["POST", "/compliance/incidents/:incident/entries", route168],
  ["POST", "/compliance/incidents/:incident/judgments", route169],
  ["POST", "/compliance/incidents/:incident/reminders", route170],
  ["POST", "/compliance/incidents/:incident/reports", route171],
  ["GET", "/compliance/privacy-notices", route174],
  ["POST", "/compliance/privacy-notices", route174],
  ["GET", "/compliance/privacy-provisions", route175],
  ["POST", "/compliance/privacy-provisions", route175],
  ["GET", "/compliance/privacy-requests", route181],
  ["POST", "/compliance/privacy-requests", route181],
  ["GET", "/compliance/privacy-requests/:privacyRequest/actions", route176],
  ["POST", "/compliance/privacy-requests/:privacyRequest/actions", route176],
  ["POST", "/compliance/privacy-requests/:privacyRequest/disclosures", route177],
  ["POST", "/compliance/privacy-requests/:privacyRequest/erasures", route178],
  ["POST", "/compliance/privacy-requests/:privacyRequest/health-erasures", route179],
  ["GET", "/compliance/privacy-requests/:privacyRequest/verifications", route180],
  ["POST", "/compliance/privacy-requests/:privacyRequest/verifications", route180],
  ["GET", "/compliance/whistleblowing-access-events", route182],
  ["GET", "/compliance/whistleblowing-designations", route183],
  ["POST", "/compliance/whistleblowing-designations", route183],
  ["POST", "/compliance/whistleblowing-entries", route184],
  ["GET", "/compliance/whistleblowing-exclusions", route185],
  ["POST", "/compliance/whistleblowing-exclusions", route185],
  ["POST", "/compliance/whistleblowing-follow-ups", route186],
  ["GET", "/compliance/whistleblowing-handlers", route187],
  ["GET", "/compliance/whistleblowing-notices", route188],
  ["POST", "/compliance/whistleblowing-notices", route188],
  ["GET", "/compliance/whistleblowing-report-contents", route189],
  ["POST", "/compliance/whistleblowing-report-revisions", route190],
  ["GET", "/compliance/whistleblowing-reports", route191],
  ["POST", "/compliance/whistleblowing-submissions", route192],
  ["GET", "/compliance/whistleblowing-summaries", route193],
  ["GET", "/external/affiliations", route199],
  ["POST", "/external/affiliations", route199],
  ["DELETE", "/external/affiliations/:affiliation", route198],
  ["GET", "/external/affiliations/:affiliation/notes", route195],
  ["POST", "/external/affiliations/:affiliation/notes", route195],
  ["DELETE", "/external/affiliations/:affiliation/notes/:note", route194],
  ["GET", "/external/affiliations/:affiliation/roles", route197],
  ["POST", "/external/affiliations/:affiliation/roles", route197],
  ["DELETE", "/external/affiliations/:affiliation/roles/:role", route196],
  ["GET", "/external/bank-accounts", route201],
  ["POST", "/external/bank-accounts", route201],
  ["DELETE", "/external/bank-accounts/:bankAccount", route200],
  ["GET", "/external/contacts", route203],
  ["POST", "/external/contacts", route203],
  ["DELETE", "/external/contacts/:contact", route202],
  ["GET", "/external/counterparties", route205],
  ["POST", "/external/counterparties", route205],
  ["DELETE", "/external/counterparties/:counterparty", route204],
  ["GET", "/external/credit-limits", route207],
  ["POST", "/external/credit-limits", route207],
  ["GET", "/external/credit-limits/effective", route206],
  ["GET", "/external/organizations", route217],
  ["POST", "/external/organizations", route217],
  ["POST", "/external/organizations/registrations", route214],
  ["GET", "/external/organizations/relations", route216],
  ["POST", "/external/organizations/relations", route216],
  ["DELETE", "/external/organizations/relations/:relation", route215],
  ["DELETE", "/external/organizations/:organization", route213],
  ["GET", "/external/organizations/:organization/chart", route208],
  ["GET", "/external/organizations/:organization/departments", route210],
  ["POST", "/external/organizations/:organization/departments", route210],
  ["DELETE", "/external/organizations/:organization/departments/:department", route209],
  ["GET", "/external/organizations/:organization/notes", route212],
  ["POST", "/external/organizations/:organization/notes", route212],
  ["DELETE", "/external/organizations/:organization/notes/:note", route211],
  ["GET", "/external/people", route222],
  ["POST", "/external/people", route222],
  ["POST", "/external/people/registrations", route221],
  ["DELETE", "/external/people/:person", route220],
  ["GET", "/external/people/:person/notes", route219],
  ["POST", "/external/people/:person/notes", route219],
  ["DELETE", "/external/people/:person/notes/:note", route218],
  ["GET", "/external/screenings", route224],
  ["POST", "/external/screenings", route224],
  ["DELETE", "/external/screenings/:screening", route223],
  ["GET", "/goal/objectives", route230],
  ["POST", "/goal/objectives", route230],
  ["GET", "/goal/objectives/indicators", route227],
  ["POST", "/goal/objectives/indicators", route227],
  ["DELETE", "/goal/objectives/indicators/:indicator", route226],
  ["GET", "/goal/objectives/measurements", route229],
  ["POST", "/goal/objectives/measurements", route229],
  ["DELETE", "/goal/objectives/measurements/:measurement", route228],
  ["DELETE", "/goal/objectives/:objective", route225],
  ["GET", "/governance/meetings", route236],
  ["POST", "/governance/meetings", route236],
  ["GET", "/governance/meetings/:meeting", route235],
  ["POST", "/governance/meetings/:meeting/minutes", route231],
  ["POST", "/governance/meetings/:meeting/resolutions", route232],
  ["GET", "/governance/meetings/:meeting/revisions/:revision/documents/:attachmentId", route233],
  ["POST", "/governance/meetings/:meeting/signatures", route234],
  ["GET", "/governance/regulations", route241],
  ["POST", "/governance/regulations", route241],
  ["GET", "/governance/regulations/effective", route240],
  ["GET", "/governance/regulations/:regulation/acknowledgments", route237],
  ["POST", "/governance/regulations/:regulation/acknowledgments", route237],
  ["GET", "/governance/regulations/:regulation/events", route238],
  ["POST", "/governance/regulations/:regulation/events", route238],
  [
    "GET",
    "/governance/regulations/:regulation/revisions/:revision/documents/:attachmentId",
    route239,
  ],
  ["GET", "/governance/resolution-articles", route242],
  ["POST", "/governance/resolution-articles", route242],
  ["GET", "/governance/resolution-inspections", route243],
  ["POST", "/governance/resolution-inspections", route243],
  ["GET", "/governance/shareholder-classes", route244],
  ["POST", "/governance/shareholder-classes", route244],
  ["GET", "/governance/shareholder-inspections", route245],
  ["POST", "/governance/shareholder-inspections", route245],
  ["GET", "/governance/shareholder-movements", route246],
  ["POST", "/governance/shareholder-movements", route246],
  ["GET", "/governance/shareholder-register", route247],
  ["GET", "/governance/shareholders", route250],
  ["POST", "/governance/shareholders", route250],
  ["GET", "/governance/shareholders/:shareholder", route249],
  ["POST", "/governance/shareholders/:shareholder/links", route248],
  ["GET", "/governance/written-resolutions", route253],
  ["POST", "/governance/written-resolutions", route253],
  ["GET", "/governance/written-resolutions/:writtenResolution", route252],
  ["POST", "/governance/written-resolutions/:writtenResolution/consents", route251],
  ["GET", "/knowledge/announcements", route257],
  ["POST", "/knowledge/announcements", route257],
  ["DELETE", "/knowledge/announcements/:announcement", route256],
  ["GET", "/knowledge/announcements/:announcement/acknowledgments", route254],
  ["POST", "/knowledge/announcements/:announcement/acknowledgments", route254],
  ["POST", "/knowledge/announcements/:announcement/reminders", route255],
  ["GET", "/knowledge/documents", route259],
  ["POST", "/knowledge/documents", route259],
  ["DELETE", "/knowledge/documents/:document", route258],
  ["GET", "/knowledge/files", route263],
  ["POST", "/knowledge/files", route263],
  ["DELETE", "/knowledge/files/:file", route262],
  ["PUT", "/knowledge/files/:file/links/:type/:record", route260],
  ["DELETE", "/knowledge/files/:file/links/:type/:record", route260],
  ["GET", "/knowledge/files/:file/revisions/:revision/attachments/:attachmentId", route261],
  ["GET", "/marketing/campaigns", route269],
  ["POST", "/marketing/campaigns", route269],
  ["GET", "/marketing/campaigns/members", route267],
  ["POST", "/marketing/campaigns/members", route267],
  ["POST", "/marketing/campaigns/members/additions", route266],
  ["GET", "/marketing/campaigns/summaries", route268],
  ["DELETE", "/marketing/campaigns/:campaign", route265],
  ["DELETE", "/marketing/campaigns/:campaign/members/:type/:record", route264],
  ["GET", "/marketing/leads", route272],
  ["POST", "/marketing/leads", route272],
  ["DELETE", "/marketing/leads/:lead", route271],
  ["POST", "/marketing/leads/:lead/conversion", route270],
  ["GET", "/safety/accidents", route274],
  ["POST", "/safety/accidents", route274],
  ["GET", "/safety/accidents/reports", route273],
  ["POST", "/safety/accidents/reports", route273],
  ["GET", "/safety/committees", route276],
  ["POST", "/safety/committees", route276],
  ["GET", "/safety/committees/meetings", route275],
  ["POST", "/safety/committees/meetings", route275],
  ["GET", "/safety/driving/activities", route277],
  ["POST", "/safety/driving/activities", route277],
  ["GET", "/safety/driving/alcohol-checks", route278],
  ["POST", "/safety/driving/alcohol-checks", route278],
  ["GET", "/safety/driving/detectors", route279],
  ["POST", "/safety/driving/detectors", route279],
  ["GET", "/safety/driving/logs", route280],
  ["POST", "/safety/driving/logs", route280],
  ["GET", "/safety/driving/maintenances", route281],
  ["POST", "/safety/driving/maintenances", route281],
  ["GET", "/safety/driving/managers", route282],
  ["POST", "/safety/driving/managers", route282],
  ["GET", "/safety/health/access-events", route283],
  ["GET", "/safety/health/designations", route284],
  ["POST", "/safety/health/designations", route284],
  ["GET", "/safety/health/records", route286],
  ["POST", "/safety/health/records", route286],
  ["GET", "/safety/health/records/:record", route285],
  ["GET", "/support/feedback", route292],
  ["POST", "/support/feedback", route292],
  ["GET", "/support/feedback/labels", route291],
  ["POST", "/support/feedback/labels", route291],
  ["DELETE", "/support/feedback/labels/:label", route290],
  ["DELETE", "/support/feedback/:feedback", route289],
  ["POST", "/support/feedback/:feedback/changes", route287],
  ["GET", "/support/feedback/:feedback/replies", route288],
  ["POST", "/support/feedback/:feedback/replies", route288],
  ["GET", "/support/inquiries", route299],
  ["POST", "/support/inquiries", route299],
  ["GET", "/support/inquiries/assignees", route297],
  ["GET", "/support/inquiries/disclosure", route298],
  ["GET", "/support/inquiries/:inquiry/entries", route293],
  ["POST", "/support/inquiries/:inquiry/entries", route293],
  ["POST", "/support/inquiries/:inquiry/erasure", route294],
  ["GET", "/support/inquiries/:inquiry/harassment", route295],
  ["POST", "/support/inquiries/:inquiry/harassment", route295],
  ["GET", "/support/inquiries/:inquiry/links", route296],
  ["POST", "/support/inquiries/:inquiry/links", route296],
  ["GET", "/system/accounts", route307],
  ["POST", "/system/accounts", route307],
  ["GET", "/system/accounts/:accountId", route306],
  ["PATCH", "/system/accounts/:accountId", route306],
  ["GET", "/system/accounts/:accountId/identities", route301],
  ["POST", "/system/accounts/:accountId/identities", route301],
  ["GET", "/system/accounts/:accountId/identities/:identityId", route300],
  ["DELETE", "/system/accounts/:accountId/identities/:identityId", route300],
  ["POST", "/system/accounts/:accountId/passkey-enrollments", route302],
  ["PATCH", "/system/accounts/:accountId/password-credentials", route303],
  ["GET", "/system/accounts/:accountId/role-bindings", route305],
  ["POST", "/system/accounts/:accountId/role-bindings", route305],
  ["DELETE", "/system/accounts/:accountId/role-bindings/:bindingId", route304],
  ["GET", "/system/applications", route310],
  ["POST", "/system/applications", route310],
  ["PATCH", "/system/applications/:application", route309],
  ["GET", "/system/applications/:application/access", route308],
  ["POST", "/system/attachments", route315],
  ["POST", "/system/attachments/purge-unlinked", route314],
  ["GET", "/system/attachments/:attachmentId", route313],
  ["GET", "/system/attachments/:attachmentId/preservations", route312],
  ["POST", "/system/attachments/:attachmentId/preservations", route312],
  ["POST", "/system/attachments/:attachmentId/preservations/:preservationId/release", route311],
  ["GET", "/system/audit-disclosure-policies", route316],
  ["POST", "/system/audit-disclosure-policies", route316],
  ["GET", "/system/audit-events", route318],
  ["GET", "/system/audit-events/:eventId", route317],
  ["POST", "/system/auth/password/reset", route319],
  ["PATCH", "/system/auth/password/reset", route319],
  ["GET", "/system/batch-jobs", route320],
  ["POST", "/system/bootstrap", route321],
  ["GET", "/system/connectors", route323],
  ["POST", "/system/connectors", route323],
  ["PATCH", "/system/connectors/:connectorId", route322],
  ["GET", "/system/health", route324],
  ["POST", "/system/machine-sessions", route325],
  ["GET", "/system/notifications", route328],
  ["POST", "/system/notifications", route328],
  ["PATCH", "/system/notifications", route328],
  ["GET", "/system/notifications/messages", route327],
  ["POST", "/system/notifications/messages", route327],
  ["GET", "/system/notifications/unread-count", route329],
  ["GET", "/system/notifications/:notification", route326],
  ["PATCH", "/system/notifications/:notification", route326],
  ["DELETE", "/system/notifications/:notification", route326],
  ["GET", "/system/operation-controls", route330],
  ["POST", "/system/passkey-recoveries", route331],
  ["GET", "/system/permission-definitions", route332],
  ["GET", "/system/principals", route336],
  ["POST", "/system/principals", route336],
  ["GET", "/system/principals/:principalId", route335],
  ["PATCH", "/system/principals/:principalId", route335],
  ["GET", "/system/principals/:principalId/machine-credentials", route334],
  ["POST", "/system/principals/:principalId/machine-credentials", route334],
  ["DELETE", "/system/principals/:principalId/machine-credentials/:credentialId", route333],
  ["GET", "/system/roles", route338],
  ["POST", "/system/roles", route338],
  ["GET", "/system/roles/:roleId", route337],
  ["PATCH", "/system/roles/:roleId", route337],
  ["DELETE", "/system/roles/:roleId", route337],
  ["POST", "/system/step-up-grants", route339],
  ["GET", "/talent/development", route341],
  ["POST", "/talent/development", route341],
  ["DELETE", "/talent/development/:development", route340],
  ["GET", "/talent/meetings", route343],
  ["POST", "/talent/meetings", route343],
  ["DELETE", "/talent/meetings/:meeting", route342],
  ["GET", "/talent/recognition", route345],
  ["POST", "/talent/recognition", route345],
  ["DELETE", "/talent/recognition/:recognition", route344],
  ["GET", "/talent/recruitments/applications", route347],
  ["POST", "/talent/recruitments/applications", route347],
  [
    "GET",
    "/talent/recruitments/applications/:application/revisions/:revision/documents/:attachmentId",
    route346,
  ],
  ["GET", "/talent/recruitments/erasures", route348],
  ["POST", "/talent/recruitments/erasures", route348],
  ["GET", "/talent/recruitments/postings", route349],
  ["POST", "/talent/recruitments/postings", route349],
  ["GET", "/talent/responses", route351],
  ["POST", "/talent/responses", route351],
  ["DELETE", "/talent/responses/:response", route350],
  ["GET", "/talent/reviews/cycles", route353],
  ["POST", "/talent/reviews/cycles", route353],
  ["GET", "/talent/reviews/cycles/:cycle", route352],
  ["GET", "/talent/reviews/sheets", route357],
  ["POST", "/talent/reviews/sheets", route357],
  ["GET", "/talent/reviews/sheets/:sheet", route356],
  ["POST", "/talent/reviews/sheets/:sheet/commands", route354],
  ["GET", "/talent/reviews/sheets/:sheet/history", route355],
  ["GET", "/talent/surveys", route359],
  ["POST", "/talent/surveys", route359],
  ["DELETE", "/talent/surveys/:survey", route358],
  ["GET", "/work/plans/phases", route362],
  ["POST", "/work/plans/phases", route362],
  ["DELETE", "/work/plans/phases/:phase", route361],
  ["GET", "/work/plans/phases/:phase/impact", route360],
  ["GET", "/work/plans/reports", route364],
  ["POST", "/work/plans/reports", route364],
  ["DELETE", "/work/plans/reports/:report", route363],
  ["GET", "/work/projects", route367],
  ["POST", "/work/projects", route367],
  ["POST", "/work/projects/handovers", route366],
  ["DELETE", "/work/projects/:record", route365],
  ["GET", "/work/routines/definitions", route370],
  ["POST", "/work/routines/definitions", route370],
  ["DELETE", "/work/routines/definitions/:slug", route369],
  ["POST", "/work/routines/definitions/:slug/replacement", route368],
  ["GET", "/work/routines/runs", route372],
  ["POST", "/work/routines/runs", route372],
  ["DELETE", "/work/routines/runs/:run", route371],
  ["GET", "/work/tasks", route384],
  ["POST", "/work/tasks", route384],
  ["GET", "/work/tasks/:task", route383],
  ["DELETE", "/work/tasks/:task", route383],
  ["POST", "/work/tasks/:task/accept", route373],
  ["POST", "/work/tasks/:task/approve", route374],
  ["POST", "/work/tasks/:task/cancel", route375],
  ["GET", "/work/tasks/:task/evidence/:attachmentId", route376],
  ["POST", "/work/tasks/:task/handovers", route379],
  ["POST", "/work/tasks/:task/handovers/accept", route377],
  ["POST", "/work/tasks/:task/handovers/decline", route378],
  ["GET", "/work/tasks/:task/history", route380],
  ["POST", "/work/tasks/:task/results", route381],
  ["POST", "/work/tasks/:task/return", route382],
]

export function createRuntimeApp() {
  const app = createAppBase()
  for (const [method, path, load] of ROUTES) {
    app.on(method, path, lazyRouteHandlers(load, method, path))
  }
  return app
}
