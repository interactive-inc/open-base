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
const route52: RouteModuleLoader = () => import("@/routes/attendance.shifts")
const route53: RouteModuleLoader = () => import("@/routes/attendance.totals")
const route55: RouteModuleLoader = () => import("@/routes/catalog.offerings")
const route54: RouteModuleLoader = () => import("@/routes/catalog.offerings.$offering")
const route57: RouteModuleLoader = () => import("@/routes/catalog.price-lists")
const route56: RouteModuleLoader = () => import("@/routes/catalog.price-lists.$priceList")
const route61: RouteModuleLoader = () => import("@/routes/commerce.activities")
const route58: RouteModuleLoader = () => import("@/routes/commerce.activities.$activity")
const route59: RouteModuleLoader = () => import("@/routes/commerce.activities.counts")
const route60: RouteModuleLoader = () => import("@/routes/commerce.activities.summaries")
const route63: RouteModuleLoader = () => import("@/routes/commerce.contracts")
const route62: RouteModuleLoader = () =>
  import("@/routes/commerce.contracts.$contract.revisions.$revision.documents.$attachmentId")
const route64: RouteModuleLoader = () => import("@/routes/commerce.inventory.availability")
const route65: RouteModuleLoader = () => import("@/routes/commerce.inventory.dispatches")
const route67: RouteModuleLoader = () => import("@/routes/commerce.inventory.items")
const route66: RouteModuleLoader = () => import("@/routes/commerce.inventory.items.$item")
const route69: RouteModuleLoader = () => import("@/routes/commerce.inventory.locations")
const route68: RouteModuleLoader = () => import("@/routes/commerce.inventory.locations.$location")
const route70: RouteModuleLoader = () => import("@/routes/commerce.inventory.movements")
const route71: RouteModuleLoader = () => import("@/routes/commerce.inventory.on-hand")
const route72: RouteModuleLoader = () => import("@/routes/commerce.inventory.stocktakes")
const route73: RouteModuleLoader = () => import("@/routes/commerce.inventory.valuation")
const route80: RouteModuleLoader = () => import("@/routes/commerce.opportunities")
const route74: RouteModuleLoader = () => import("@/routes/commerce.opportunities.$opportunity")
const route75: RouteModuleLoader = () => import("@/routes/commerce.opportunities.aggregate")
const route76: RouteModuleLoader = () => import("@/routes/commerce.opportunities.dashboard")
const route77: RouteModuleLoader = () => import("@/routes/commerce.opportunities.reports")
const route79: RouteModuleLoader = () => import("@/routes/commerce.opportunities.stages")
const route78: RouteModuleLoader = () => import("@/routes/commerce.opportunities.stages.$stage")
const route81: RouteModuleLoader = () => import("@/routes/commerce.orders")
const route82: RouteModuleLoader = () => import("@/routes/commerce.purchases")
const route83: RouteModuleLoader = () => import("@/routes/commerce.quotations")
const route85: RouteModuleLoader = () => import("@/routes/commerce.signatures")
const route84: RouteModuleLoader = () =>
  import("@/routes/commerce.signatures.$signature.revisions.$revision.documents.$attachmentId")
const route90: RouteModuleLoader = () => import("@/routes/commerce.targets")
const route87: RouteModuleLoader = () => import("@/routes/commerce.targets.$target")
const route86: RouteModuleLoader = () => import("@/routes/commerce.targets.$target.outlook")
const route89: RouteModuleLoader = () => import("@/routes/commerce.targets.snapshots")
const route88: RouteModuleLoader = () => import("@/routes/commerce.targets.snapshots.$snapshot")
const route91: RouteModuleLoader = () => import("@/routes/company.account-directory")
const route92: RouteModuleLoader = () => import("@/routes/company.account-employee-links")
const route101: RouteModuleLoader = () => import("@/routes/company.application-requests")
const route97: RouteModuleLoader = () =>
  import("@/routes/company.application-requests.$applicationRequest")
const route93: RouteModuleLoader = () =>
  import("@/routes/company.application-requests.$applicationRequest.approve")
const route94: RouteModuleLoader = () =>
  import("@/routes/company.application-requests.$applicationRequest.reassign-workflow-step")
const route95: RouteModuleLoader = () =>
  import("@/routes/company.application-requests.$applicationRequest.reject")
const route96: RouteModuleLoader = () =>
  import("@/routes/company.application-requests.$applicationRequest.resubmit")
const route98: RouteModuleLoader = () => import("@/routes/company.application-requests.admin")
const route99: RouteModuleLoader = () => import("@/routes/company.application-requests.inbox")
const route100: RouteModuleLoader = () => import("@/routes/company.application-requests.me")
const route102: RouteModuleLoader = () =>
  import("@/routes/company.application-requests.workflow-repairs")
const route105: RouteModuleLoader = () => import("@/routes/company.application-templates")
const route103: RouteModuleLoader = () => import("@/routes/company.application-templates.$code")
const route104: RouteModuleLoader = () =>
  import("@/routes/company.application-templates.$code.workflow")
const route107: RouteModuleLoader = () => import("@/routes/company.approval-delegations")
const route106: RouteModuleLoader = () =>
  import("@/routes/company.approval-delegations.$approvalDelegation")
const route108: RouteModuleLoader = () => import("@/routes/company.audit-event-exports")
const route110: RouteModuleLoader = () => import("@/routes/company.audit-events")
const route109: RouteModuleLoader = () => import("@/routes/company.audit-events.$eventId")
const route111: RouteModuleLoader = () => import("@/routes/company.authority-resolutions")
const route112: RouteModuleLoader = () => import("@/routes/company.bootstrap")
const route115: RouteModuleLoader = () => import("@/routes/company.calendars")
const route113: RouteModuleLoader = () => import("@/routes/company.calendars.$calendar")
const route114: RouteModuleLoader = () => import("@/routes/company.calendars.business-days")
const route116: RouteModuleLoader = () => import("@/routes/company.capabilities")
const route117: RouteModuleLoader = () => import("@/routes/company.changes")
const route118: RouteModuleLoader = () => import("@/routes/company.current-profile")
const route120: RouteModuleLoader = () => import("@/routes/company.dashboard")
const route119: RouteModuleLoader = () => import("@/routes/company.dashboard.management")
const route121: RouteModuleLoader = () => import("@/routes/company.definitions")
const route123: RouteModuleLoader = () => import("@/routes/company.employee-directory")
const route122: RouteModuleLoader = () => import("@/routes/company.employee-directory.$code")
const route124: RouteModuleLoader = () => import("@/routes/company.employee-lifecycle.$code.events")
const route125: RouteModuleLoader = () => import("@/routes/company.employee-lifecycle.$code.state")
const route126: RouteModuleLoader = () => import("@/routes/company.employee-lifecycle.offboarding")
const route127: RouteModuleLoader = () => import("@/routes/company.employee-registrations")
const route128: RouteModuleLoader = () => import("@/routes/company.employees")
const route129: RouteModuleLoader = () => import("@/routes/company.employment-start-corrections")
const route130: RouteModuleLoader = () => import("@/routes/company.employments")
const route131: RouteModuleLoader = () => import("@/routes/company.external-identity-imports")
const route132: RouteModuleLoader = () => import("@/routes/company.features")
const route133: RouteModuleLoader = () => import("@/routes/company.grade-assignment-history")
const route134: RouteModuleLoader = () => import("@/routes/company.inbox.counts")
const route135: RouteModuleLoader = () => import("@/routes/company.my-direct-reports")
const route136: RouteModuleLoader = () => import("@/routes/company.my-organization-units")
const route137: RouteModuleLoader = () => import("@/routes/company.my-profile")
const route138: RouteModuleLoader = () => import("@/routes/company.my-unit-access")
const route139: RouteModuleLoader = () => import("@/routes/company.notifications")
const route140: RouteModuleLoader = () => import("@/routes/company.officers")
const route141: RouteModuleLoader = () => import("@/routes/company.organization-changes")
const route142: RouteModuleLoader = () => import("@/routes/company.organization-profile")
const route143: RouteModuleLoader = () => import("@/routes/company.organization-snapshots")
const route144: RouteModuleLoader = () => import("@/routes/company.organization-tree")
const route147: RouteModuleLoader = () => import("@/routes/company.organization-units")
const route146: RouteModuleLoader = () => import("@/routes/company.organization-units.$code")
const route145: RouteModuleLoader = () =>
  import("@/routes/company.organization-units.$code.members")
const route148: RouteModuleLoader = () => import("@/routes/company.people")
const route149: RouteModuleLoader = () => import("@/routes/company.person-external-accounts")
const route151: RouteModuleLoader = () => import("@/routes/company.personal-data-erasure-requests")
const route150: RouteModuleLoader = () =>
  import("@/routes/company.personal-data-erasure-requests.$personalDataErasureRequest.execute")
const route152: RouteModuleLoader = () => import("@/routes/company.personnel-action-events")
const route153: RouteModuleLoader = () => import("@/routes/company.personnel-action-executions")
const route154: RouteModuleLoader = () => import("@/routes/company.personnel-action-requests")
const route155: RouteModuleLoader = () => import("@/routes/company.personnel-actions")
const route156: RouteModuleLoader = () => import("@/routes/company.personnel-annotations")
const route157: RouteModuleLoader = () => import("@/routes/company.profile")
const route158: RouteModuleLoader = () => import("@/routes/company.reporting-lines.$employeeCode")
const route159: RouteModuleLoader = () =>
  import("@/routes/company.resource-history.$type.$resource")
const route160: RouteModuleLoader = () => import("@/routes/company.unit-roles")
const route165: RouteModuleLoader = () => import("@/routes/company.units")
const route164: RouteModuleLoader = () => import("@/routes/company.units.$unit")
const route161: RouteModuleLoader = () => import("@/routes/company.units.$unit.members.$account")
const route162: RouteModuleLoader = () => import("@/routes/company.units.$unit.privacy")
const route163: RouteModuleLoader = () => import("@/routes/company.units.$unit.roles.$role")
const route166: RouteModuleLoader = () => import("@/routes/compliance.incident-deadlines")
const route172: RouteModuleLoader = () => import("@/routes/compliance.incidents")
const route171: RouteModuleLoader = () => import("@/routes/compliance.incidents.$incident")
const route167: RouteModuleLoader = () => import("@/routes/compliance.incidents.$incident.entries")
const route168: RouteModuleLoader = () =>
  import("@/routes/compliance.incidents.$incident.judgments")
const route169: RouteModuleLoader = () =>
  import("@/routes/compliance.incidents.$incident.reminders")
const route170: RouteModuleLoader = () => import("@/routes/compliance.incidents.$incident.reports")
const route173: RouteModuleLoader = () => import("@/routes/compliance.privacy-notices")
const route174: RouteModuleLoader = () => import("@/routes/compliance.privacy-provisions")
const route179: RouteModuleLoader = () => import("@/routes/compliance.privacy-requests")
const route175: RouteModuleLoader = () =>
  import("@/routes/compliance.privacy-requests.$privacyRequest.actions")
const route176: RouteModuleLoader = () =>
  import("@/routes/compliance.privacy-requests.$privacyRequest.disclosures")
const route177: RouteModuleLoader = () =>
  import("@/routes/compliance.privacy-requests.$privacyRequest.erasures")
const route178: RouteModuleLoader = () =>
  import("@/routes/compliance.privacy-requests.$privacyRequest.verifications")
const route180: RouteModuleLoader = () => import("@/routes/compliance.whistleblowing-access-events")
const route181: RouteModuleLoader = () => import("@/routes/compliance.whistleblowing-designations")
const route182: RouteModuleLoader = () => import("@/routes/compliance.whistleblowing-entries")
const route183: RouteModuleLoader = () => import("@/routes/compliance.whistleblowing-exclusions")
const route184: RouteModuleLoader = () => import("@/routes/compliance.whistleblowing-follow-ups")
const route185: RouteModuleLoader = () => import("@/routes/compliance.whistleblowing-handlers")
const route186: RouteModuleLoader = () => import("@/routes/compliance.whistleblowing-notices")
const route187: RouteModuleLoader = () =>
  import("@/routes/compliance.whistleblowing-report-contents")
const route188: RouteModuleLoader = () =>
  import("@/routes/compliance.whistleblowing-report-revisions")
const route189: RouteModuleLoader = () => import("@/routes/compliance.whistleblowing-reports")
const route190: RouteModuleLoader = () => import("@/routes/compliance.whistleblowing-submissions")
const route191: RouteModuleLoader = () => import("@/routes/compliance.whistleblowing-summaries")
const route197: RouteModuleLoader = () => import("@/routes/external.affiliations")
const route196: RouteModuleLoader = () => import("@/routes/external.affiliations.$affiliation")
const route193: RouteModuleLoader = () =>
  import("@/routes/external.affiliations.$affiliation.notes")
const route192: RouteModuleLoader = () =>
  import("@/routes/external.affiliations.$affiliation.notes.$note")
const route195: RouteModuleLoader = () =>
  import("@/routes/external.affiliations.$affiliation.roles")
const route194: RouteModuleLoader = () =>
  import("@/routes/external.affiliations.$affiliation.roles.$role")
const route199: RouteModuleLoader = () => import("@/routes/external.bank-accounts")
const route198: RouteModuleLoader = () => import("@/routes/external.bank-accounts.$bankAccount")
const route201: RouteModuleLoader = () => import("@/routes/external.contacts")
const route200: RouteModuleLoader = () => import("@/routes/external.contacts.$contact")
const route203: RouteModuleLoader = () => import("@/routes/external.counterparties")
const route202: RouteModuleLoader = () => import("@/routes/external.counterparties.$counterparty")
const route205: RouteModuleLoader = () => import("@/routes/external.credit-limits")
const route204: RouteModuleLoader = () => import("@/routes/external.credit-limits.effective")
const route215: RouteModuleLoader = () => import("@/routes/external.organizations")
const route211: RouteModuleLoader = () => import("@/routes/external.organizations.$organization")
const route206: RouteModuleLoader = () =>
  import("@/routes/external.organizations.$organization.chart")
const route208: RouteModuleLoader = () =>
  import("@/routes/external.organizations.$organization.departments")
const route207: RouteModuleLoader = () =>
  import("@/routes/external.organizations.$organization.departments.$department")
const route210: RouteModuleLoader = () =>
  import("@/routes/external.organizations.$organization.notes")
const route209: RouteModuleLoader = () =>
  import("@/routes/external.organizations.$organization.notes.$note")
const route212: RouteModuleLoader = () => import("@/routes/external.organizations.registrations")
const route214: RouteModuleLoader = () => import("@/routes/external.organizations.relations")
const route213: RouteModuleLoader = () =>
  import("@/routes/external.organizations.relations.$relation")
const route220: RouteModuleLoader = () => import("@/routes/external.people")
const route218: RouteModuleLoader = () => import("@/routes/external.people.$person")
const route217: RouteModuleLoader = () => import("@/routes/external.people.$person.notes")
const route216: RouteModuleLoader = () => import("@/routes/external.people.$person.notes.$note")
const route219: RouteModuleLoader = () => import("@/routes/external.people.registrations")
const route222: RouteModuleLoader = () => import("@/routes/external.screenings")
const route221: RouteModuleLoader = () => import("@/routes/external.screenings.$screening")
const route228: RouteModuleLoader = () => import("@/routes/goal.objectives")
const route223: RouteModuleLoader = () => import("@/routes/goal.objectives.$objective")
const route225: RouteModuleLoader = () => import("@/routes/goal.objectives.indicators")
const route224: RouteModuleLoader = () => import("@/routes/goal.objectives.indicators.$indicator")
const route227: RouteModuleLoader = () => import("@/routes/goal.objectives.measurements")
const route226: RouteModuleLoader = () =>
  import("@/routes/goal.objectives.measurements.$measurement")
const route233: RouteModuleLoader = () => import("@/routes/governance.meetings")
const route232: RouteModuleLoader = () => import("@/routes/governance.meetings.$meeting")
const route229: RouteModuleLoader = () => import("@/routes/governance.meetings.$meeting.minutes")
const route230: RouteModuleLoader = () =>
  import("@/routes/governance.meetings.$meeting.resolutions")
const route231: RouteModuleLoader = () => import("@/routes/governance.meetings.$meeting.signatures")
const route238: RouteModuleLoader = () => import("@/routes/governance.regulations")
const route234: RouteModuleLoader = () =>
  import("@/routes/governance.regulations.$regulation.acknowledgments")
const route235: RouteModuleLoader = () =>
  import("@/routes/governance.regulations.$regulation.events")
const route236: RouteModuleLoader = () =>
  import("@/routes/governance.regulations.$regulation.revisions.$revision.documents.$attachmentId")
const route237: RouteModuleLoader = () => import("@/routes/governance.regulations.effective")
const route239: RouteModuleLoader = () => import("@/routes/governance.resolution-articles")
const route240: RouteModuleLoader = () => import("@/routes/governance.resolution-inspections")
const route241: RouteModuleLoader = () => import("@/routes/governance.shareholder-classes")
const route242: RouteModuleLoader = () => import("@/routes/governance.shareholder-inspections")
const route243: RouteModuleLoader = () => import("@/routes/governance.shareholder-movements")
const route244: RouteModuleLoader = () => import("@/routes/governance.shareholder-register")
const route247: RouteModuleLoader = () => import("@/routes/governance.shareholders")
const route246: RouteModuleLoader = () => import("@/routes/governance.shareholders.$shareholder")
const route245: RouteModuleLoader = () =>
  import("@/routes/governance.shareholders.$shareholder.links")
const route250: RouteModuleLoader = () => import("@/routes/governance.written-resolutions")
const route249: RouteModuleLoader = () =>
  import("@/routes/governance.written-resolutions.$writtenResolution")
const route248: RouteModuleLoader = () =>
  import("@/routes/governance.written-resolutions.$writtenResolution.consents")
const route254: RouteModuleLoader = () => import("@/routes/knowledge.announcements")
const route253: RouteModuleLoader = () => import("@/routes/knowledge.announcements.$announcement")
const route251: RouteModuleLoader = () =>
  import("@/routes/knowledge.announcements.$announcement.acknowledgments")
const route252: RouteModuleLoader = () =>
  import("@/routes/knowledge.announcements.$announcement.reminders")
const route256: RouteModuleLoader = () => import("@/routes/knowledge.documents")
const route255: RouteModuleLoader = () => import("@/routes/knowledge.documents.$document")
const route260: RouteModuleLoader = () => import("@/routes/knowledge.files")
const route259: RouteModuleLoader = () => import("@/routes/knowledge.files.$file")
const route257: RouteModuleLoader = () =>
  import("@/routes/knowledge.files.$file.links.$type.$record")
const route258: RouteModuleLoader = () =>
  import("@/routes/knowledge.files.$file.revisions.$revision.attachments.$attachmentId")
const route266: RouteModuleLoader = () => import("@/routes/marketing.campaigns")
const route262: RouteModuleLoader = () => import("@/routes/marketing.campaigns.$campaign")
const route261: RouteModuleLoader = () =>
  import("@/routes/marketing.campaigns.$campaign.members.$type.$record")
const route264: RouteModuleLoader = () => import("@/routes/marketing.campaigns.members")
const route263: RouteModuleLoader = () => import("@/routes/marketing.campaigns.members.additions")
const route265: RouteModuleLoader = () => import("@/routes/marketing.campaigns.summaries")
const route269: RouteModuleLoader = () => import("@/routes/marketing.leads")
const route268: RouteModuleLoader = () => import("@/routes/marketing.leads.$lead")
const route267: RouteModuleLoader = () => import("@/routes/marketing.leads.$lead.conversion")
const route271: RouteModuleLoader = () => import("@/routes/safety.accidents")
const route270: RouteModuleLoader = () => import("@/routes/safety.accidents.reports")
const route273: RouteModuleLoader = () => import("@/routes/safety.committees")
const route272: RouteModuleLoader = () => import("@/routes/safety.committees.meetings")
const route274: RouteModuleLoader = () => import("@/routes/safety.driving.activities")
const route275: RouteModuleLoader = () => import("@/routes/safety.driving.alcohol-checks")
const route276: RouteModuleLoader = () => import("@/routes/safety.driving.detectors")
const route277: RouteModuleLoader = () => import("@/routes/safety.driving.logs")
const route278: RouteModuleLoader = () => import("@/routes/safety.driving.maintenances")
const route279: RouteModuleLoader = () => import("@/routes/safety.driving.managers")
const route280: RouteModuleLoader = () => import("@/routes/safety.health.access-events")
const route281: RouteModuleLoader = () => import("@/routes/safety.health.designations")
const route283: RouteModuleLoader = () => import("@/routes/safety.health.records")
const route282: RouteModuleLoader = () => import("@/routes/safety.health.records.$record")
const route289: RouteModuleLoader = () => import("@/routes/support.feedback")
const route286: RouteModuleLoader = () => import("@/routes/support.feedback.$feedback")
const route284: RouteModuleLoader = () => import("@/routes/support.feedback.$feedback.changes")
const route285: RouteModuleLoader = () => import("@/routes/support.feedback.$feedback.replies")
const route288: RouteModuleLoader = () => import("@/routes/support.feedback.labels")
const route287: RouteModuleLoader = () => import("@/routes/support.feedback.labels.$label")
const route296: RouteModuleLoader = () => import("@/routes/support.inquiries")
const route290: RouteModuleLoader = () => import("@/routes/support.inquiries.$inquiry.entries")
const route291: RouteModuleLoader = () => import("@/routes/support.inquiries.$inquiry.erasure")
const route292: RouteModuleLoader = () => import("@/routes/support.inquiries.$inquiry.harassment")
const route293: RouteModuleLoader = () => import("@/routes/support.inquiries.$inquiry.links")
const route294: RouteModuleLoader = () => import("@/routes/support.inquiries.assignees")
const route295: RouteModuleLoader = () => import("@/routes/support.inquiries.disclosure")
const route304: RouteModuleLoader = () => import("@/routes/system.accounts")
const route303: RouteModuleLoader = () => import("@/routes/system.accounts.$accountId")
const route298: RouteModuleLoader = () => import("@/routes/system.accounts.$accountId.identities")
const route297: RouteModuleLoader = () =>
  import("@/routes/system.accounts.$accountId.identities.$identityId")
const route299: RouteModuleLoader = () =>
  import("@/routes/system.accounts.$accountId.passkey-enrollments")
const route300: RouteModuleLoader = () =>
  import("@/routes/system.accounts.$accountId.password-credentials")
const route302: RouteModuleLoader = () =>
  import("@/routes/system.accounts.$accountId.role-bindings")
const route301: RouteModuleLoader = () =>
  import("@/routes/system.accounts.$accountId.role-bindings.$bindingId")
const route307: RouteModuleLoader = () => import("@/routes/system.applications")
const route306: RouteModuleLoader = () => import("@/routes/system.applications.$application")
const route305: RouteModuleLoader = () => import("@/routes/system.applications.$application.access")
const route312: RouteModuleLoader = () => import("@/routes/system.attachments")
const route310: RouteModuleLoader = () => import("@/routes/system.attachments.$attachmentId")
const route309: RouteModuleLoader = () =>
  import("@/routes/system.attachments.$attachmentId.preservations")
const route308: RouteModuleLoader = () =>
  import("@/routes/system.attachments.$attachmentId.preservations.$preservationId.release")
const route311: RouteModuleLoader = () => import("@/routes/system.attachments.purge-unlinked")
const route313: RouteModuleLoader = () => import("@/routes/system.audit-disclosure-policies")
const route315: RouteModuleLoader = () => import("@/routes/system.audit-events")
const route314: RouteModuleLoader = () => import("@/routes/system.audit-events.$eventId")
const route316: RouteModuleLoader = () => import("@/routes/system.auth.password.reset")
const route317: RouteModuleLoader = () => import("@/routes/system.batch-jobs")
const route318: RouteModuleLoader = () => import("@/routes/system.bootstrap")
const route320: RouteModuleLoader = () => import("@/routes/system.connectors")
const route319: RouteModuleLoader = () => import("@/routes/system.connectors.$connectorId")
const route321: RouteModuleLoader = () => import("@/routes/system.health")
const route322: RouteModuleLoader = () => import("@/routes/system.machine-sessions")
const route325: RouteModuleLoader = () => import("@/routes/system.notifications")
const route323: RouteModuleLoader = () => import("@/routes/system.notifications.$notification")
const route324: RouteModuleLoader = () => import("@/routes/system.notifications.messages")
const route326: RouteModuleLoader = () => import("@/routes/system.notifications.unread-count")
const route327: RouteModuleLoader = () => import("@/routes/system.operation-controls")
const route328: RouteModuleLoader = () => import("@/routes/system.passkey-recoveries")
const route329: RouteModuleLoader = () => import("@/routes/system.permission-definitions")
const route333: RouteModuleLoader = () => import("@/routes/system.principals")
const route332: RouteModuleLoader = () => import("@/routes/system.principals.$principalId")
const route331: RouteModuleLoader = () =>
  import("@/routes/system.principals.$principalId.machine-credentials")
const route330: RouteModuleLoader = () =>
  import("@/routes/system.principals.$principalId.machine-credentials.$credentialId")
const route335: RouteModuleLoader = () => import("@/routes/system.roles")
const route334: RouteModuleLoader = () => import("@/routes/system.roles.$roleId")
const route336: RouteModuleLoader = () => import("@/routes/system.step-up-grants")
const route338: RouteModuleLoader = () => import("@/routes/talent.development")
const route337: RouteModuleLoader = () => import("@/routes/talent.development.$development")
const route340: RouteModuleLoader = () => import("@/routes/talent.meetings")
const route339: RouteModuleLoader = () => import("@/routes/talent.meetings.$meeting")
const route342: RouteModuleLoader = () => import("@/routes/talent.recognition")
const route341: RouteModuleLoader = () => import("@/routes/talent.recognition.$recognition")
const route344: RouteModuleLoader = () => import("@/routes/talent.recruitments.applications")
const route343: RouteModuleLoader = () =>
  import("@/routes/talent.recruitments.applications.$application.revisions.$revision.documents.$attachmentId")
const route345: RouteModuleLoader = () => import("@/routes/talent.recruitments.erasures")
const route346: RouteModuleLoader = () => import("@/routes/talent.recruitments.postings")
const route348: RouteModuleLoader = () => import("@/routes/talent.responses")
const route347: RouteModuleLoader = () => import("@/routes/talent.responses.$response")
const route350: RouteModuleLoader = () => import("@/routes/talent.reviews.cycles")
const route349: RouteModuleLoader = () => import("@/routes/talent.reviews.cycles.$cycle")
const route354: RouteModuleLoader = () => import("@/routes/talent.reviews.sheets")
const route353: RouteModuleLoader = () => import("@/routes/talent.reviews.sheets.$sheet")
const route351: RouteModuleLoader = () => import("@/routes/talent.reviews.sheets.$sheet.commands")
const route352: RouteModuleLoader = () => import("@/routes/talent.reviews.sheets.$sheet.history")
const route356: RouteModuleLoader = () => import("@/routes/talent.surveys")
const route355: RouteModuleLoader = () => import("@/routes/talent.surveys.$survey")
const route359: RouteModuleLoader = () => import("@/routes/work.plans.phases")
const route358: RouteModuleLoader = () => import("@/routes/work.plans.phases.$phase")
const route357: RouteModuleLoader = () => import("@/routes/work.plans.phases.$phase.impact")
const route361: RouteModuleLoader = () => import("@/routes/work.plans.reports")
const route360: RouteModuleLoader = () => import("@/routes/work.plans.reports.$report")
const route364: RouteModuleLoader = () => import("@/routes/work.projects")
const route362: RouteModuleLoader = () => import("@/routes/work.projects.$record")
const route363: RouteModuleLoader = () => import("@/routes/work.projects.handovers")
const route367: RouteModuleLoader = () => import("@/routes/work.routines.definitions")
const route366: RouteModuleLoader = () => import("@/routes/work.routines.definitions.$slug")
const route365: RouteModuleLoader = () =>
  import("@/routes/work.routines.definitions.$slug.replacement")
const route369: RouteModuleLoader = () => import("@/routes/work.routines.runs")
const route368: RouteModuleLoader = () => import("@/routes/work.routines.runs.$run")
const route381: RouteModuleLoader = () => import("@/routes/work.tasks")
const route380: RouteModuleLoader = () => import("@/routes/work.tasks.$task")
const route370: RouteModuleLoader = () => import("@/routes/work.tasks.$task.accept")
const route371: RouteModuleLoader = () => import("@/routes/work.tasks.$task.approve")
const route372: RouteModuleLoader = () => import("@/routes/work.tasks.$task.cancel")
const route373: RouteModuleLoader = () => import("@/routes/work.tasks.$task.evidence.$attachmentId")
const route376: RouteModuleLoader = () => import("@/routes/work.tasks.$task.handovers")
const route374: RouteModuleLoader = () => import("@/routes/work.tasks.$task.handovers.accept")
const route375: RouteModuleLoader = () => import("@/routes/work.tasks.$task.handovers.decline")
const route377: RouteModuleLoader = () => import("@/routes/work.tasks.$task.history")
const route378: RouteModuleLoader = () => import("@/routes/work.tasks.$task.results")
const route379: RouteModuleLoader = () => import("@/routes/work.tasks.$task.return")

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
  ["GET", "/attendance/shifts", route52],
  ["POST", "/attendance/shifts", route52],
  ["GET", "/attendance/totals", route53],
  ["GET", "/catalog/offerings", route55],
  ["POST", "/catalog/offerings", route55],
  ["DELETE", "/catalog/offerings/:offering", route54],
  ["GET", "/catalog/price-lists", route57],
  ["POST", "/catalog/price-lists", route57],
  ["DELETE", "/catalog/price-lists/:priceList", route56],
  ["GET", "/commerce/activities", route61],
  ["POST", "/commerce/activities", route61],
  ["GET", "/commerce/activities/counts", route59],
  ["GET", "/commerce/activities/summaries", route60],
  ["DELETE", "/commerce/activities/:activity", route58],
  ["GET", "/commerce/contracts", route63],
  ["POST", "/commerce/contracts", route63],
  ["GET", "/commerce/contracts/:contract/revisions/:revision/documents/:attachmentId", route62],
  ["GET", "/commerce/inventory/availability", route64],
  ["GET", "/commerce/inventory/dispatches", route65],
  ["POST", "/commerce/inventory/dispatches", route65],
  ["GET", "/commerce/inventory/items", route67],
  ["POST", "/commerce/inventory/items", route67],
  ["DELETE", "/commerce/inventory/items/:item", route66],
  ["GET", "/commerce/inventory/locations", route69],
  ["POST", "/commerce/inventory/locations", route69],
  ["DELETE", "/commerce/inventory/locations/:location", route68],
  ["GET", "/commerce/inventory/movements", route70],
  ["POST", "/commerce/inventory/movements", route70],
  ["GET", "/commerce/inventory/on-hand", route71],
  ["GET", "/commerce/inventory/stocktakes", route72],
  ["POST", "/commerce/inventory/stocktakes", route72],
  ["GET", "/commerce/inventory/valuation", route73],
  ["GET", "/commerce/opportunities", route80],
  ["POST", "/commerce/opportunities", route80],
  ["GET", "/commerce/opportunities/aggregate", route75],
  ["GET", "/commerce/opportunities/dashboard", route76],
  ["GET", "/commerce/opportunities/reports", route77],
  ["POST", "/commerce/opportunities/reports", route77],
  ["GET", "/commerce/opportunities/stages", route79],
  ["POST", "/commerce/opportunities/stages", route79],
  ["DELETE", "/commerce/opportunities/stages/:stage", route78],
  ["DELETE", "/commerce/opportunities/:opportunity", route74],
  ["GET", "/commerce/orders", route81],
  ["POST", "/commerce/orders", route81],
  ["GET", "/commerce/purchases", route82],
  ["POST", "/commerce/purchases", route82],
  ["GET", "/commerce/quotations", route83],
  ["POST", "/commerce/quotations", route83],
  ["GET", "/commerce/signatures", route85],
  ["POST", "/commerce/signatures", route85],
  ["GET", "/commerce/signatures/:signature/revisions/:revision/documents/:attachmentId", route84],
  ["GET", "/commerce/targets", route90],
  ["POST", "/commerce/targets", route90],
  ["GET", "/commerce/targets/snapshots", route89],
  ["POST", "/commerce/targets/snapshots", route89],
  ["DELETE", "/commerce/targets/snapshots/:snapshot", route88],
  ["DELETE", "/commerce/targets/:target", route87],
  ["GET", "/commerce/targets/:target/outlook", route86],
  ["GET", "/company/account-directory", route91],
  ["GET", "/company/account-employee-links", route92],
  ["POST", "/company/account-employee-links", route92],
  ["GET", "/company/application-requests", route101],
  ["POST", "/company/application-requests", route101],
  ["GET", "/company/application-requests/admin", route98],
  ["GET", "/company/application-requests/inbox", route99],
  ["GET", "/company/application-requests/me", route100],
  ["GET", "/company/application-requests/workflow-repairs", route102],
  ["GET", "/company/application-requests/:applicationRequest", route97],
  ["DELETE", "/company/application-requests/:applicationRequest", route97],
  ["POST", "/company/application-requests/:applicationRequest/approve", route93],
  ["POST", "/company/application-requests/:applicationRequest/reassign-workflow-step", route94],
  ["POST", "/company/application-requests/:applicationRequest/reject", route95],
  ["POST", "/company/application-requests/:applicationRequest/resubmit", route96],
  ["GET", "/company/application-templates", route105],
  ["POST", "/company/application-templates", route105],
  ["GET", "/company/application-templates/:code", route103],
  ["PUT", "/company/application-templates/:code", route103],
  ["DELETE", "/company/application-templates/:code", route103],
  ["GET", "/company/application-templates/:code/workflow", route104],
  ["PUT", "/company/application-templates/:code/workflow", route104],
  ["GET", "/company/approval-delegations", route107],
  ["POST", "/company/approval-delegations", route107],
  ["DELETE", "/company/approval-delegations/:approvalDelegation", route106],
  ["POST", "/company/audit-event-exports", route108],
  ["GET", "/company/audit-events", route110],
  ["GET", "/company/audit-events/:eventId", route109],
  ["POST", "/company/authority-resolutions", route111],
  ["POST", "/company/bootstrap", route112],
  ["GET", "/company/calendars", route115],
  ["POST", "/company/calendars", route115],
  ["GET", "/company/calendars/business-days", route114],
  ["DELETE", "/company/calendars/:calendar", route113],
  ["GET", "/company/capabilities", route116],
  ["GET", "/company/changes", route117],
  ["GET", "/company/current-profile", route118],
  ["GET", "/company/dashboard", route120],
  ["GET", "/company/dashboard/management", route119],
  ["GET", "/company/definitions", route121],
  ["POST", "/company/definitions", route121],
  ["GET", "/company/employee-directory", route123],
  ["GET", "/company/employee-directory/:code", route122],
  ["PUT", "/company/employee-directory/:code", route122],
  ["GET", "/company/employee-lifecycle/offboarding", route126],
  ["GET", "/company/employee-lifecycle/:code/events", route124],
  ["GET", "/company/employee-lifecycle/:code/state", route125],
  ["POST", "/company/employee-registrations", route127],
  ["GET", "/company/employees", route128],
  ["POST", "/company/employees", route128],
  ["GET", "/company/employment-start-corrections", route129],
  ["POST", "/company/employment-start-corrections", route129],
  ["GET", "/company/employments", route130],
  ["POST", "/company/employments", route130],
  ["POST", "/company/external-identity-imports", route131],
  ["GET", "/company/features", route132],
  ["GET", "/company/grade-assignment-history", route133],
  ["GET", "/company/inbox/counts", route134],
  ["GET", "/company/my-direct-reports", route135],
  ["GET", "/company/my-organization-units", route136],
  ["GET", "/company/my-profile", route137],
  ["PUT", "/company/my-profile", route137],
  ["GET", "/company/my-unit-access", route138],
  ["POST", "/company/notifications", route139],
  ["GET", "/company/officers", route140],
  ["POST", "/company/officers", route140],
  ["POST", "/company/organization-changes", route141],
  ["GET", "/company/organization-profile", route142],
  ["PUT", "/company/organization-profile", route142],
  ["GET", "/company/organization-snapshots", route143],
  ["GET", "/company/organization-tree", route144],
  ["GET", "/company/organization-units", route147],
  ["POST", "/company/organization-units", route147],
  ["GET", "/company/organization-units/:code", route146],
  ["PUT", "/company/organization-units/:code", route146],
  ["DELETE", "/company/organization-units/:code", route146],
  ["GET", "/company/organization-units/:code/members", route145],
  ["GET", "/company/people", route148],
  ["POST", "/company/people", route148],
  ["GET", "/company/person-external-accounts", route149],
  ["POST", "/company/person-external-accounts", route149],
  ["POST", "/company/personal-data-erasure-requests", route151],
  ["POST", "/company/personal-data-erasure-requests/:personalDataErasureRequest/execute", route150],
  ["GET", "/company/personnel-action-events", route152],
  ["POST", "/company/personnel-action-executions", route153],
  ["GET", "/company/personnel-action-requests", route154],
  ["POST", "/company/personnel-action-requests", route154],
  ["GET", "/company/personnel-actions", route155],
  ["GET", "/company/personnel-annotations", route156],
  ["GET", "/company/profile", route157],
  ["POST", "/company/profile", route157],
  ["GET", "/company/reporting-lines/:employeeCode", route158],
  ["GET", "/company/resource-history/:type/:resource", route159],
  ["GET", "/company/unit-roles", route160],
  ["GET", "/company/units", route165],
  ["POST", "/company/units", route165],
  ["GET", "/company/units/:unit", route164],
  ["PUT", "/company/units/:unit", route164],
  ["PUT", "/company/units/:unit/members/:account", route161],
  ["DELETE", "/company/units/:unit/members/:account", route161],
  ["PUT", "/company/units/:unit/privacy", route162],
  ["PUT", "/company/units/:unit/roles/:role", route163],
  ["DELETE", "/company/units/:unit/roles/:role", route163],
  ["GET", "/compliance/incident-deadlines", route166],
  ["GET", "/compliance/incidents", route172],
  ["POST", "/compliance/incidents", route172],
  ["GET", "/compliance/incidents/:incident", route171],
  ["GET", "/compliance/incidents/:incident/entries", route167],
  ["POST", "/compliance/incidents/:incident/entries", route167],
  ["POST", "/compliance/incidents/:incident/judgments", route168],
  ["POST", "/compliance/incidents/:incident/reminders", route169],
  ["POST", "/compliance/incidents/:incident/reports", route170],
  ["GET", "/compliance/privacy-notices", route173],
  ["POST", "/compliance/privacy-notices", route173],
  ["GET", "/compliance/privacy-provisions", route174],
  ["POST", "/compliance/privacy-provisions", route174],
  ["GET", "/compliance/privacy-requests", route179],
  ["POST", "/compliance/privacy-requests", route179],
  ["GET", "/compliance/privacy-requests/:privacyRequest/actions", route175],
  ["POST", "/compliance/privacy-requests/:privacyRequest/actions", route175],
  ["POST", "/compliance/privacy-requests/:privacyRequest/disclosures", route176],
  ["POST", "/compliance/privacy-requests/:privacyRequest/erasures", route177],
  ["GET", "/compliance/privacy-requests/:privacyRequest/verifications", route178],
  ["POST", "/compliance/privacy-requests/:privacyRequest/verifications", route178],
  ["GET", "/compliance/whistleblowing-access-events", route180],
  ["GET", "/compliance/whistleblowing-designations", route181],
  ["POST", "/compliance/whistleblowing-designations", route181],
  ["POST", "/compliance/whistleblowing-entries", route182],
  ["GET", "/compliance/whistleblowing-exclusions", route183],
  ["POST", "/compliance/whistleblowing-exclusions", route183],
  ["POST", "/compliance/whistleblowing-follow-ups", route184],
  ["GET", "/compliance/whistleblowing-handlers", route185],
  ["GET", "/compliance/whistleblowing-notices", route186],
  ["POST", "/compliance/whistleblowing-notices", route186],
  ["GET", "/compliance/whistleblowing-report-contents", route187],
  ["POST", "/compliance/whistleblowing-report-revisions", route188],
  ["GET", "/compliance/whistleblowing-reports", route189],
  ["POST", "/compliance/whistleblowing-submissions", route190],
  ["GET", "/compliance/whistleblowing-summaries", route191],
  ["GET", "/external/affiliations", route197],
  ["POST", "/external/affiliations", route197],
  ["DELETE", "/external/affiliations/:affiliation", route196],
  ["GET", "/external/affiliations/:affiliation/notes", route193],
  ["POST", "/external/affiliations/:affiliation/notes", route193],
  ["DELETE", "/external/affiliations/:affiliation/notes/:note", route192],
  ["GET", "/external/affiliations/:affiliation/roles", route195],
  ["POST", "/external/affiliations/:affiliation/roles", route195],
  ["DELETE", "/external/affiliations/:affiliation/roles/:role", route194],
  ["GET", "/external/bank-accounts", route199],
  ["POST", "/external/bank-accounts", route199],
  ["DELETE", "/external/bank-accounts/:bankAccount", route198],
  ["GET", "/external/contacts", route201],
  ["POST", "/external/contacts", route201],
  ["DELETE", "/external/contacts/:contact", route200],
  ["GET", "/external/counterparties", route203],
  ["POST", "/external/counterparties", route203],
  ["DELETE", "/external/counterparties/:counterparty", route202],
  ["GET", "/external/credit-limits", route205],
  ["POST", "/external/credit-limits", route205],
  ["GET", "/external/credit-limits/effective", route204],
  ["GET", "/external/organizations", route215],
  ["POST", "/external/organizations", route215],
  ["POST", "/external/organizations/registrations", route212],
  ["GET", "/external/organizations/relations", route214],
  ["POST", "/external/organizations/relations", route214],
  ["DELETE", "/external/organizations/relations/:relation", route213],
  ["DELETE", "/external/organizations/:organization", route211],
  ["GET", "/external/organizations/:organization/chart", route206],
  ["GET", "/external/organizations/:organization/departments", route208],
  ["POST", "/external/organizations/:organization/departments", route208],
  ["DELETE", "/external/organizations/:organization/departments/:department", route207],
  ["GET", "/external/organizations/:organization/notes", route210],
  ["POST", "/external/organizations/:organization/notes", route210],
  ["DELETE", "/external/organizations/:organization/notes/:note", route209],
  ["GET", "/external/people", route220],
  ["POST", "/external/people", route220],
  ["POST", "/external/people/registrations", route219],
  ["DELETE", "/external/people/:person", route218],
  ["GET", "/external/people/:person/notes", route217],
  ["POST", "/external/people/:person/notes", route217],
  ["DELETE", "/external/people/:person/notes/:note", route216],
  ["GET", "/external/screenings", route222],
  ["POST", "/external/screenings", route222],
  ["DELETE", "/external/screenings/:screening", route221],
  ["GET", "/goal/objectives", route228],
  ["POST", "/goal/objectives", route228],
  ["GET", "/goal/objectives/indicators", route225],
  ["POST", "/goal/objectives/indicators", route225],
  ["DELETE", "/goal/objectives/indicators/:indicator", route224],
  ["GET", "/goal/objectives/measurements", route227],
  ["POST", "/goal/objectives/measurements", route227],
  ["DELETE", "/goal/objectives/measurements/:measurement", route226],
  ["DELETE", "/goal/objectives/:objective", route223],
  ["GET", "/governance/meetings", route233],
  ["POST", "/governance/meetings", route233],
  ["GET", "/governance/meetings/:meeting", route232],
  ["POST", "/governance/meetings/:meeting/minutes", route229],
  ["POST", "/governance/meetings/:meeting/resolutions", route230],
  ["POST", "/governance/meetings/:meeting/signatures", route231],
  ["GET", "/governance/regulations", route238],
  ["POST", "/governance/regulations", route238],
  ["GET", "/governance/regulations/effective", route237],
  ["GET", "/governance/regulations/:regulation/acknowledgments", route234],
  ["POST", "/governance/regulations/:regulation/acknowledgments", route234],
  ["GET", "/governance/regulations/:regulation/events", route235],
  ["POST", "/governance/regulations/:regulation/events", route235],
  [
    "GET",
    "/governance/regulations/:regulation/revisions/:revision/documents/:attachmentId",
    route236,
  ],
  ["GET", "/governance/resolution-articles", route239],
  ["POST", "/governance/resolution-articles", route239],
  ["GET", "/governance/resolution-inspections", route240],
  ["POST", "/governance/resolution-inspections", route240],
  ["GET", "/governance/shareholder-classes", route241],
  ["POST", "/governance/shareholder-classes", route241],
  ["GET", "/governance/shareholder-inspections", route242],
  ["POST", "/governance/shareholder-inspections", route242],
  ["GET", "/governance/shareholder-movements", route243],
  ["POST", "/governance/shareholder-movements", route243],
  ["GET", "/governance/shareholder-register", route244],
  ["GET", "/governance/shareholders", route247],
  ["POST", "/governance/shareholders", route247],
  ["GET", "/governance/shareholders/:shareholder", route246],
  ["POST", "/governance/shareholders/:shareholder/links", route245],
  ["GET", "/governance/written-resolutions", route250],
  ["POST", "/governance/written-resolutions", route250],
  ["GET", "/governance/written-resolutions/:writtenResolution", route249],
  ["POST", "/governance/written-resolutions/:writtenResolution/consents", route248],
  ["GET", "/knowledge/announcements", route254],
  ["POST", "/knowledge/announcements", route254],
  ["DELETE", "/knowledge/announcements/:announcement", route253],
  ["GET", "/knowledge/announcements/:announcement/acknowledgments", route251],
  ["POST", "/knowledge/announcements/:announcement/acknowledgments", route251],
  ["POST", "/knowledge/announcements/:announcement/reminders", route252],
  ["GET", "/knowledge/documents", route256],
  ["POST", "/knowledge/documents", route256],
  ["DELETE", "/knowledge/documents/:document", route255],
  ["GET", "/knowledge/files", route260],
  ["POST", "/knowledge/files", route260],
  ["DELETE", "/knowledge/files/:file", route259],
  ["PUT", "/knowledge/files/:file/links/:type/:record", route257],
  ["DELETE", "/knowledge/files/:file/links/:type/:record", route257],
  ["GET", "/knowledge/files/:file/revisions/:revision/attachments/:attachmentId", route258],
  ["GET", "/marketing/campaigns", route266],
  ["POST", "/marketing/campaigns", route266],
  ["GET", "/marketing/campaigns/members", route264],
  ["POST", "/marketing/campaigns/members", route264],
  ["POST", "/marketing/campaigns/members/additions", route263],
  ["GET", "/marketing/campaigns/summaries", route265],
  ["DELETE", "/marketing/campaigns/:campaign", route262],
  ["DELETE", "/marketing/campaigns/:campaign/members/:type/:record", route261],
  ["GET", "/marketing/leads", route269],
  ["POST", "/marketing/leads", route269],
  ["DELETE", "/marketing/leads/:lead", route268],
  ["POST", "/marketing/leads/:lead/conversion", route267],
  ["GET", "/safety/accidents", route271],
  ["POST", "/safety/accidents", route271],
  ["GET", "/safety/accidents/reports", route270],
  ["POST", "/safety/accidents/reports", route270],
  ["GET", "/safety/committees", route273],
  ["POST", "/safety/committees", route273],
  ["GET", "/safety/committees/meetings", route272],
  ["POST", "/safety/committees/meetings", route272],
  ["GET", "/safety/driving/activities", route274],
  ["POST", "/safety/driving/activities", route274],
  ["GET", "/safety/driving/alcohol-checks", route275],
  ["POST", "/safety/driving/alcohol-checks", route275],
  ["GET", "/safety/driving/detectors", route276],
  ["POST", "/safety/driving/detectors", route276],
  ["GET", "/safety/driving/logs", route277],
  ["POST", "/safety/driving/logs", route277],
  ["GET", "/safety/driving/maintenances", route278],
  ["POST", "/safety/driving/maintenances", route278],
  ["GET", "/safety/driving/managers", route279],
  ["POST", "/safety/driving/managers", route279],
  ["GET", "/safety/health/access-events", route280],
  ["GET", "/safety/health/designations", route281],
  ["POST", "/safety/health/designations", route281],
  ["GET", "/safety/health/records", route283],
  ["POST", "/safety/health/records", route283],
  ["GET", "/safety/health/records/:record", route282],
  ["GET", "/support/feedback", route289],
  ["POST", "/support/feedback", route289],
  ["GET", "/support/feedback/labels", route288],
  ["POST", "/support/feedback/labels", route288],
  ["DELETE", "/support/feedback/labels/:label", route287],
  ["DELETE", "/support/feedback/:feedback", route286],
  ["POST", "/support/feedback/:feedback/changes", route284],
  ["GET", "/support/feedback/:feedback/replies", route285],
  ["POST", "/support/feedback/:feedback/replies", route285],
  ["GET", "/support/inquiries", route296],
  ["POST", "/support/inquiries", route296],
  ["GET", "/support/inquiries/assignees", route294],
  ["GET", "/support/inquiries/disclosure", route295],
  ["GET", "/support/inquiries/:inquiry/entries", route290],
  ["POST", "/support/inquiries/:inquiry/entries", route290],
  ["POST", "/support/inquiries/:inquiry/erasure", route291],
  ["GET", "/support/inquiries/:inquiry/harassment", route292],
  ["POST", "/support/inquiries/:inquiry/harassment", route292],
  ["GET", "/support/inquiries/:inquiry/links", route293],
  ["POST", "/support/inquiries/:inquiry/links", route293],
  ["GET", "/system/accounts", route304],
  ["POST", "/system/accounts", route304],
  ["GET", "/system/accounts/:accountId", route303],
  ["PATCH", "/system/accounts/:accountId", route303],
  ["GET", "/system/accounts/:accountId/identities", route298],
  ["POST", "/system/accounts/:accountId/identities", route298],
  ["GET", "/system/accounts/:accountId/identities/:identityId", route297],
  ["DELETE", "/system/accounts/:accountId/identities/:identityId", route297],
  ["POST", "/system/accounts/:accountId/passkey-enrollments", route299],
  ["PATCH", "/system/accounts/:accountId/password-credentials", route300],
  ["GET", "/system/accounts/:accountId/role-bindings", route302],
  ["POST", "/system/accounts/:accountId/role-bindings", route302],
  ["DELETE", "/system/accounts/:accountId/role-bindings/:bindingId", route301],
  ["GET", "/system/applications", route307],
  ["POST", "/system/applications", route307],
  ["PATCH", "/system/applications/:application", route306],
  ["GET", "/system/applications/:application/access", route305],
  ["POST", "/system/attachments", route312],
  ["POST", "/system/attachments/purge-unlinked", route311],
  ["GET", "/system/attachments/:attachmentId", route310],
  ["GET", "/system/attachments/:attachmentId/preservations", route309],
  ["POST", "/system/attachments/:attachmentId/preservations", route309],
  ["POST", "/system/attachments/:attachmentId/preservations/:preservationId/release", route308],
  ["GET", "/system/audit-disclosure-policies", route313],
  ["POST", "/system/audit-disclosure-policies", route313],
  ["GET", "/system/audit-events", route315],
  ["GET", "/system/audit-events/:eventId", route314],
  ["POST", "/system/auth/password/reset", route316],
  ["PATCH", "/system/auth/password/reset", route316],
  ["GET", "/system/batch-jobs", route317],
  ["POST", "/system/bootstrap", route318],
  ["GET", "/system/connectors", route320],
  ["POST", "/system/connectors", route320],
  ["PATCH", "/system/connectors/:connectorId", route319],
  ["GET", "/system/health", route321],
  ["POST", "/system/machine-sessions", route322],
  ["GET", "/system/notifications", route325],
  ["POST", "/system/notifications", route325],
  ["PATCH", "/system/notifications", route325],
  ["GET", "/system/notifications/messages", route324],
  ["POST", "/system/notifications/messages", route324],
  ["GET", "/system/notifications/unread-count", route326],
  ["GET", "/system/notifications/:notification", route323],
  ["PATCH", "/system/notifications/:notification", route323],
  ["DELETE", "/system/notifications/:notification", route323],
  ["GET", "/system/operation-controls", route327],
  ["POST", "/system/passkey-recoveries", route328],
  ["GET", "/system/permission-definitions", route329],
  ["GET", "/system/principals", route333],
  ["POST", "/system/principals", route333],
  ["GET", "/system/principals/:principalId", route332],
  ["PATCH", "/system/principals/:principalId", route332],
  ["GET", "/system/principals/:principalId/machine-credentials", route331],
  ["POST", "/system/principals/:principalId/machine-credentials", route331],
  ["DELETE", "/system/principals/:principalId/machine-credentials/:credentialId", route330],
  ["GET", "/system/roles", route335],
  ["POST", "/system/roles", route335],
  ["GET", "/system/roles/:roleId", route334],
  ["PATCH", "/system/roles/:roleId", route334],
  ["DELETE", "/system/roles/:roleId", route334],
  ["POST", "/system/step-up-grants", route336],
  ["GET", "/talent/development", route338],
  ["POST", "/talent/development", route338],
  ["DELETE", "/talent/development/:development", route337],
  ["GET", "/talent/meetings", route340],
  ["POST", "/talent/meetings", route340],
  ["DELETE", "/talent/meetings/:meeting", route339],
  ["GET", "/talent/recognition", route342],
  ["POST", "/talent/recognition", route342],
  ["DELETE", "/talent/recognition/:recognition", route341],
  ["GET", "/talent/recruitments/applications", route344],
  ["POST", "/talent/recruitments/applications", route344],
  [
    "GET",
    "/talent/recruitments/applications/:application/revisions/:revision/documents/:attachmentId",
    route343,
  ],
  ["GET", "/talent/recruitments/erasures", route345],
  ["POST", "/talent/recruitments/erasures", route345],
  ["GET", "/talent/recruitments/postings", route346],
  ["POST", "/talent/recruitments/postings", route346],
  ["GET", "/talent/responses", route348],
  ["POST", "/talent/responses", route348],
  ["DELETE", "/talent/responses/:response", route347],
  ["GET", "/talent/reviews/cycles", route350],
  ["POST", "/talent/reviews/cycles", route350],
  ["GET", "/talent/reviews/cycles/:cycle", route349],
  ["GET", "/talent/reviews/sheets", route354],
  ["POST", "/talent/reviews/sheets", route354],
  ["GET", "/talent/reviews/sheets/:sheet", route353],
  ["POST", "/talent/reviews/sheets/:sheet/commands", route351],
  ["GET", "/talent/reviews/sheets/:sheet/history", route352],
  ["GET", "/talent/surveys", route356],
  ["POST", "/talent/surveys", route356],
  ["DELETE", "/talent/surveys/:survey", route355],
  ["GET", "/work/plans/phases", route359],
  ["POST", "/work/plans/phases", route359],
  ["DELETE", "/work/plans/phases/:phase", route358],
  ["GET", "/work/plans/phases/:phase/impact", route357],
  ["GET", "/work/plans/reports", route361],
  ["POST", "/work/plans/reports", route361],
  ["DELETE", "/work/plans/reports/:report", route360],
  ["GET", "/work/projects", route364],
  ["POST", "/work/projects", route364],
  ["POST", "/work/projects/handovers", route363],
  ["DELETE", "/work/projects/:record", route362],
  ["GET", "/work/routines/definitions", route367],
  ["POST", "/work/routines/definitions", route367],
  ["DELETE", "/work/routines/definitions/:slug", route366],
  ["POST", "/work/routines/definitions/:slug/replacement", route365],
  ["GET", "/work/routines/runs", route369],
  ["POST", "/work/routines/runs", route369],
  ["DELETE", "/work/routines/runs/:run", route368],
  ["GET", "/work/tasks", route381],
  ["POST", "/work/tasks", route381],
  ["GET", "/work/tasks/:task", route380],
  ["DELETE", "/work/tasks/:task", route380],
  ["POST", "/work/tasks/:task/accept", route370],
  ["POST", "/work/tasks/:task/approve", route371],
  ["POST", "/work/tasks/:task/cancel", route372],
  ["GET", "/work/tasks/:task/evidence/:attachmentId", route373],
  ["POST", "/work/tasks/:task/handovers", route376],
  ["POST", "/work/tasks/:task/handovers/accept", route374],
  ["POST", "/work/tasks/:task/handovers/decline", route375],
  ["GET", "/work/tasks/:task/history", route377],
  ["POST", "/work/tasks/:task/results", route378],
  ["POST", "/work/tasks/:task/return", route379],
]

export function createRuntimeApp() {
  const app = createAppBase()
  for (const [method, path, load] of ROUTES) {
    app.on(method, path, lazyRouteHandlers(load, method, path))
  }
  return app
}
