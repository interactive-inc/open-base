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
const route24: RouteModuleLoader = () => import("@/routes/accounting.revenue-schedules")
const route23: RouteModuleLoader = () => import("@/routes/accounting.revenue-schedules.totals")
const route25: RouteModuleLoader = () => import("@/routes/accounting.taxes.calculations")
const route26: RouteModuleLoader = () => import("@/routes/accounting.taxes.deductions")
const route27: RouteModuleLoader = () => import("@/routes/accounting.taxes.profiles")
const route28: RouteModuleLoader = () => import("@/routes/accounting.taxes.rules")
const route33: RouteModuleLoader = () => import("@/routes/app.collections")
const route29: RouteModuleLoader = () => import("@/routes/app.collections.exceptions")
const route30: RouteModuleLoader = () => import("@/routes/app.collections.grants")
const route31: RouteModuleLoader = () => import("@/routes/app.collections.inspect")
const route32: RouteModuleLoader = () => import("@/routes/app.collections.search")
const route35: RouteModuleLoader = () => import("@/routes/asset.bookings")
const route34: RouteModuleLoader = () => import("@/routes/asset.bookings.$booking")
const route37: RouteModuleLoader = () => import("@/routes/asset.equipment")
const route36: RouteModuleLoader = () => import("@/routes/asset.equipment.$equipment")
const route41: RouteModuleLoader = () => import("@/routes/asset.licenses")
const route38: RouteModuleLoader = () => import("@/routes/asset.licenses.$license")
const route40: RouteModuleLoader = () => import("@/routes/asset.licenses.assignments")
const route39: RouteModuleLoader = () => import("@/routes/asset.licenses.assignments.$assignment")
const route43: RouteModuleLoader = () => import("@/routes/asset.vehicles")
const route42: RouteModuleLoader = () => import("@/routes/asset.vehicles.$vehicle")
const route45: RouteModuleLoader = () => import("@/routes/attendance.leave")
const route44: RouteModuleLoader = () => import("@/routes/attendance.leave.grants")
const route46: RouteModuleLoader = () => import("@/routes/attendance.schedules")
const route48: RouteModuleLoader = () => import("@/routes/attendance.shifts")
const route47: RouteModuleLoader = () => import("@/routes/attendance.shifts.notices")
const route49: RouteModuleLoader = () => import("@/routes/attendance.totals")
const route51: RouteModuleLoader = () => import("@/routes/catalog.offerings")
const route50: RouteModuleLoader = () => import("@/routes/catalog.offerings.$offering")
const route53: RouteModuleLoader = () => import("@/routes/catalog.price-lists")
const route52: RouteModuleLoader = () => import("@/routes/catalog.price-lists.$priceList")
const route57: RouteModuleLoader = () => import("@/routes/commerce.activities")
const route54: RouteModuleLoader = () => import("@/routes/commerce.activities.$activity")
const route55: RouteModuleLoader = () => import("@/routes/commerce.activities.counts")
const route56: RouteModuleLoader = () => import("@/routes/commerce.activities.summaries")
const route59: RouteModuleLoader = () => import("@/routes/commerce.contracts")
const route58: RouteModuleLoader = () =>
  import("@/routes/commerce.contracts.$contract.revisions.$revision.documents.$attachmentId")
const route60: RouteModuleLoader = () => import("@/routes/commerce.inventory.availability")
const route61: RouteModuleLoader = () => import("@/routes/commerce.inventory.dispatches")
const route63: RouteModuleLoader = () => import("@/routes/commerce.inventory.items")
const route62: RouteModuleLoader = () => import("@/routes/commerce.inventory.items.$item")
const route65: RouteModuleLoader = () => import("@/routes/commerce.inventory.locations")
const route64: RouteModuleLoader = () => import("@/routes/commerce.inventory.locations.$location")
const route66: RouteModuleLoader = () => import("@/routes/commerce.inventory.movements")
const route67: RouteModuleLoader = () => import("@/routes/commerce.inventory.on-hand")
const route68: RouteModuleLoader = () => import("@/routes/commerce.inventory.stocktakes")
const route69: RouteModuleLoader = () => import("@/routes/commerce.inventory.valuation")
const route76: RouteModuleLoader = () => import("@/routes/commerce.opportunities")
const route70: RouteModuleLoader = () => import("@/routes/commerce.opportunities.$opportunity")
const route71: RouteModuleLoader = () => import("@/routes/commerce.opportunities.aggregate")
const route72: RouteModuleLoader = () => import("@/routes/commerce.opportunities.dashboard")
const route73: RouteModuleLoader = () => import("@/routes/commerce.opportunities.reports")
const route75: RouteModuleLoader = () => import("@/routes/commerce.opportunities.stages")
const route74: RouteModuleLoader = () => import("@/routes/commerce.opportunities.stages.$stage")
const route77: RouteModuleLoader = () => import("@/routes/commerce.orders")
const route78: RouteModuleLoader = () => import("@/routes/commerce.purchases")
const route79: RouteModuleLoader = () => import("@/routes/commerce.quotations")
const route81: RouteModuleLoader = () => import("@/routes/commerce.signatures")
const route80: RouteModuleLoader = () =>
  import("@/routes/commerce.signatures.$signature.revisions.$revision.documents.$attachmentId")
const route86: RouteModuleLoader = () => import("@/routes/commerce.targets")
const route83: RouteModuleLoader = () => import("@/routes/commerce.targets.$target")
const route82: RouteModuleLoader = () => import("@/routes/commerce.targets.$target.outlook")
const route85: RouteModuleLoader = () => import("@/routes/commerce.targets.snapshots")
const route84: RouteModuleLoader = () => import("@/routes/commerce.targets.snapshots.$snapshot")
const route87: RouteModuleLoader = () => import("@/routes/company.account-directory")
const route88: RouteModuleLoader = () => import("@/routes/company.account-employee-links")
const route97: RouteModuleLoader = () => import("@/routes/company.application-requests")
const route93: RouteModuleLoader = () =>
  import("@/routes/company.application-requests.$applicationRequest")
const route89: RouteModuleLoader = () =>
  import("@/routes/company.application-requests.$applicationRequest.approve")
const route90: RouteModuleLoader = () =>
  import("@/routes/company.application-requests.$applicationRequest.reassign-workflow-step")
const route91: RouteModuleLoader = () =>
  import("@/routes/company.application-requests.$applicationRequest.reject")
const route92: RouteModuleLoader = () =>
  import("@/routes/company.application-requests.$applicationRequest.resubmit")
const route94: RouteModuleLoader = () => import("@/routes/company.application-requests.admin")
const route95: RouteModuleLoader = () => import("@/routes/company.application-requests.inbox")
const route96: RouteModuleLoader = () => import("@/routes/company.application-requests.me")
const route98: RouteModuleLoader = () =>
  import("@/routes/company.application-requests.workflow-repairs")
const route101: RouteModuleLoader = () => import("@/routes/company.application-templates")
const route99: RouteModuleLoader = () => import("@/routes/company.application-templates.$code")
const route100: RouteModuleLoader = () =>
  import("@/routes/company.application-templates.$code.workflow")
const route103: RouteModuleLoader = () => import("@/routes/company.approval-delegations")
const route102: RouteModuleLoader = () =>
  import("@/routes/company.approval-delegations.$approvalDelegation")
const route104: RouteModuleLoader = () => import("@/routes/company.audit-event-exports")
const route106: RouteModuleLoader = () => import("@/routes/company.audit-events")
const route105: RouteModuleLoader = () => import("@/routes/company.audit-events.$eventId")
const route107: RouteModuleLoader = () => import("@/routes/company.authority-resolutions")
const route108: RouteModuleLoader = () => import("@/routes/company.bootstrap")
const route111: RouteModuleLoader = () => import("@/routes/company.calendars")
const route109: RouteModuleLoader = () => import("@/routes/company.calendars.$calendar")
const route110: RouteModuleLoader = () => import("@/routes/company.calendars.business-days")
const route112: RouteModuleLoader = () => import("@/routes/company.capabilities")
const route113: RouteModuleLoader = () => import("@/routes/company.changes")
const route114: RouteModuleLoader = () => import("@/routes/company.current-profile")
const route116: RouteModuleLoader = () => import("@/routes/company.dashboard")
const route115: RouteModuleLoader = () => import("@/routes/company.dashboard.management")
const route117: RouteModuleLoader = () => import("@/routes/company.definitions")
const route119: RouteModuleLoader = () => import("@/routes/company.employee-directory")
const route118: RouteModuleLoader = () => import("@/routes/company.employee-directory.$code")
const route120: RouteModuleLoader = () => import("@/routes/company.employee-lifecycle.$code.events")
const route121: RouteModuleLoader = () => import("@/routes/company.employee-lifecycle.$code.state")
const route122: RouteModuleLoader = () => import("@/routes/company.employee-lifecycle.offboarding")
const route123: RouteModuleLoader = () => import("@/routes/company.employee-registrations")
const route124: RouteModuleLoader = () => import("@/routes/company.employees")
const route125: RouteModuleLoader = () => import("@/routes/company.employment-start-corrections")
const route126: RouteModuleLoader = () => import("@/routes/company.employments")
const route127: RouteModuleLoader = () => import("@/routes/company.external-identity-imports")
const route128: RouteModuleLoader = () => import("@/routes/company.features")
const route129: RouteModuleLoader = () => import("@/routes/company.grade-assignment-history")
const route130: RouteModuleLoader = () => import("@/routes/company.inbox.counts")
const route131: RouteModuleLoader = () => import("@/routes/company.my-direct-reports")
const route132: RouteModuleLoader = () => import("@/routes/company.my-organization-units")
const route133: RouteModuleLoader = () => import("@/routes/company.my-profile")
const route134: RouteModuleLoader = () => import("@/routes/company.my-unit-access")
const route135: RouteModuleLoader = () => import("@/routes/company.notifications")
const route136: RouteModuleLoader = () => import("@/routes/company.officers")
const route137: RouteModuleLoader = () => import("@/routes/company.organization-changes")
const route138: RouteModuleLoader = () => import("@/routes/company.organization-profile")
const route139: RouteModuleLoader = () => import("@/routes/company.organization-snapshots")
const route140: RouteModuleLoader = () => import("@/routes/company.organization-tree")
const route143: RouteModuleLoader = () => import("@/routes/company.organization-units")
const route142: RouteModuleLoader = () => import("@/routes/company.organization-units.$code")
const route141: RouteModuleLoader = () =>
  import("@/routes/company.organization-units.$code.members")
const route144: RouteModuleLoader = () => import("@/routes/company.people")
const route145: RouteModuleLoader = () => import("@/routes/company.person-external-accounts")
const route147: RouteModuleLoader = () => import("@/routes/company.personal-data-erasure-requests")
const route146: RouteModuleLoader = () =>
  import("@/routes/company.personal-data-erasure-requests.$personalDataErasureRequest.execute")
const route148: RouteModuleLoader = () => import("@/routes/company.personnel-action-events")
const route149: RouteModuleLoader = () => import("@/routes/company.personnel-action-executions")
const route150: RouteModuleLoader = () => import("@/routes/company.personnel-action-requests")
const route151: RouteModuleLoader = () => import("@/routes/company.personnel-actions")
const route152: RouteModuleLoader = () => import("@/routes/company.personnel-annotations")
const route153: RouteModuleLoader = () => import("@/routes/company.profile")
const route154: RouteModuleLoader = () => import("@/routes/company.reporting-lines.$employeeCode")
const route155: RouteModuleLoader = () =>
  import("@/routes/company.resource-history.$type.$resource")
const route156: RouteModuleLoader = () => import("@/routes/company.unit-roles")
const route161: RouteModuleLoader = () => import("@/routes/company.units")
const route160: RouteModuleLoader = () => import("@/routes/company.units.$unit")
const route157: RouteModuleLoader = () => import("@/routes/company.units.$unit.members.$account")
const route158: RouteModuleLoader = () => import("@/routes/company.units.$unit.privacy")
const route159: RouteModuleLoader = () => import("@/routes/company.units.$unit.roles.$role")
const route162: RouteModuleLoader = () => import("@/routes/compliance.incident-deadlines")
const route168: RouteModuleLoader = () => import("@/routes/compliance.incidents")
const route167: RouteModuleLoader = () => import("@/routes/compliance.incidents.$incident")
const route163: RouteModuleLoader = () => import("@/routes/compliance.incidents.$incident.entries")
const route164: RouteModuleLoader = () =>
  import("@/routes/compliance.incidents.$incident.judgments")
const route165: RouteModuleLoader = () =>
  import("@/routes/compliance.incidents.$incident.reminders")
const route166: RouteModuleLoader = () => import("@/routes/compliance.incidents.$incident.reports")
const route169: RouteModuleLoader = () => import("@/routes/compliance.privacy-notices")
const route170: RouteModuleLoader = () => import("@/routes/compliance.privacy-provisions")
const route176: RouteModuleLoader = () => import("@/routes/compliance.privacy-requests")
const route171: RouteModuleLoader = () =>
  import("@/routes/compliance.privacy-requests.$privacyRequest.actions")
const route172: RouteModuleLoader = () =>
  import("@/routes/compliance.privacy-requests.$privacyRequest.disclosures")
const route173: RouteModuleLoader = () =>
  import("@/routes/compliance.privacy-requests.$privacyRequest.erasures")
const route174: RouteModuleLoader = () =>
  import("@/routes/compliance.privacy-requests.$privacyRequest.health-erasures")
const route175: RouteModuleLoader = () =>
  import("@/routes/compliance.privacy-requests.$privacyRequest.verifications")
const route177: RouteModuleLoader = () => import("@/routes/compliance.whistleblowing-access-events")
const route178: RouteModuleLoader = () => import("@/routes/compliance.whistleblowing-designations")
const route179: RouteModuleLoader = () => import("@/routes/compliance.whistleblowing-entries")
const route180: RouteModuleLoader = () => import("@/routes/compliance.whistleblowing-exclusions")
const route181: RouteModuleLoader = () => import("@/routes/compliance.whistleblowing-follow-ups")
const route182: RouteModuleLoader = () => import("@/routes/compliance.whistleblowing-handlers")
const route183: RouteModuleLoader = () => import("@/routes/compliance.whistleblowing-notices")
const route184: RouteModuleLoader = () =>
  import("@/routes/compliance.whistleblowing-report-contents")
const route185: RouteModuleLoader = () =>
  import("@/routes/compliance.whistleblowing-report-revisions")
const route186: RouteModuleLoader = () => import("@/routes/compliance.whistleblowing-reports")
const route187: RouteModuleLoader = () => import("@/routes/compliance.whistleblowing-submissions")
const route188: RouteModuleLoader = () => import("@/routes/compliance.whistleblowing-summaries")
const route194: RouteModuleLoader = () => import("@/routes/external.affiliations")
const route193: RouteModuleLoader = () => import("@/routes/external.affiliations.$affiliation")
const route190: RouteModuleLoader = () =>
  import("@/routes/external.affiliations.$affiliation.notes")
const route189: RouteModuleLoader = () =>
  import("@/routes/external.affiliations.$affiliation.notes.$note")
const route192: RouteModuleLoader = () =>
  import("@/routes/external.affiliations.$affiliation.roles")
const route191: RouteModuleLoader = () =>
  import("@/routes/external.affiliations.$affiliation.roles.$role")
const route196: RouteModuleLoader = () => import("@/routes/external.bank-accounts")
const route195: RouteModuleLoader = () => import("@/routes/external.bank-accounts.$bankAccount")
const route198: RouteModuleLoader = () => import("@/routes/external.contacts")
const route197: RouteModuleLoader = () => import("@/routes/external.contacts.$contact")
const route200: RouteModuleLoader = () => import("@/routes/external.counterparties")
const route199: RouteModuleLoader = () => import("@/routes/external.counterparties.$counterparty")
const route202: RouteModuleLoader = () => import("@/routes/external.credit-limits")
const route201: RouteModuleLoader = () => import("@/routes/external.credit-limits.effective")
const route212: RouteModuleLoader = () => import("@/routes/external.organizations")
const route208: RouteModuleLoader = () => import("@/routes/external.organizations.$organization")
const route203: RouteModuleLoader = () =>
  import("@/routes/external.organizations.$organization.chart")
const route205: RouteModuleLoader = () =>
  import("@/routes/external.organizations.$organization.departments")
const route204: RouteModuleLoader = () =>
  import("@/routes/external.organizations.$organization.departments.$department")
const route207: RouteModuleLoader = () =>
  import("@/routes/external.organizations.$organization.notes")
const route206: RouteModuleLoader = () =>
  import("@/routes/external.organizations.$organization.notes.$note")
const route209: RouteModuleLoader = () => import("@/routes/external.organizations.registrations")
const route211: RouteModuleLoader = () => import("@/routes/external.organizations.relations")
const route210: RouteModuleLoader = () =>
  import("@/routes/external.organizations.relations.$relation")
const route217: RouteModuleLoader = () => import("@/routes/external.people")
const route215: RouteModuleLoader = () => import("@/routes/external.people.$person")
const route214: RouteModuleLoader = () => import("@/routes/external.people.$person.notes")
const route213: RouteModuleLoader = () => import("@/routes/external.people.$person.notes.$note")
const route216: RouteModuleLoader = () => import("@/routes/external.people.registrations")
const route219: RouteModuleLoader = () => import("@/routes/external.screenings")
const route218: RouteModuleLoader = () => import("@/routes/external.screenings.$screening")
const route225: RouteModuleLoader = () => import("@/routes/goal.objectives")
const route220: RouteModuleLoader = () => import("@/routes/goal.objectives.$objective")
const route222: RouteModuleLoader = () => import("@/routes/goal.objectives.indicators")
const route221: RouteModuleLoader = () => import("@/routes/goal.objectives.indicators.$indicator")
const route224: RouteModuleLoader = () => import("@/routes/goal.objectives.measurements")
const route223: RouteModuleLoader = () =>
  import("@/routes/goal.objectives.measurements.$measurement")
const route231: RouteModuleLoader = () => import("@/routes/governance.meetings")
const route230: RouteModuleLoader = () => import("@/routes/governance.meetings.$meeting")
const route226: RouteModuleLoader = () => import("@/routes/governance.meetings.$meeting.minutes")
const route227: RouteModuleLoader = () =>
  import("@/routes/governance.meetings.$meeting.resolutions")
const route228: RouteModuleLoader = () =>
  import("@/routes/governance.meetings.$meeting.revisions.$revision.documents.$attachmentId")
const route229: RouteModuleLoader = () => import("@/routes/governance.meetings.$meeting.signatures")
const route236: RouteModuleLoader = () => import("@/routes/governance.regulations")
const route232: RouteModuleLoader = () =>
  import("@/routes/governance.regulations.$regulation.acknowledgments")
const route233: RouteModuleLoader = () =>
  import("@/routes/governance.regulations.$regulation.events")
const route234: RouteModuleLoader = () =>
  import("@/routes/governance.regulations.$regulation.revisions.$revision.documents.$attachmentId")
const route235: RouteModuleLoader = () => import("@/routes/governance.regulations.effective")
const route237: RouteModuleLoader = () => import("@/routes/governance.resolution-articles")
const route238: RouteModuleLoader = () => import("@/routes/governance.resolution-inspections")
const route239: RouteModuleLoader = () => import("@/routes/governance.shareholder-classes")
const route240: RouteModuleLoader = () => import("@/routes/governance.shareholder-inspections")
const route241: RouteModuleLoader = () => import("@/routes/governance.shareholder-movements")
const route242: RouteModuleLoader = () => import("@/routes/governance.shareholder-register")
const route245: RouteModuleLoader = () => import("@/routes/governance.shareholders")
const route244: RouteModuleLoader = () => import("@/routes/governance.shareholders.$shareholder")
const route243: RouteModuleLoader = () =>
  import("@/routes/governance.shareholders.$shareholder.links")
const route248: RouteModuleLoader = () => import("@/routes/governance.written-resolutions")
const route247: RouteModuleLoader = () =>
  import("@/routes/governance.written-resolutions.$writtenResolution")
const route246: RouteModuleLoader = () =>
  import("@/routes/governance.written-resolutions.$writtenResolution.consents")
const route252: RouteModuleLoader = () => import("@/routes/knowledge.announcements")
const route251: RouteModuleLoader = () => import("@/routes/knowledge.announcements.$announcement")
const route249: RouteModuleLoader = () =>
  import("@/routes/knowledge.announcements.$announcement.acknowledgments")
const route250: RouteModuleLoader = () =>
  import("@/routes/knowledge.announcements.$announcement.reminders")
const route254: RouteModuleLoader = () => import("@/routes/knowledge.documents")
const route253: RouteModuleLoader = () => import("@/routes/knowledge.documents.$document")
const route258: RouteModuleLoader = () => import("@/routes/knowledge.files")
const route257: RouteModuleLoader = () => import("@/routes/knowledge.files.$file")
const route255: RouteModuleLoader = () =>
  import("@/routes/knowledge.files.$file.links.$type.$record")
const route256: RouteModuleLoader = () =>
  import("@/routes/knowledge.files.$file.revisions.$revision.attachments.$attachmentId")
const route264: RouteModuleLoader = () => import("@/routes/marketing.campaigns")
const route260: RouteModuleLoader = () => import("@/routes/marketing.campaigns.$campaign")
const route259: RouteModuleLoader = () =>
  import("@/routes/marketing.campaigns.$campaign.members.$type.$record")
const route262: RouteModuleLoader = () => import("@/routes/marketing.campaigns.members")
const route261: RouteModuleLoader = () => import("@/routes/marketing.campaigns.members.additions")
const route263: RouteModuleLoader = () => import("@/routes/marketing.campaigns.summaries")
const route267: RouteModuleLoader = () => import("@/routes/marketing.leads")
const route266: RouteModuleLoader = () => import("@/routes/marketing.leads.$lead")
const route265: RouteModuleLoader = () => import("@/routes/marketing.leads.$lead.conversion")
const route269: RouteModuleLoader = () => import("@/routes/safety.accidents")
const route268: RouteModuleLoader = () => import("@/routes/safety.accidents.reports")
const route271: RouteModuleLoader = () => import("@/routes/safety.committees")
const route270: RouteModuleLoader = () => import("@/routes/safety.committees.meetings")
const route272: RouteModuleLoader = () => import("@/routes/safety.driving.activities")
const route273: RouteModuleLoader = () => import("@/routes/safety.driving.alcohol-checks")
const route274: RouteModuleLoader = () => import("@/routes/safety.driving.detectors")
const route275: RouteModuleLoader = () => import("@/routes/safety.driving.logs")
const route276: RouteModuleLoader = () => import("@/routes/safety.driving.maintenances")
const route277: RouteModuleLoader = () => import("@/routes/safety.driving.managers")
const route278: RouteModuleLoader = () => import("@/routes/safety.health.access-events")
const route279: RouteModuleLoader = () => import("@/routes/safety.health.designations")
const route281: RouteModuleLoader = () => import("@/routes/safety.health.records")
const route280: RouteModuleLoader = () => import("@/routes/safety.health.records.$record")
const route287: RouteModuleLoader = () => import("@/routes/support.feedback")
const route284: RouteModuleLoader = () => import("@/routes/support.feedback.$feedback")
const route282: RouteModuleLoader = () => import("@/routes/support.feedback.$feedback.changes")
const route283: RouteModuleLoader = () => import("@/routes/support.feedback.$feedback.replies")
const route286: RouteModuleLoader = () => import("@/routes/support.feedback.labels")
const route285: RouteModuleLoader = () => import("@/routes/support.feedback.labels.$label")
const route294: RouteModuleLoader = () => import("@/routes/support.inquiries")
const route288: RouteModuleLoader = () => import("@/routes/support.inquiries.$inquiry.entries")
const route289: RouteModuleLoader = () => import("@/routes/support.inquiries.$inquiry.erasure")
const route290: RouteModuleLoader = () => import("@/routes/support.inquiries.$inquiry.harassment")
const route291: RouteModuleLoader = () => import("@/routes/support.inquiries.$inquiry.links")
const route292: RouteModuleLoader = () => import("@/routes/support.inquiries.assignees")
const route293: RouteModuleLoader = () => import("@/routes/support.inquiries.disclosure")
const route302: RouteModuleLoader = () => import("@/routes/system.accounts")
const route301: RouteModuleLoader = () => import("@/routes/system.accounts.$accountId")
const route296: RouteModuleLoader = () => import("@/routes/system.accounts.$accountId.identities")
const route295: RouteModuleLoader = () =>
  import("@/routes/system.accounts.$accountId.identities.$identityId")
const route297: RouteModuleLoader = () =>
  import("@/routes/system.accounts.$accountId.passkey-enrollments")
const route298: RouteModuleLoader = () =>
  import("@/routes/system.accounts.$accountId.password-credentials")
const route300: RouteModuleLoader = () =>
  import("@/routes/system.accounts.$accountId.role-bindings")
const route299: RouteModuleLoader = () =>
  import("@/routes/system.accounts.$accountId.role-bindings.$bindingId")
const route305: RouteModuleLoader = () => import("@/routes/system.applications")
const route304: RouteModuleLoader = () => import("@/routes/system.applications.$application")
const route303: RouteModuleLoader = () => import("@/routes/system.applications.$application.access")
const route310: RouteModuleLoader = () => import("@/routes/system.attachments")
const route308: RouteModuleLoader = () => import("@/routes/system.attachments.$attachmentId")
const route307: RouteModuleLoader = () =>
  import("@/routes/system.attachments.$attachmentId.preservations")
const route306: RouteModuleLoader = () =>
  import("@/routes/system.attachments.$attachmentId.preservations.$preservationId.release")
const route309: RouteModuleLoader = () => import("@/routes/system.attachments.purge-unlinked")
const route311: RouteModuleLoader = () => import("@/routes/system.audit-disclosure-policies")
const route313: RouteModuleLoader = () => import("@/routes/system.audit-events")
const route312: RouteModuleLoader = () => import("@/routes/system.audit-events.$eventId")
const route314: RouteModuleLoader = () => import("@/routes/system.auth.password.reset")
const route315: RouteModuleLoader = () => import("@/routes/system.batch-jobs")
const route316: RouteModuleLoader = () => import("@/routes/system.bootstrap")
const route318: RouteModuleLoader = () => import("@/routes/system.connectors")
const route317: RouteModuleLoader = () => import("@/routes/system.connectors.$connectorId")
const route319: RouteModuleLoader = () => import("@/routes/system.health")
const route320: RouteModuleLoader = () => import("@/routes/system.machine-sessions")
const route323: RouteModuleLoader = () => import("@/routes/system.notifications")
const route321: RouteModuleLoader = () => import("@/routes/system.notifications.$notification")
const route322: RouteModuleLoader = () => import("@/routes/system.notifications.messages")
const route324: RouteModuleLoader = () => import("@/routes/system.notifications.unread-count")
const route325: RouteModuleLoader = () => import("@/routes/system.operation-controls")
const route326: RouteModuleLoader = () => import("@/routes/system.passkey-recoveries")
const route327: RouteModuleLoader = () => import("@/routes/system.permission-definitions")
const route331: RouteModuleLoader = () => import("@/routes/system.principals")
const route330: RouteModuleLoader = () => import("@/routes/system.principals.$principalId")
const route329: RouteModuleLoader = () =>
  import("@/routes/system.principals.$principalId.machine-credentials")
const route328: RouteModuleLoader = () =>
  import("@/routes/system.principals.$principalId.machine-credentials.$credentialId")
const route333: RouteModuleLoader = () => import("@/routes/system.roles")
const route332: RouteModuleLoader = () => import("@/routes/system.roles.$roleId")
const route334: RouteModuleLoader = () => import("@/routes/system.step-up-grants")
const route336: RouteModuleLoader = () => import("@/routes/talent.development")
const route335: RouteModuleLoader = () => import("@/routes/talent.development.$development")
const route338: RouteModuleLoader = () => import("@/routes/talent.meetings")
const route337: RouteModuleLoader = () => import("@/routes/talent.meetings.$meeting")
const route340: RouteModuleLoader = () => import("@/routes/talent.recognition")
const route339: RouteModuleLoader = () => import("@/routes/talent.recognition.$recognition")
const route342: RouteModuleLoader = () => import("@/routes/talent.recruitments.applications")
const route341: RouteModuleLoader = () =>
  import("@/routes/talent.recruitments.applications.$application.revisions.$revision.documents.$attachmentId")
const route343: RouteModuleLoader = () => import("@/routes/talent.recruitments.erasures")
const route344: RouteModuleLoader = () => import("@/routes/talent.recruitments.postings")
const route346: RouteModuleLoader = () => import("@/routes/talent.responses")
const route345: RouteModuleLoader = () => import("@/routes/talent.responses.$response")
const route348: RouteModuleLoader = () => import("@/routes/talent.reviews.cycles")
const route347: RouteModuleLoader = () => import("@/routes/talent.reviews.cycles.$cycle")
const route352: RouteModuleLoader = () => import("@/routes/talent.reviews.sheets")
const route351: RouteModuleLoader = () => import("@/routes/talent.reviews.sheets.$sheet")
const route349: RouteModuleLoader = () => import("@/routes/talent.reviews.sheets.$sheet.commands")
const route350: RouteModuleLoader = () => import("@/routes/talent.reviews.sheets.$sheet.history")
const route354: RouteModuleLoader = () => import("@/routes/talent.surveys")
const route353: RouteModuleLoader = () => import("@/routes/talent.surveys.$survey")
const route357: RouteModuleLoader = () => import("@/routes/work.plans.phases")
const route356: RouteModuleLoader = () => import("@/routes/work.plans.phases.$phase")
const route355: RouteModuleLoader = () => import("@/routes/work.plans.phases.$phase.impact")
const route359: RouteModuleLoader = () => import("@/routes/work.plans.reports")
const route358: RouteModuleLoader = () => import("@/routes/work.plans.reports.$report")
const route362: RouteModuleLoader = () => import("@/routes/work.projects")
const route360: RouteModuleLoader = () => import("@/routes/work.projects.$record")
const route361: RouteModuleLoader = () => import("@/routes/work.projects.handovers")
const route365: RouteModuleLoader = () => import("@/routes/work.routines.definitions")
const route364: RouteModuleLoader = () => import("@/routes/work.routines.definitions.$slug")
const route363: RouteModuleLoader = () =>
  import("@/routes/work.routines.definitions.$slug.replacement")
const route367: RouteModuleLoader = () => import("@/routes/work.routines.runs")
const route366: RouteModuleLoader = () => import("@/routes/work.routines.runs.$run")
const route379: RouteModuleLoader = () => import("@/routes/work.tasks")
const route378: RouteModuleLoader = () => import("@/routes/work.tasks.$task")
const route368: RouteModuleLoader = () => import("@/routes/work.tasks.$task.accept")
const route369: RouteModuleLoader = () => import("@/routes/work.tasks.$task.approve")
const route370: RouteModuleLoader = () => import("@/routes/work.tasks.$task.cancel")
const route371: RouteModuleLoader = () => import("@/routes/work.tasks.$task.evidence.$attachmentId")
const route374: RouteModuleLoader = () => import("@/routes/work.tasks.$task.handovers")
const route372: RouteModuleLoader = () => import("@/routes/work.tasks.$task.handovers.accept")
const route373: RouteModuleLoader = () => import("@/routes/work.tasks.$task.handovers.decline")
const route375: RouteModuleLoader = () => import("@/routes/work.tasks.$task.history")
const route376: RouteModuleLoader = () => import("@/routes/work.tasks.$task.results")
const route377: RouteModuleLoader = () => import("@/routes/work.tasks.$task.return")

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
  ["GET", "/accounting/revenue-schedules", route24],
  ["POST", "/accounting/revenue-schedules", route24],
  ["GET", "/accounting/revenue-schedules/totals", route23],
  ["POST", "/accounting/taxes/calculations", route25],
  ["POST", "/accounting/taxes/deductions", route26],
  ["GET", "/accounting/taxes/profiles", route27],
  ["POST", "/accounting/taxes/profiles", route27],
  ["GET", "/accounting/taxes/rules", route28],
  ["POST", "/app/collections", route33],
  ["POST", "/app/collections/exceptions", route29],
  ["POST", "/app/collections/grants", route30],
  ["POST", "/app/collections/inspect", route31],
  ["POST", "/app/collections/search", route32],
  ["GET", "/asset/bookings", route35],
  ["POST", "/asset/bookings", route35],
  ["DELETE", "/asset/bookings/:booking", route34],
  ["GET", "/asset/equipment", route37],
  ["POST", "/asset/equipment", route37],
  ["DELETE", "/asset/equipment/:equipment", route36],
  ["GET", "/asset/licenses", route41],
  ["POST", "/asset/licenses", route41],
  ["GET", "/asset/licenses/assignments", route40],
  ["POST", "/asset/licenses/assignments", route40],
  ["DELETE", "/asset/licenses/assignments/:assignment", route39],
  ["DELETE", "/asset/licenses/:license", route38],
  ["GET", "/asset/vehicles", route43],
  ["POST", "/asset/vehicles", route43],
  ["DELETE", "/asset/vehicles/:vehicle", route42],
  ["GET", "/attendance/leave", route45],
  ["POST", "/attendance/leave", route45],
  ["GET", "/attendance/leave/grants", route44],
  ["POST", "/attendance/leave/grants", route44],
  ["GET", "/attendance/schedules", route46],
  ["POST", "/attendance/schedules", route46],
  ["GET", "/attendance/shifts", route48],
  ["POST", "/attendance/shifts", route48],
  ["GET", "/attendance/shifts/notices", route47],
  ["POST", "/attendance/shifts/notices", route47],
  ["GET", "/attendance/totals", route49],
  ["GET", "/catalog/offerings", route51],
  ["POST", "/catalog/offerings", route51],
  ["DELETE", "/catalog/offerings/:offering", route50],
  ["GET", "/catalog/price-lists", route53],
  ["POST", "/catalog/price-lists", route53],
  ["DELETE", "/catalog/price-lists/:priceList", route52],
  ["GET", "/commerce/activities", route57],
  ["POST", "/commerce/activities", route57],
  ["GET", "/commerce/activities/counts", route55],
  ["GET", "/commerce/activities/summaries", route56],
  ["DELETE", "/commerce/activities/:activity", route54],
  ["GET", "/commerce/contracts", route59],
  ["POST", "/commerce/contracts", route59],
  ["GET", "/commerce/contracts/:contract/revisions/:revision/documents/:attachmentId", route58],
  ["GET", "/commerce/inventory/availability", route60],
  ["GET", "/commerce/inventory/dispatches", route61],
  ["POST", "/commerce/inventory/dispatches", route61],
  ["GET", "/commerce/inventory/items", route63],
  ["POST", "/commerce/inventory/items", route63],
  ["DELETE", "/commerce/inventory/items/:item", route62],
  ["GET", "/commerce/inventory/locations", route65],
  ["POST", "/commerce/inventory/locations", route65],
  ["DELETE", "/commerce/inventory/locations/:location", route64],
  ["GET", "/commerce/inventory/movements", route66],
  ["POST", "/commerce/inventory/movements", route66],
  ["GET", "/commerce/inventory/on-hand", route67],
  ["GET", "/commerce/inventory/stocktakes", route68],
  ["POST", "/commerce/inventory/stocktakes", route68],
  ["GET", "/commerce/inventory/valuation", route69],
  ["GET", "/commerce/opportunities", route76],
  ["POST", "/commerce/opportunities", route76],
  ["GET", "/commerce/opportunities/aggregate", route71],
  ["GET", "/commerce/opportunities/dashboard", route72],
  ["GET", "/commerce/opportunities/reports", route73],
  ["POST", "/commerce/opportunities/reports", route73],
  ["GET", "/commerce/opportunities/stages", route75],
  ["POST", "/commerce/opportunities/stages", route75],
  ["DELETE", "/commerce/opportunities/stages/:stage", route74],
  ["DELETE", "/commerce/opportunities/:opportunity", route70],
  ["GET", "/commerce/orders", route77],
  ["POST", "/commerce/orders", route77],
  ["GET", "/commerce/purchases", route78],
  ["POST", "/commerce/purchases", route78],
  ["GET", "/commerce/quotations", route79],
  ["POST", "/commerce/quotations", route79],
  ["GET", "/commerce/signatures", route81],
  ["POST", "/commerce/signatures", route81],
  ["GET", "/commerce/signatures/:signature/revisions/:revision/documents/:attachmentId", route80],
  ["GET", "/commerce/targets", route86],
  ["POST", "/commerce/targets", route86],
  ["GET", "/commerce/targets/snapshots", route85],
  ["POST", "/commerce/targets/snapshots", route85],
  ["DELETE", "/commerce/targets/snapshots/:snapshot", route84],
  ["DELETE", "/commerce/targets/:target", route83],
  ["GET", "/commerce/targets/:target/outlook", route82],
  ["GET", "/company/account-directory", route87],
  ["GET", "/company/account-employee-links", route88],
  ["POST", "/company/account-employee-links", route88],
  ["GET", "/company/application-requests", route97],
  ["POST", "/company/application-requests", route97],
  ["GET", "/company/application-requests/admin", route94],
  ["GET", "/company/application-requests/inbox", route95],
  ["GET", "/company/application-requests/me", route96],
  ["GET", "/company/application-requests/workflow-repairs", route98],
  ["GET", "/company/application-requests/:applicationRequest", route93],
  ["DELETE", "/company/application-requests/:applicationRequest", route93],
  ["POST", "/company/application-requests/:applicationRequest/approve", route89],
  ["POST", "/company/application-requests/:applicationRequest/reassign-workflow-step", route90],
  ["POST", "/company/application-requests/:applicationRequest/reject", route91],
  ["POST", "/company/application-requests/:applicationRequest/resubmit", route92],
  ["GET", "/company/application-templates", route101],
  ["POST", "/company/application-templates", route101],
  ["GET", "/company/application-templates/:code", route99],
  ["PUT", "/company/application-templates/:code", route99],
  ["DELETE", "/company/application-templates/:code", route99],
  ["GET", "/company/application-templates/:code/workflow", route100],
  ["PUT", "/company/application-templates/:code/workflow", route100],
  ["GET", "/company/approval-delegations", route103],
  ["POST", "/company/approval-delegations", route103],
  ["DELETE", "/company/approval-delegations/:approvalDelegation", route102],
  ["POST", "/company/audit-event-exports", route104],
  ["GET", "/company/audit-events", route106],
  ["GET", "/company/audit-events/:eventId", route105],
  ["POST", "/company/authority-resolutions", route107],
  ["POST", "/company/bootstrap", route108],
  ["GET", "/company/calendars", route111],
  ["POST", "/company/calendars", route111],
  ["GET", "/company/calendars/business-days", route110],
  ["DELETE", "/company/calendars/:calendar", route109],
  ["GET", "/company/capabilities", route112],
  ["GET", "/company/changes", route113],
  ["GET", "/company/current-profile", route114],
  ["GET", "/company/dashboard", route116],
  ["GET", "/company/dashboard/management", route115],
  ["GET", "/company/definitions", route117],
  ["POST", "/company/definitions", route117],
  ["GET", "/company/employee-directory", route119],
  ["GET", "/company/employee-directory/:code", route118],
  ["PUT", "/company/employee-directory/:code", route118],
  ["GET", "/company/employee-lifecycle/offboarding", route122],
  ["POST", "/company/employee-lifecycle/offboarding", route122],
  ["GET", "/company/employee-lifecycle/:code/events", route120],
  ["GET", "/company/employee-lifecycle/:code/state", route121],
  ["POST", "/company/employee-registrations", route123],
  ["GET", "/company/employees", route124],
  ["POST", "/company/employees", route124],
  ["GET", "/company/employment-start-corrections", route125],
  ["POST", "/company/employment-start-corrections", route125],
  ["GET", "/company/employments", route126],
  ["POST", "/company/employments", route126],
  ["POST", "/company/external-identity-imports", route127],
  ["GET", "/company/features", route128],
  ["GET", "/company/grade-assignment-history", route129],
  ["GET", "/company/inbox/counts", route130],
  ["GET", "/company/my-direct-reports", route131],
  ["GET", "/company/my-organization-units", route132],
  ["GET", "/company/my-profile", route133],
  ["PUT", "/company/my-profile", route133],
  ["GET", "/company/my-unit-access", route134],
  ["POST", "/company/notifications", route135],
  ["GET", "/company/officers", route136],
  ["POST", "/company/officers", route136],
  ["POST", "/company/organization-changes", route137],
  ["GET", "/company/organization-profile", route138],
  ["PUT", "/company/organization-profile", route138],
  ["GET", "/company/organization-snapshots", route139],
  ["GET", "/company/organization-tree", route140],
  ["GET", "/company/organization-units", route143],
  ["POST", "/company/organization-units", route143],
  ["GET", "/company/organization-units/:code", route142],
  ["PUT", "/company/organization-units/:code", route142],
  ["DELETE", "/company/organization-units/:code", route142],
  ["GET", "/company/organization-units/:code/members", route141],
  ["GET", "/company/people", route144],
  ["POST", "/company/people", route144],
  ["GET", "/company/person-external-accounts", route145],
  ["POST", "/company/person-external-accounts", route145],
  ["POST", "/company/personal-data-erasure-requests", route147],
  ["POST", "/company/personal-data-erasure-requests/:personalDataErasureRequest/execute", route146],
  ["GET", "/company/personnel-action-events", route148],
  ["POST", "/company/personnel-action-executions", route149],
  ["GET", "/company/personnel-action-requests", route150],
  ["POST", "/company/personnel-action-requests", route150],
  ["GET", "/company/personnel-actions", route151],
  ["GET", "/company/personnel-annotations", route152],
  ["GET", "/company/profile", route153],
  ["POST", "/company/profile", route153],
  ["GET", "/company/reporting-lines/:employeeCode", route154],
  ["GET", "/company/resource-history/:type/:resource", route155],
  ["GET", "/company/unit-roles", route156],
  ["GET", "/company/units", route161],
  ["POST", "/company/units", route161],
  ["GET", "/company/units/:unit", route160],
  ["PUT", "/company/units/:unit", route160],
  ["PUT", "/company/units/:unit/members/:account", route157],
  ["DELETE", "/company/units/:unit/members/:account", route157],
  ["PUT", "/company/units/:unit/privacy", route158],
  ["PUT", "/company/units/:unit/roles/:role", route159],
  ["DELETE", "/company/units/:unit/roles/:role", route159],
  ["GET", "/compliance/incident-deadlines", route162],
  ["GET", "/compliance/incidents", route168],
  ["POST", "/compliance/incidents", route168],
  ["GET", "/compliance/incidents/:incident", route167],
  ["GET", "/compliance/incidents/:incident/entries", route163],
  ["POST", "/compliance/incidents/:incident/entries", route163],
  ["POST", "/compliance/incidents/:incident/judgments", route164],
  ["POST", "/compliance/incidents/:incident/reminders", route165],
  ["POST", "/compliance/incidents/:incident/reports", route166],
  ["GET", "/compliance/privacy-notices", route169],
  ["POST", "/compliance/privacy-notices", route169],
  ["GET", "/compliance/privacy-provisions", route170],
  ["POST", "/compliance/privacy-provisions", route170],
  ["GET", "/compliance/privacy-requests", route176],
  ["POST", "/compliance/privacy-requests", route176],
  ["GET", "/compliance/privacy-requests/:privacyRequest/actions", route171],
  ["POST", "/compliance/privacy-requests/:privacyRequest/actions", route171],
  ["POST", "/compliance/privacy-requests/:privacyRequest/disclosures", route172],
  ["POST", "/compliance/privacy-requests/:privacyRequest/erasures", route173],
  ["POST", "/compliance/privacy-requests/:privacyRequest/health-erasures", route174],
  ["GET", "/compliance/privacy-requests/:privacyRequest/verifications", route175],
  ["POST", "/compliance/privacy-requests/:privacyRequest/verifications", route175],
  ["GET", "/compliance/whistleblowing-access-events", route177],
  ["GET", "/compliance/whistleblowing-designations", route178],
  ["POST", "/compliance/whistleblowing-designations", route178],
  ["POST", "/compliance/whistleblowing-entries", route179],
  ["GET", "/compliance/whistleblowing-exclusions", route180],
  ["POST", "/compliance/whistleblowing-exclusions", route180],
  ["POST", "/compliance/whistleblowing-follow-ups", route181],
  ["GET", "/compliance/whistleblowing-handlers", route182],
  ["GET", "/compliance/whistleblowing-notices", route183],
  ["POST", "/compliance/whistleblowing-notices", route183],
  ["GET", "/compliance/whistleblowing-report-contents", route184],
  ["POST", "/compliance/whistleblowing-report-revisions", route185],
  ["GET", "/compliance/whistleblowing-reports", route186],
  ["POST", "/compliance/whistleblowing-submissions", route187],
  ["GET", "/compliance/whistleblowing-summaries", route188],
  ["GET", "/external/affiliations", route194],
  ["POST", "/external/affiliations", route194],
  ["DELETE", "/external/affiliations/:affiliation", route193],
  ["GET", "/external/affiliations/:affiliation/notes", route190],
  ["POST", "/external/affiliations/:affiliation/notes", route190],
  ["DELETE", "/external/affiliations/:affiliation/notes/:note", route189],
  ["GET", "/external/affiliations/:affiliation/roles", route192],
  ["POST", "/external/affiliations/:affiliation/roles", route192],
  ["DELETE", "/external/affiliations/:affiliation/roles/:role", route191],
  ["GET", "/external/bank-accounts", route196],
  ["POST", "/external/bank-accounts", route196],
  ["DELETE", "/external/bank-accounts/:bankAccount", route195],
  ["GET", "/external/contacts", route198],
  ["POST", "/external/contacts", route198],
  ["DELETE", "/external/contacts/:contact", route197],
  ["GET", "/external/counterparties", route200],
  ["POST", "/external/counterparties", route200],
  ["DELETE", "/external/counterparties/:counterparty", route199],
  ["GET", "/external/credit-limits", route202],
  ["POST", "/external/credit-limits", route202],
  ["GET", "/external/credit-limits/effective", route201],
  ["GET", "/external/organizations", route212],
  ["POST", "/external/organizations", route212],
  ["POST", "/external/organizations/registrations", route209],
  ["GET", "/external/organizations/relations", route211],
  ["POST", "/external/organizations/relations", route211],
  ["DELETE", "/external/organizations/relations/:relation", route210],
  ["DELETE", "/external/organizations/:organization", route208],
  ["GET", "/external/organizations/:organization/chart", route203],
  ["GET", "/external/organizations/:organization/departments", route205],
  ["POST", "/external/organizations/:organization/departments", route205],
  ["DELETE", "/external/organizations/:organization/departments/:department", route204],
  ["GET", "/external/organizations/:organization/notes", route207],
  ["POST", "/external/organizations/:organization/notes", route207],
  ["DELETE", "/external/organizations/:organization/notes/:note", route206],
  ["GET", "/external/people", route217],
  ["POST", "/external/people", route217],
  ["POST", "/external/people/registrations", route216],
  ["DELETE", "/external/people/:person", route215],
  ["GET", "/external/people/:person/notes", route214],
  ["POST", "/external/people/:person/notes", route214],
  ["DELETE", "/external/people/:person/notes/:note", route213],
  ["GET", "/external/screenings", route219],
  ["POST", "/external/screenings", route219],
  ["DELETE", "/external/screenings/:screening", route218],
  ["GET", "/goal/objectives", route225],
  ["POST", "/goal/objectives", route225],
  ["GET", "/goal/objectives/indicators", route222],
  ["POST", "/goal/objectives/indicators", route222],
  ["DELETE", "/goal/objectives/indicators/:indicator", route221],
  ["GET", "/goal/objectives/measurements", route224],
  ["POST", "/goal/objectives/measurements", route224],
  ["DELETE", "/goal/objectives/measurements/:measurement", route223],
  ["DELETE", "/goal/objectives/:objective", route220],
  ["GET", "/governance/meetings", route231],
  ["POST", "/governance/meetings", route231],
  ["GET", "/governance/meetings/:meeting", route230],
  ["POST", "/governance/meetings/:meeting/minutes", route226],
  ["POST", "/governance/meetings/:meeting/resolutions", route227],
  ["GET", "/governance/meetings/:meeting/revisions/:revision/documents/:attachmentId", route228],
  ["POST", "/governance/meetings/:meeting/signatures", route229],
  ["GET", "/governance/regulations", route236],
  ["POST", "/governance/regulations", route236],
  ["GET", "/governance/regulations/effective", route235],
  ["GET", "/governance/regulations/:regulation/acknowledgments", route232],
  ["POST", "/governance/regulations/:regulation/acknowledgments", route232],
  ["GET", "/governance/regulations/:regulation/events", route233],
  ["POST", "/governance/regulations/:regulation/events", route233],
  [
    "GET",
    "/governance/regulations/:regulation/revisions/:revision/documents/:attachmentId",
    route234,
  ],
  ["GET", "/governance/resolution-articles", route237],
  ["POST", "/governance/resolution-articles", route237],
  ["GET", "/governance/resolution-inspections", route238],
  ["POST", "/governance/resolution-inspections", route238],
  ["GET", "/governance/shareholder-classes", route239],
  ["POST", "/governance/shareholder-classes", route239],
  ["GET", "/governance/shareholder-inspections", route240],
  ["POST", "/governance/shareholder-inspections", route240],
  ["GET", "/governance/shareholder-movements", route241],
  ["POST", "/governance/shareholder-movements", route241],
  ["GET", "/governance/shareholder-register", route242],
  ["GET", "/governance/shareholders", route245],
  ["POST", "/governance/shareholders", route245],
  ["GET", "/governance/shareholders/:shareholder", route244],
  ["POST", "/governance/shareholders/:shareholder/links", route243],
  ["GET", "/governance/written-resolutions", route248],
  ["POST", "/governance/written-resolutions", route248],
  ["GET", "/governance/written-resolutions/:writtenResolution", route247],
  ["POST", "/governance/written-resolutions/:writtenResolution/consents", route246],
  ["GET", "/knowledge/announcements", route252],
  ["POST", "/knowledge/announcements", route252],
  ["DELETE", "/knowledge/announcements/:announcement", route251],
  ["GET", "/knowledge/announcements/:announcement/acknowledgments", route249],
  ["POST", "/knowledge/announcements/:announcement/acknowledgments", route249],
  ["POST", "/knowledge/announcements/:announcement/reminders", route250],
  ["GET", "/knowledge/documents", route254],
  ["POST", "/knowledge/documents", route254],
  ["DELETE", "/knowledge/documents/:document", route253],
  ["GET", "/knowledge/files", route258],
  ["POST", "/knowledge/files", route258],
  ["DELETE", "/knowledge/files/:file", route257],
  ["PUT", "/knowledge/files/:file/links/:type/:record", route255],
  ["DELETE", "/knowledge/files/:file/links/:type/:record", route255],
  ["GET", "/knowledge/files/:file/revisions/:revision/attachments/:attachmentId", route256],
  ["GET", "/marketing/campaigns", route264],
  ["POST", "/marketing/campaigns", route264],
  ["GET", "/marketing/campaigns/members", route262],
  ["POST", "/marketing/campaigns/members", route262],
  ["POST", "/marketing/campaigns/members/additions", route261],
  ["GET", "/marketing/campaigns/summaries", route263],
  ["DELETE", "/marketing/campaigns/:campaign", route260],
  ["DELETE", "/marketing/campaigns/:campaign/members/:type/:record", route259],
  ["GET", "/marketing/leads", route267],
  ["POST", "/marketing/leads", route267],
  ["DELETE", "/marketing/leads/:lead", route266],
  ["POST", "/marketing/leads/:lead/conversion", route265],
  ["GET", "/safety/accidents", route269],
  ["POST", "/safety/accidents", route269],
  ["GET", "/safety/accidents/reports", route268],
  ["POST", "/safety/accidents/reports", route268],
  ["GET", "/safety/committees", route271],
  ["POST", "/safety/committees", route271],
  ["GET", "/safety/committees/meetings", route270],
  ["POST", "/safety/committees/meetings", route270],
  ["GET", "/safety/driving/activities", route272],
  ["POST", "/safety/driving/activities", route272],
  ["GET", "/safety/driving/alcohol-checks", route273],
  ["POST", "/safety/driving/alcohol-checks", route273],
  ["GET", "/safety/driving/detectors", route274],
  ["POST", "/safety/driving/detectors", route274],
  ["GET", "/safety/driving/logs", route275],
  ["POST", "/safety/driving/logs", route275],
  ["GET", "/safety/driving/maintenances", route276],
  ["POST", "/safety/driving/maintenances", route276],
  ["GET", "/safety/driving/managers", route277],
  ["POST", "/safety/driving/managers", route277],
  ["GET", "/safety/health/access-events", route278],
  ["GET", "/safety/health/designations", route279],
  ["POST", "/safety/health/designations", route279],
  ["GET", "/safety/health/records", route281],
  ["POST", "/safety/health/records", route281],
  ["GET", "/safety/health/records/:record", route280],
  ["GET", "/support/feedback", route287],
  ["POST", "/support/feedback", route287],
  ["GET", "/support/feedback/labels", route286],
  ["POST", "/support/feedback/labels", route286],
  ["DELETE", "/support/feedback/labels/:label", route285],
  ["DELETE", "/support/feedback/:feedback", route284],
  ["POST", "/support/feedback/:feedback/changes", route282],
  ["GET", "/support/feedback/:feedback/replies", route283],
  ["POST", "/support/feedback/:feedback/replies", route283],
  ["GET", "/support/inquiries", route294],
  ["POST", "/support/inquiries", route294],
  ["GET", "/support/inquiries/assignees", route292],
  ["GET", "/support/inquiries/disclosure", route293],
  ["GET", "/support/inquiries/:inquiry/entries", route288],
  ["POST", "/support/inquiries/:inquiry/entries", route288],
  ["POST", "/support/inquiries/:inquiry/erasure", route289],
  ["GET", "/support/inquiries/:inquiry/harassment", route290],
  ["POST", "/support/inquiries/:inquiry/harassment", route290],
  ["GET", "/support/inquiries/:inquiry/links", route291],
  ["POST", "/support/inquiries/:inquiry/links", route291],
  ["GET", "/system/accounts", route302],
  ["POST", "/system/accounts", route302],
  ["GET", "/system/accounts/:accountId", route301],
  ["PATCH", "/system/accounts/:accountId", route301],
  ["GET", "/system/accounts/:accountId/identities", route296],
  ["POST", "/system/accounts/:accountId/identities", route296],
  ["GET", "/system/accounts/:accountId/identities/:identityId", route295],
  ["DELETE", "/system/accounts/:accountId/identities/:identityId", route295],
  ["POST", "/system/accounts/:accountId/passkey-enrollments", route297],
  ["PATCH", "/system/accounts/:accountId/password-credentials", route298],
  ["GET", "/system/accounts/:accountId/role-bindings", route300],
  ["POST", "/system/accounts/:accountId/role-bindings", route300],
  ["DELETE", "/system/accounts/:accountId/role-bindings/:bindingId", route299],
  ["GET", "/system/applications", route305],
  ["POST", "/system/applications", route305],
  ["PATCH", "/system/applications/:application", route304],
  ["GET", "/system/applications/:application/access", route303],
  ["POST", "/system/attachments", route310],
  ["POST", "/system/attachments/purge-unlinked", route309],
  ["GET", "/system/attachments/:attachmentId", route308],
  ["GET", "/system/attachments/:attachmentId/preservations", route307],
  ["POST", "/system/attachments/:attachmentId/preservations", route307],
  ["POST", "/system/attachments/:attachmentId/preservations/:preservationId/release", route306],
  ["GET", "/system/audit-disclosure-policies", route311],
  ["POST", "/system/audit-disclosure-policies", route311],
  ["GET", "/system/audit-events", route313],
  ["GET", "/system/audit-events/:eventId", route312],
  ["POST", "/system/auth/password/reset", route314],
  ["PATCH", "/system/auth/password/reset", route314],
  ["GET", "/system/batch-jobs", route315],
  ["POST", "/system/bootstrap", route316],
  ["GET", "/system/connectors", route318],
  ["POST", "/system/connectors", route318],
  ["PATCH", "/system/connectors/:connectorId", route317],
  ["GET", "/system/health", route319],
  ["POST", "/system/machine-sessions", route320],
  ["GET", "/system/notifications", route323],
  ["POST", "/system/notifications", route323],
  ["PATCH", "/system/notifications", route323],
  ["GET", "/system/notifications/messages", route322],
  ["POST", "/system/notifications/messages", route322],
  ["GET", "/system/notifications/unread-count", route324],
  ["GET", "/system/notifications/:notification", route321],
  ["PATCH", "/system/notifications/:notification", route321],
  ["DELETE", "/system/notifications/:notification", route321],
  ["GET", "/system/operation-controls", route325],
  ["POST", "/system/passkey-recoveries", route326],
  ["GET", "/system/permission-definitions", route327],
  ["GET", "/system/principals", route331],
  ["POST", "/system/principals", route331],
  ["GET", "/system/principals/:principalId", route330],
  ["PATCH", "/system/principals/:principalId", route330],
  ["GET", "/system/principals/:principalId/machine-credentials", route329],
  ["POST", "/system/principals/:principalId/machine-credentials", route329],
  ["DELETE", "/system/principals/:principalId/machine-credentials/:credentialId", route328],
  ["GET", "/system/roles", route333],
  ["POST", "/system/roles", route333],
  ["GET", "/system/roles/:roleId", route332],
  ["PATCH", "/system/roles/:roleId", route332],
  ["DELETE", "/system/roles/:roleId", route332],
  ["POST", "/system/step-up-grants", route334],
  ["GET", "/talent/development", route336],
  ["POST", "/talent/development", route336],
  ["DELETE", "/talent/development/:development", route335],
  ["GET", "/talent/meetings", route338],
  ["POST", "/talent/meetings", route338],
  ["DELETE", "/talent/meetings/:meeting", route337],
  ["GET", "/talent/recognition", route340],
  ["POST", "/talent/recognition", route340],
  ["DELETE", "/talent/recognition/:recognition", route339],
  ["GET", "/talent/recruitments/applications", route342],
  ["POST", "/talent/recruitments/applications", route342],
  [
    "GET",
    "/talent/recruitments/applications/:application/revisions/:revision/documents/:attachmentId",
    route341,
  ],
  ["GET", "/talent/recruitments/erasures", route343],
  ["POST", "/talent/recruitments/erasures", route343],
  ["GET", "/talent/recruitments/postings", route344],
  ["POST", "/talent/recruitments/postings", route344],
  ["GET", "/talent/responses", route346],
  ["POST", "/talent/responses", route346],
  ["DELETE", "/talent/responses/:response", route345],
  ["GET", "/talent/reviews/cycles", route348],
  ["POST", "/talent/reviews/cycles", route348],
  ["GET", "/talent/reviews/cycles/:cycle", route347],
  ["GET", "/talent/reviews/sheets", route352],
  ["POST", "/talent/reviews/sheets", route352],
  ["GET", "/talent/reviews/sheets/:sheet", route351],
  ["POST", "/talent/reviews/sheets/:sheet/commands", route349],
  ["GET", "/talent/reviews/sheets/:sheet/history", route350],
  ["GET", "/talent/surveys", route354],
  ["POST", "/talent/surveys", route354],
  ["DELETE", "/talent/surveys/:survey", route353],
  ["GET", "/work/plans/phases", route357],
  ["POST", "/work/plans/phases", route357],
  ["DELETE", "/work/plans/phases/:phase", route356],
  ["GET", "/work/plans/phases/:phase/impact", route355],
  ["GET", "/work/plans/reports", route359],
  ["POST", "/work/plans/reports", route359],
  ["DELETE", "/work/plans/reports/:report", route358],
  ["GET", "/work/projects", route362],
  ["POST", "/work/projects", route362],
  ["POST", "/work/projects/handovers", route361],
  ["DELETE", "/work/projects/:record", route360],
  ["GET", "/work/routines/definitions", route365],
  ["POST", "/work/routines/definitions", route365],
  ["DELETE", "/work/routines/definitions/:slug", route364],
  ["POST", "/work/routines/definitions/:slug/replacement", route363],
  ["GET", "/work/routines/runs", route367],
  ["POST", "/work/routines/runs", route367],
  ["DELETE", "/work/routines/runs/:run", route366],
  ["GET", "/work/tasks", route379],
  ["POST", "/work/tasks", route379],
  ["GET", "/work/tasks/:task", route378],
  ["DELETE", "/work/tasks/:task", route378],
  ["POST", "/work/tasks/:task/accept", route368],
  ["POST", "/work/tasks/:task/approve", route369],
  ["POST", "/work/tasks/:task/cancel", route370],
  ["GET", "/work/tasks/:task/evidence/:attachmentId", route371],
  ["POST", "/work/tasks/:task/handovers", route374],
  ["POST", "/work/tasks/:task/handovers/accept", route372],
  ["POST", "/work/tasks/:task/handovers/decline", route373],
  ["GET", "/work/tasks/:task/history", route375],
  ["POST", "/work/tasks/:task/results", route376],
  ["POST", "/work/tasks/:task/return", route377],
]

export function createRuntimeApp() {
  const app = createAppBase()
  for (const [method, path, load] of ROUTES) {
    app.on(method, path, lazyRouteHandlers(load, method, path))
  }
  return app
}
