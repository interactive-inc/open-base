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
const route47: RouteModuleLoader = () => import("@/routes/attendance.shifts")
const route48: RouteModuleLoader = () => import("@/routes/attendance.totals")
const route50: RouteModuleLoader = () => import("@/routes/catalog.offerings")
const route49: RouteModuleLoader = () => import("@/routes/catalog.offerings.$offering")
const route52: RouteModuleLoader = () => import("@/routes/catalog.price-lists")
const route51: RouteModuleLoader = () => import("@/routes/catalog.price-lists.$priceList")
const route56: RouteModuleLoader = () => import("@/routes/commerce.activities")
const route53: RouteModuleLoader = () => import("@/routes/commerce.activities.$activity")
const route54: RouteModuleLoader = () => import("@/routes/commerce.activities.counts")
const route55: RouteModuleLoader = () => import("@/routes/commerce.activities.summaries")
const route58: RouteModuleLoader = () => import("@/routes/commerce.contracts")
const route57: RouteModuleLoader = () =>
  import("@/routes/commerce.contracts.$contract.revisions.$revision.documents.$attachmentId")
const route59: RouteModuleLoader = () => import("@/routes/commerce.inventory.availability")
const route60: RouteModuleLoader = () => import("@/routes/commerce.inventory.dispatches")
const route62: RouteModuleLoader = () => import("@/routes/commerce.inventory.items")
const route61: RouteModuleLoader = () => import("@/routes/commerce.inventory.items.$item")
const route64: RouteModuleLoader = () => import("@/routes/commerce.inventory.locations")
const route63: RouteModuleLoader = () => import("@/routes/commerce.inventory.locations.$location")
const route65: RouteModuleLoader = () => import("@/routes/commerce.inventory.movements")
const route66: RouteModuleLoader = () => import("@/routes/commerce.inventory.on-hand")
const route67: RouteModuleLoader = () => import("@/routes/commerce.inventory.stocktakes")
const route68: RouteModuleLoader = () => import("@/routes/commerce.inventory.valuation")
const route75: RouteModuleLoader = () => import("@/routes/commerce.opportunities")
const route69: RouteModuleLoader = () => import("@/routes/commerce.opportunities.$opportunity")
const route70: RouteModuleLoader = () => import("@/routes/commerce.opportunities.aggregate")
const route71: RouteModuleLoader = () => import("@/routes/commerce.opportunities.dashboard")
const route72: RouteModuleLoader = () => import("@/routes/commerce.opportunities.reports")
const route74: RouteModuleLoader = () => import("@/routes/commerce.opportunities.stages")
const route73: RouteModuleLoader = () => import("@/routes/commerce.opportunities.stages.$stage")
const route76: RouteModuleLoader = () => import("@/routes/commerce.orders")
const route77: RouteModuleLoader = () => import("@/routes/commerce.purchases")
const route78: RouteModuleLoader = () => import("@/routes/commerce.quotations")
const route80: RouteModuleLoader = () => import("@/routes/commerce.signatures")
const route79: RouteModuleLoader = () =>
  import("@/routes/commerce.signatures.$signature.revisions.$revision.documents.$attachmentId")
const route85: RouteModuleLoader = () => import("@/routes/commerce.targets")
const route82: RouteModuleLoader = () => import("@/routes/commerce.targets.$target")
const route81: RouteModuleLoader = () => import("@/routes/commerce.targets.$target.outlook")
const route84: RouteModuleLoader = () => import("@/routes/commerce.targets.snapshots")
const route83: RouteModuleLoader = () => import("@/routes/commerce.targets.snapshots.$snapshot")
const route86: RouteModuleLoader = () => import("@/routes/company.account-directory")
const route87: RouteModuleLoader = () => import("@/routes/company.account-employee-links")
const route96: RouteModuleLoader = () => import("@/routes/company.application-requests")
const route92: RouteModuleLoader = () =>
  import("@/routes/company.application-requests.$applicationRequest")
const route88: RouteModuleLoader = () =>
  import("@/routes/company.application-requests.$applicationRequest.approve")
const route89: RouteModuleLoader = () =>
  import("@/routes/company.application-requests.$applicationRequest.reassign-workflow-step")
const route90: RouteModuleLoader = () =>
  import("@/routes/company.application-requests.$applicationRequest.reject")
const route91: RouteModuleLoader = () =>
  import("@/routes/company.application-requests.$applicationRequest.resubmit")
const route93: RouteModuleLoader = () => import("@/routes/company.application-requests.admin")
const route94: RouteModuleLoader = () => import("@/routes/company.application-requests.inbox")
const route95: RouteModuleLoader = () => import("@/routes/company.application-requests.me")
const route97: RouteModuleLoader = () =>
  import("@/routes/company.application-requests.workflow-repairs")
const route100: RouteModuleLoader = () => import("@/routes/company.application-templates")
const route98: RouteModuleLoader = () => import("@/routes/company.application-templates.$code")
const route99: RouteModuleLoader = () =>
  import("@/routes/company.application-templates.$code.workflow")
const route102: RouteModuleLoader = () => import("@/routes/company.approval-delegations")
const route101: RouteModuleLoader = () =>
  import("@/routes/company.approval-delegations.$approvalDelegation")
const route103: RouteModuleLoader = () => import("@/routes/company.audit-event-exports")
const route105: RouteModuleLoader = () => import("@/routes/company.audit-events")
const route104: RouteModuleLoader = () => import("@/routes/company.audit-events.$eventId")
const route106: RouteModuleLoader = () => import("@/routes/company.authority-resolutions")
const route107: RouteModuleLoader = () => import("@/routes/company.bootstrap")
const route110: RouteModuleLoader = () => import("@/routes/company.calendars")
const route108: RouteModuleLoader = () => import("@/routes/company.calendars.$calendar")
const route109: RouteModuleLoader = () => import("@/routes/company.calendars.business-days")
const route111: RouteModuleLoader = () => import("@/routes/company.capabilities")
const route112: RouteModuleLoader = () => import("@/routes/company.changes")
const route113: RouteModuleLoader = () => import("@/routes/company.current-profile")
const route115: RouteModuleLoader = () => import("@/routes/company.dashboard")
const route114: RouteModuleLoader = () => import("@/routes/company.dashboard.management")
const route116: RouteModuleLoader = () => import("@/routes/company.definitions")
const route118: RouteModuleLoader = () => import("@/routes/company.employee-directory")
const route117: RouteModuleLoader = () => import("@/routes/company.employee-directory.$code")
const route119: RouteModuleLoader = () => import("@/routes/company.employee-lifecycle.$code.events")
const route120: RouteModuleLoader = () => import("@/routes/company.employee-lifecycle.$code.state")
const route121: RouteModuleLoader = () => import("@/routes/company.employee-lifecycle.offboarding")
const route122: RouteModuleLoader = () => import("@/routes/company.employee-registrations")
const route123: RouteModuleLoader = () => import("@/routes/company.employees")
const route124: RouteModuleLoader = () => import("@/routes/company.employment-start-corrections")
const route125: RouteModuleLoader = () => import("@/routes/company.employments")
const route126: RouteModuleLoader = () => import("@/routes/company.external-identity-imports")
const route127: RouteModuleLoader = () => import("@/routes/company.features")
const route128: RouteModuleLoader = () => import("@/routes/company.grade-assignment-history")
const route129: RouteModuleLoader = () => import("@/routes/company.inbox.counts")
const route130: RouteModuleLoader = () => import("@/routes/company.my-direct-reports")
const route131: RouteModuleLoader = () => import("@/routes/company.my-organization-units")
const route132: RouteModuleLoader = () => import("@/routes/company.my-profile")
const route133: RouteModuleLoader = () => import("@/routes/company.my-unit-access")
const route134: RouteModuleLoader = () => import("@/routes/company.notifications")
const route135: RouteModuleLoader = () => import("@/routes/company.officers")
const route136: RouteModuleLoader = () => import("@/routes/company.organization-changes")
const route137: RouteModuleLoader = () => import("@/routes/company.organization-profile")
const route138: RouteModuleLoader = () => import("@/routes/company.organization-snapshots")
const route139: RouteModuleLoader = () => import("@/routes/company.organization-tree")
const route142: RouteModuleLoader = () => import("@/routes/company.organization-units")
const route141: RouteModuleLoader = () => import("@/routes/company.organization-units.$code")
const route140: RouteModuleLoader = () =>
  import("@/routes/company.organization-units.$code.members")
const route143: RouteModuleLoader = () => import("@/routes/company.people")
const route144: RouteModuleLoader = () => import("@/routes/company.person-external-accounts")
const route146: RouteModuleLoader = () => import("@/routes/company.personal-data-erasure-requests")
const route145: RouteModuleLoader = () =>
  import("@/routes/company.personal-data-erasure-requests.$personalDataErasureRequest.execute")
const route147: RouteModuleLoader = () => import("@/routes/company.personnel-action-events")
const route148: RouteModuleLoader = () => import("@/routes/company.personnel-action-executions")
const route149: RouteModuleLoader = () => import("@/routes/company.personnel-action-requests")
const route150: RouteModuleLoader = () => import("@/routes/company.personnel-actions")
const route151: RouteModuleLoader = () => import("@/routes/company.personnel-annotations")
const route152: RouteModuleLoader = () => import("@/routes/company.profile")
const route153: RouteModuleLoader = () => import("@/routes/company.reporting-lines.$employeeCode")
const route154: RouteModuleLoader = () =>
  import("@/routes/company.resource-history.$type.$resource")
const route155: RouteModuleLoader = () => import("@/routes/company.unit-roles")
const route160: RouteModuleLoader = () => import("@/routes/company.units")
const route159: RouteModuleLoader = () => import("@/routes/company.units.$unit")
const route156: RouteModuleLoader = () => import("@/routes/company.units.$unit.members.$account")
const route157: RouteModuleLoader = () => import("@/routes/company.units.$unit.privacy")
const route158: RouteModuleLoader = () => import("@/routes/company.units.$unit.roles.$role")
const route161: RouteModuleLoader = () => import("@/routes/compliance.incident-deadlines")
const route167: RouteModuleLoader = () => import("@/routes/compliance.incidents")
const route166: RouteModuleLoader = () => import("@/routes/compliance.incidents.$incident")
const route162: RouteModuleLoader = () => import("@/routes/compliance.incidents.$incident.entries")
const route163: RouteModuleLoader = () =>
  import("@/routes/compliance.incidents.$incident.judgments")
const route164: RouteModuleLoader = () =>
  import("@/routes/compliance.incidents.$incident.reminders")
const route165: RouteModuleLoader = () => import("@/routes/compliance.incidents.$incident.reports")
const route168: RouteModuleLoader = () => import("@/routes/compliance.privacy-notices")
const route169: RouteModuleLoader = () => import("@/routes/compliance.privacy-provisions")
const route174: RouteModuleLoader = () => import("@/routes/compliance.privacy-requests")
const route170: RouteModuleLoader = () =>
  import("@/routes/compliance.privacy-requests.$privacyRequest.actions")
const route171: RouteModuleLoader = () =>
  import("@/routes/compliance.privacy-requests.$privacyRequest.disclosures")
const route172: RouteModuleLoader = () =>
  import("@/routes/compliance.privacy-requests.$privacyRequest.erasures")
const route173: RouteModuleLoader = () =>
  import("@/routes/compliance.privacy-requests.$privacyRequest.verifications")
const route175: RouteModuleLoader = () => import("@/routes/compliance.whistleblowing-access-events")
const route176: RouteModuleLoader = () => import("@/routes/compliance.whistleblowing-designations")
const route177: RouteModuleLoader = () => import("@/routes/compliance.whistleblowing-entries")
const route178: RouteModuleLoader = () => import("@/routes/compliance.whistleblowing-exclusions")
const route179: RouteModuleLoader = () => import("@/routes/compliance.whistleblowing-follow-ups")
const route180: RouteModuleLoader = () => import("@/routes/compliance.whistleblowing-handlers")
const route181: RouteModuleLoader = () => import("@/routes/compliance.whistleblowing-notices")
const route182: RouteModuleLoader = () =>
  import("@/routes/compliance.whistleblowing-report-contents")
const route183: RouteModuleLoader = () =>
  import("@/routes/compliance.whistleblowing-report-revisions")
const route184: RouteModuleLoader = () => import("@/routes/compliance.whistleblowing-reports")
const route185: RouteModuleLoader = () => import("@/routes/compliance.whistleblowing-submissions")
const route186: RouteModuleLoader = () => import("@/routes/compliance.whistleblowing-summaries")
const route192: RouteModuleLoader = () => import("@/routes/external.affiliations")
const route191: RouteModuleLoader = () => import("@/routes/external.affiliations.$affiliation")
const route188: RouteModuleLoader = () =>
  import("@/routes/external.affiliations.$affiliation.notes")
const route187: RouteModuleLoader = () =>
  import("@/routes/external.affiliations.$affiliation.notes.$note")
const route190: RouteModuleLoader = () =>
  import("@/routes/external.affiliations.$affiliation.roles")
const route189: RouteModuleLoader = () =>
  import("@/routes/external.affiliations.$affiliation.roles.$role")
const route194: RouteModuleLoader = () => import("@/routes/external.bank-accounts")
const route193: RouteModuleLoader = () => import("@/routes/external.bank-accounts.$bankAccount")
const route196: RouteModuleLoader = () => import("@/routes/external.contacts")
const route195: RouteModuleLoader = () => import("@/routes/external.contacts.$contact")
const route198: RouteModuleLoader = () => import("@/routes/external.counterparties")
const route197: RouteModuleLoader = () => import("@/routes/external.counterparties.$counterparty")
const route200: RouteModuleLoader = () => import("@/routes/external.credit-limits")
const route199: RouteModuleLoader = () => import("@/routes/external.credit-limits.effective")
const route210: RouteModuleLoader = () => import("@/routes/external.organizations")
const route206: RouteModuleLoader = () => import("@/routes/external.organizations.$organization")
const route201: RouteModuleLoader = () =>
  import("@/routes/external.organizations.$organization.chart")
const route203: RouteModuleLoader = () =>
  import("@/routes/external.organizations.$organization.departments")
const route202: RouteModuleLoader = () =>
  import("@/routes/external.organizations.$organization.departments.$department")
const route205: RouteModuleLoader = () =>
  import("@/routes/external.organizations.$organization.notes")
const route204: RouteModuleLoader = () =>
  import("@/routes/external.organizations.$organization.notes.$note")
const route207: RouteModuleLoader = () => import("@/routes/external.organizations.registrations")
const route209: RouteModuleLoader = () => import("@/routes/external.organizations.relations")
const route208: RouteModuleLoader = () =>
  import("@/routes/external.organizations.relations.$relation")
const route215: RouteModuleLoader = () => import("@/routes/external.people")
const route213: RouteModuleLoader = () => import("@/routes/external.people.$person")
const route212: RouteModuleLoader = () => import("@/routes/external.people.$person.notes")
const route211: RouteModuleLoader = () => import("@/routes/external.people.$person.notes.$note")
const route214: RouteModuleLoader = () => import("@/routes/external.people.registrations")
const route217: RouteModuleLoader = () => import("@/routes/external.screenings")
const route216: RouteModuleLoader = () => import("@/routes/external.screenings.$screening")
const route223: RouteModuleLoader = () => import("@/routes/goal.objectives")
const route218: RouteModuleLoader = () => import("@/routes/goal.objectives.$objective")
const route220: RouteModuleLoader = () => import("@/routes/goal.objectives.indicators")
const route219: RouteModuleLoader = () => import("@/routes/goal.objectives.indicators.$indicator")
const route222: RouteModuleLoader = () => import("@/routes/goal.objectives.measurements")
const route221: RouteModuleLoader = () =>
  import("@/routes/goal.objectives.measurements.$measurement")
const route228: RouteModuleLoader = () => import("@/routes/governance.meetings")
const route227: RouteModuleLoader = () => import("@/routes/governance.meetings.$meeting")
const route224: RouteModuleLoader = () => import("@/routes/governance.meetings.$meeting.minutes")
const route225: RouteModuleLoader = () =>
  import("@/routes/governance.meetings.$meeting.resolutions")
const route226: RouteModuleLoader = () => import("@/routes/governance.meetings.$meeting.signatures")
const route233: RouteModuleLoader = () => import("@/routes/governance.regulations")
const route229: RouteModuleLoader = () =>
  import("@/routes/governance.regulations.$regulation.acknowledgments")
const route230: RouteModuleLoader = () =>
  import("@/routes/governance.regulations.$regulation.events")
const route231: RouteModuleLoader = () =>
  import("@/routes/governance.regulations.$regulation.revisions.$revision.documents.$attachmentId")
const route232: RouteModuleLoader = () => import("@/routes/governance.regulations.effective")
const route234: RouteModuleLoader = () => import("@/routes/governance.resolution-articles")
const route235: RouteModuleLoader = () => import("@/routes/governance.resolution-inspections")
const route236: RouteModuleLoader = () => import("@/routes/governance.shareholder-classes")
const route237: RouteModuleLoader = () => import("@/routes/governance.shareholder-inspections")
const route238: RouteModuleLoader = () => import("@/routes/governance.shareholder-movements")
const route239: RouteModuleLoader = () => import("@/routes/governance.shareholder-register")
const route242: RouteModuleLoader = () => import("@/routes/governance.shareholders")
const route241: RouteModuleLoader = () => import("@/routes/governance.shareholders.$shareholder")
const route240: RouteModuleLoader = () =>
  import("@/routes/governance.shareholders.$shareholder.links")
const route245: RouteModuleLoader = () => import("@/routes/governance.written-resolutions")
const route244: RouteModuleLoader = () =>
  import("@/routes/governance.written-resolutions.$writtenResolution")
const route243: RouteModuleLoader = () =>
  import("@/routes/governance.written-resolutions.$writtenResolution.consents")
const route249: RouteModuleLoader = () => import("@/routes/knowledge.announcements")
const route248: RouteModuleLoader = () => import("@/routes/knowledge.announcements.$announcement")
const route246: RouteModuleLoader = () =>
  import("@/routes/knowledge.announcements.$announcement.acknowledgments")
const route247: RouteModuleLoader = () =>
  import("@/routes/knowledge.announcements.$announcement.reminders")
const route251: RouteModuleLoader = () => import("@/routes/knowledge.documents")
const route250: RouteModuleLoader = () => import("@/routes/knowledge.documents.$document")
const route255: RouteModuleLoader = () => import("@/routes/knowledge.files")
const route254: RouteModuleLoader = () => import("@/routes/knowledge.files.$file")
const route252: RouteModuleLoader = () =>
  import("@/routes/knowledge.files.$file.links.$type.$record")
const route253: RouteModuleLoader = () =>
  import("@/routes/knowledge.files.$file.revisions.$revision.attachments.$attachmentId")
const route261: RouteModuleLoader = () => import("@/routes/marketing.campaigns")
const route257: RouteModuleLoader = () => import("@/routes/marketing.campaigns.$campaign")
const route256: RouteModuleLoader = () =>
  import("@/routes/marketing.campaigns.$campaign.members.$type.$record")
const route259: RouteModuleLoader = () => import("@/routes/marketing.campaigns.members")
const route258: RouteModuleLoader = () => import("@/routes/marketing.campaigns.members.additions")
const route260: RouteModuleLoader = () => import("@/routes/marketing.campaigns.summaries")
const route264: RouteModuleLoader = () => import("@/routes/marketing.leads")
const route263: RouteModuleLoader = () => import("@/routes/marketing.leads.$lead")
const route262: RouteModuleLoader = () => import("@/routes/marketing.leads.$lead.conversion")
const route266: RouteModuleLoader = () => import("@/routes/safety.accidents")
const route265: RouteModuleLoader = () => import("@/routes/safety.accidents.reports")
const route268: RouteModuleLoader = () => import("@/routes/safety.committees")
const route267: RouteModuleLoader = () => import("@/routes/safety.committees.meetings")
const route269: RouteModuleLoader = () => import("@/routes/safety.driving.activities")
const route270: RouteModuleLoader = () => import("@/routes/safety.driving.alcohol-checks")
const route271: RouteModuleLoader = () => import("@/routes/safety.driving.detectors")
const route272: RouteModuleLoader = () => import("@/routes/safety.driving.logs")
const route273: RouteModuleLoader = () => import("@/routes/safety.driving.maintenances")
const route274: RouteModuleLoader = () => import("@/routes/safety.driving.managers")
const route275: RouteModuleLoader = () => import("@/routes/safety.health.access-events")
const route276: RouteModuleLoader = () => import("@/routes/safety.health.designations")
const route278: RouteModuleLoader = () => import("@/routes/safety.health.records")
const route277: RouteModuleLoader = () => import("@/routes/safety.health.records.$record")
const route284: RouteModuleLoader = () => import("@/routes/support.feedback")
const route281: RouteModuleLoader = () => import("@/routes/support.feedback.$feedback")
const route279: RouteModuleLoader = () => import("@/routes/support.feedback.$feedback.changes")
const route280: RouteModuleLoader = () => import("@/routes/support.feedback.$feedback.replies")
const route283: RouteModuleLoader = () => import("@/routes/support.feedback.labels")
const route282: RouteModuleLoader = () => import("@/routes/support.feedback.labels.$label")
const route291: RouteModuleLoader = () => import("@/routes/support.inquiries")
const route285: RouteModuleLoader = () => import("@/routes/support.inquiries.$inquiry.entries")
const route286: RouteModuleLoader = () => import("@/routes/support.inquiries.$inquiry.erasure")
const route287: RouteModuleLoader = () => import("@/routes/support.inquiries.$inquiry.harassment")
const route288: RouteModuleLoader = () => import("@/routes/support.inquiries.$inquiry.links")
const route289: RouteModuleLoader = () => import("@/routes/support.inquiries.assignees")
const route290: RouteModuleLoader = () => import("@/routes/support.inquiries.disclosure")
const route299: RouteModuleLoader = () => import("@/routes/system.accounts")
const route298: RouteModuleLoader = () => import("@/routes/system.accounts.$accountId")
const route293: RouteModuleLoader = () => import("@/routes/system.accounts.$accountId.identities")
const route292: RouteModuleLoader = () =>
  import("@/routes/system.accounts.$accountId.identities.$identityId")
const route294: RouteModuleLoader = () =>
  import("@/routes/system.accounts.$accountId.passkey-enrollments")
const route295: RouteModuleLoader = () =>
  import("@/routes/system.accounts.$accountId.password-credentials")
const route297: RouteModuleLoader = () =>
  import("@/routes/system.accounts.$accountId.role-bindings")
const route296: RouteModuleLoader = () =>
  import("@/routes/system.accounts.$accountId.role-bindings.$bindingId")
const route302: RouteModuleLoader = () => import("@/routes/system.applications")
const route301: RouteModuleLoader = () => import("@/routes/system.applications.$application")
const route300: RouteModuleLoader = () => import("@/routes/system.applications.$application.access")
const route307: RouteModuleLoader = () => import("@/routes/system.attachments")
const route305: RouteModuleLoader = () => import("@/routes/system.attachments.$attachmentId")
const route304: RouteModuleLoader = () =>
  import("@/routes/system.attachments.$attachmentId.preservations")
const route303: RouteModuleLoader = () =>
  import("@/routes/system.attachments.$attachmentId.preservations.$preservationId.release")
const route306: RouteModuleLoader = () => import("@/routes/system.attachments.purge-unlinked")
const route308: RouteModuleLoader = () => import("@/routes/system.audit-disclosure-policies")
const route310: RouteModuleLoader = () => import("@/routes/system.audit-events")
const route309: RouteModuleLoader = () => import("@/routes/system.audit-events.$eventId")
const route311: RouteModuleLoader = () => import("@/routes/system.auth.password.reset")
const route312: RouteModuleLoader = () => import("@/routes/system.batch-jobs")
const route313: RouteModuleLoader = () => import("@/routes/system.bootstrap")
const route315: RouteModuleLoader = () => import("@/routes/system.connectors")
const route314: RouteModuleLoader = () => import("@/routes/system.connectors.$connectorId")
const route316: RouteModuleLoader = () => import("@/routes/system.health")
const route317: RouteModuleLoader = () => import("@/routes/system.machine-sessions")
const route320: RouteModuleLoader = () => import("@/routes/system.notifications")
const route318: RouteModuleLoader = () => import("@/routes/system.notifications.$notification")
const route319: RouteModuleLoader = () => import("@/routes/system.notifications.messages")
const route321: RouteModuleLoader = () => import("@/routes/system.notifications.unread-count")
const route322: RouteModuleLoader = () => import("@/routes/system.operation-controls")
const route323: RouteModuleLoader = () => import("@/routes/system.passkey-recoveries")
const route324: RouteModuleLoader = () => import("@/routes/system.permission-definitions")
const route328: RouteModuleLoader = () => import("@/routes/system.principals")
const route327: RouteModuleLoader = () => import("@/routes/system.principals.$principalId")
const route326: RouteModuleLoader = () =>
  import("@/routes/system.principals.$principalId.machine-credentials")
const route325: RouteModuleLoader = () =>
  import("@/routes/system.principals.$principalId.machine-credentials.$credentialId")
const route330: RouteModuleLoader = () => import("@/routes/system.roles")
const route329: RouteModuleLoader = () => import("@/routes/system.roles.$roleId")
const route331: RouteModuleLoader = () => import("@/routes/system.step-up-grants")
const route333: RouteModuleLoader = () => import("@/routes/talent.development")
const route332: RouteModuleLoader = () => import("@/routes/talent.development.$development")
const route335: RouteModuleLoader = () => import("@/routes/talent.meetings")
const route334: RouteModuleLoader = () => import("@/routes/talent.meetings.$meeting")
const route337: RouteModuleLoader = () => import("@/routes/talent.recognition")
const route336: RouteModuleLoader = () => import("@/routes/talent.recognition.$recognition")
const route339: RouteModuleLoader = () => import("@/routes/talent.recruitments.applications")
const route338: RouteModuleLoader = () =>
  import("@/routes/talent.recruitments.applications.$application.revisions.$revision.documents.$attachmentId")
const route340: RouteModuleLoader = () => import("@/routes/talent.recruitments.erasures")
const route341: RouteModuleLoader = () => import("@/routes/talent.recruitments.postings")
const route343: RouteModuleLoader = () => import("@/routes/talent.responses")
const route342: RouteModuleLoader = () => import("@/routes/talent.responses.$response")
const route345: RouteModuleLoader = () => import("@/routes/talent.reviews.cycles")
const route344: RouteModuleLoader = () => import("@/routes/talent.reviews.cycles.$cycle")
const route349: RouteModuleLoader = () => import("@/routes/talent.reviews.sheets")
const route348: RouteModuleLoader = () => import("@/routes/talent.reviews.sheets.$sheet")
const route346: RouteModuleLoader = () => import("@/routes/talent.reviews.sheets.$sheet.commands")
const route347: RouteModuleLoader = () => import("@/routes/talent.reviews.sheets.$sheet.history")
const route351: RouteModuleLoader = () => import("@/routes/talent.surveys")
const route350: RouteModuleLoader = () => import("@/routes/talent.surveys.$survey")
const route354: RouteModuleLoader = () => import("@/routes/work.plans.phases")
const route353: RouteModuleLoader = () => import("@/routes/work.plans.phases.$phase")
const route352: RouteModuleLoader = () => import("@/routes/work.plans.phases.$phase.impact")
const route356: RouteModuleLoader = () => import("@/routes/work.plans.reports")
const route355: RouteModuleLoader = () => import("@/routes/work.plans.reports.$report")
const route359: RouteModuleLoader = () => import("@/routes/work.projects")
const route357: RouteModuleLoader = () => import("@/routes/work.projects.$record")
const route358: RouteModuleLoader = () => import("@/routes/work.projects.handovers")
const route362: RouteModuleLoader = () => import("@/routes/work.routines.definitions")
const route361: RouteModuleLoader = () => import("@/routes/work.routines.definitions.$slug")
const route360: RouteModuleLoader = () =>
  import("@/routes/work.routines.definitions.$slug.replacement")
const route364: RouteModuleLoader = () => import("@/routes/work.routines.runs")
const route363: RouteModuleLoader = () => import("@/routes/work.routines.runs.$run")
const route376: RouteModuleLoader = () => import("@/routes/work.tasks")
const route375: RouteModuleLoader = () => import("@/routes/work.tasks.$task")
const route365: RouteModuleLoader = () => import("@/routes/work.tasks.$task.accept")
const route366: RouteModuleLoader = () => import("@/routes/work.tasks.$task.approve")
const route367: RouteModuleLoader = () => import("@/routes/work.tasks.$task.cancel")
const route368: RouteModuleLoader = () => import("@/routes/work.tasks.$task.evidence.$attachmentId")
const route371: RouteModuleLoader = () => import("@/routes/work.tasks.$task.handovers")
const route369: RouteModuleLoader = () => import("@/routes/work.tasks.$task.handovers.accept")
const route370: RouteModuleLoader = () => import("@/routes/work.tasks.$task.handovers.decline")
const route372: RouteModuleLoader = () => import("@/routes/work.tasks.$task.history")
const route373: RouteModuleLoader = () => import("@/routes/work.tasks.$task.results")
const route374: RouteModuleLoader = () => import("@/routes/work.tasks.$task.return")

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
  ["GET", "/attendance/shifts", route47],
  ["POST", "/attendance/shifts", route47],
  ["GET", "/attendance/totals", route48],
  ["GET", "/catalog/offerings", route50],
  ["POST", "/catalog/offerings", route50],
  ["DELETE", "/catalog/offerings/:offering", route49],
  ["GET", "/catalog/price-lists", route52],
  ["POST", "/catalog/price-lists", route52],
  ["DELETE", "/catalog/price-lists/:priceList", route51],
  ["GET", "/commerce/activities", route56],
  ["POST", "/commerce/activities", route56],
  ["GET", "/commerce/activities/counts", route54],
  ["GET", "/commerce/activities/summaries", route55],
  ["DELETE", "/commerce/activities/:activity", route53],
  ["GET", "/commerce/contracts", route58],
  ["POST", "/commerce/contracts", route58],
  ["GET", "/commerce/contracts/:contract/revisions/:revision/documents/:attachmentId", route57],
  ["GET", "/commerce/inventory/availability", route59],
  ["GET", "/commerce/inventory/dispatches", route60],
  ["POST", "/commerce/inventory/dispatches", route60],
  ["GET", "/commerce/inventory/items", route62],
  ["POST", "/commerce/inventory/items", route62],
  ["DELETE", "/commerce/inventory/items/:item", route61],
  ["GET", "/commerce/inventory/locations", route64],
  ["POST", "/commerce/inventory/locations", route64],
  ["DELETE", "/commerce/inventory/locations/:location", route63],
  ["GET", "/commerce/inventory/movements", route65],
  ["POST", "/commerce/inventory/movements", route65],
  ["GET", "/commerce/inventory/on-hand", route66],
  ["GET", "/commerce/inventory/stocktakes", route67],
  ["POST", "/commerce/inventory/stocktakes", route67],
  ["GET", "/commerce/inventory/valuation", route68],
  ["GET", "/commerce/opportunities", route75],
  ["POST", "/commerce/opportunities", route75],
  ["GET", "/commerce/opportunities/aggregate", route70],
  ["GET", "/commerce/opportunities/dashboard", route71],
  ["GET", "/commerce/opportunities/reports", route72],
  ["POST", "/commerce/opportunities/reports", route72],
  ["GET", "/commerce/opportunities/stages", route74],
  ["POST", "/commerce/opportunities/stages", route74],
  ["DELETE", "/commerce/opportunities/stages/:stage", route73],
  ["DELETE", "/commerce/opportunities/:opportunity", route69],
  ["GET", "/commerce/orders", route76],
  ["POST", "/commerce/orders", route76],
  ["GET", "/commerce/purchases", route77],
  ["POST", "/commerce/purchases", route77],
  ["GET", "/commerce/quotations", route78],
  ["POST", "/commerce/quotations", route78],
  ["GET", "/commerce/signatures", route80],
  ["POST", "/commerce/signatures", route80],
  ["GET", "/commerce/signatures/:signature/revisions/:revision/documents/:attachmentId", route79],
  ["GET", "/commerce/targets", route85],
  ["POST", "/commerce/targets", route85],
  ["GET", "/commerce/targets/snapshots", route84],
  ["POST", "/commerce/targets/snapshots", route84],
  ["DELETE", "/commerce/targets/snapshots/:snapshot", route83],
  ["DELETE", "/commerce/targets/:target", route82],
  ["GET", "/commerce/targets/:target/outlook", route81],
  ["GET", "/company/account-directory", route86],
  ["GET", "/company/account-employee-links", route87],
  ["POST", "/company/account-employee-links", route87],
  ["GET", "/company/application-requests", route96],
  ["POST", "/company/application-requests", route96],
  ["GET", "/company/application-requests/admin", route93],
  ["GET", "/company/application-requests/inbox", route94],
  ["GET", "/company/application-requests/me", route95],
  ["GET", "/company/application-requests/workflow-repairs", route97],
  ["GET", "/company/application-requests/:applicationRequest", route92],
  ["DELETE", "/company/application-requests/:applicationRequest", route92],
  ["POST", "/company/application-requests/:applicationRequest/approve", route88],
  ["POST", "/company/application-requests/:applicationRequest/reassign-workflow-step", route89],
  ["POST", "/company/application-requests/:applicationRequest/reject", route90],
  ["POST", "/company/application-requests/:applicationRequest/resubmit", route91],
  ["GET", "/company/application-templates", route100],
  ["POST", "/company/application-templates", route100],
  ["GET", "/company/application-templates/:code", route98],
  ["PUT", "/company/application-templates/:code", route98],
  ["DELETE", "/company/application-templates/:code", route98],
  ["GET", "/company/application-templates/:code/workflow", route99],
  ["PUT", "/company/application-templates/:code/workflow", route99],
  ["GET", "/company/approval-delegations", route102],
  ["POST", "/company/approval-delegations", route102],
  ["DELETE", "/company/approval-delegations/:approvalDelegation", route101],
  ["POST", "/company/audit-event-exports", route103],
  ["GET", "/company/audit-events", route105],
  ["GET", "/company/audit-events/:eventId", route104],
  ["POST", "/company/authority-resolutions", route106],
  ["POST", "/company/bootstrap", route107],
  ["GET", "/company/calendars", route110],
  ["POST", "/company/calendars", route110],
  ["GET", "/company/calendars/business-days", route109],
  ["DELETE", "/company/calendars/:calendar", route108],
  ["GET", "/company/capabilities", route111],
  ["GET", "/company/changes", route112],
  ["GET", "/company/current-profile", route113],
  ["GET", "/company/dashboard", route115],
  ["GET", "/company/dashboard/management", route114],
  ["GET", "/company/definitions", route116],
  ["POST", "/company/definitions", route116],
  ["GET", "/company/employee-directory", route118],
  ["GET", "/company/employee-directory/:code", route117],
  ["PUT", "/company/employee-directory/:code", route117],
  ["GET", "/company/employee-lifecycle/offboarding", route121],
  ["GET", "/company/employee-lifecycle/:code/events", route119],
  ["GET", "/company/employee-lifecycle/:code/state", route120],
  ["POST", "/company/employee-registrations", route122],
  ["GET", "/company/employees", route123],
  ["POST", "/company/employees", route123],
  ["GET", "/company/employment-start-corrections", route124],
  ["POST", "/company/employment-start-corrections", route124],
  ["GET", "/company/employments", route125],
  ["POST", "/company/employments", route125],
  ["POST", "/company/external-identity-imports", route126],
  ["GET", "/company/features", route127],
  ["GET", "/company/grade-assignment-history", route128],
  ["GET", "/company/inbox/counts", route129],
  ["GET", "/company/my-direct-reports", route130],
  ["GET", "/company/my-organization-units", route131],
  ["GET", "/company/my-profile", route132],
  ["PUT", "/company/my-profile", route132],
  ["GET", "/company/my-unit-access", route133],
  ["POST", "/company/notifications", route134],
  ["GET", "/company/officers", route135],
  ["POST", "/company/officers", route135],
  ["POST", "/company/organization-changes", route136],
  ["GET", "/company/organization-profile", route137],
  ["PUT", "/company/organization-profile", route137],
  ["GET", "/company/organization-snapshots", route138],
  ["GET", "/company/organization-tree", route139],
  ["GET", "/company/organization-units", route142],
  ["POST", "/company/organization-units", route142],
  ["GET", "/company/organization-units/:code", route141],
  ["PUT", "/company/organization-units/:code", route141],
  ["DELETE", "/company/organization-units/:code", route141],
  ["GET", "/company/organization-units/:code/members", route140],
  ["GET", "/company/people", route143],
  ["POST", "/company/people", route143],
  ["GET", "/company/person-external-accounts", route144],
  ["POST", "/company/person-external-accounts", route144],
  ["POST", "/company/personal-data-erasure-requests", route146],
  ["POST", "/company/personal-data-erasure-requests/:personalDataErasureRequest/execute", route145],
  ["GET", "/company/personnel-action-events", route147],
  ["POST", "/company/personnel-action-executions", route148],
  ["GET", "/company/personnel-action-requests", route149],
  ["POST", "/company/personnel-action-requests", route149],
  ["GET", "/company/personnel-actions", route150],
  ["GET", "/company/personnel-annotations", route151],
  ["GET", "/company/profile", route152],
  ["POST", "/company/profile", route152],
  ["GET", "/company/reporting-lines/:employeeCode", route153],
  ["GET", "/company/resource-history/:type/:resource", route154],
  ["GET", "/company/unit-roles", route155],
  ["GET", "/company/units", route160],
  ["POST", "/company/units", route160],
  ["GET", "/company/units/:unit", route159],
  ["PUT", "/company/units/:unit", route159],
  ["PUT", "/company/units/:unit/members/:account", route156],
  ["DELETE", "/company/units/:unit/members/:account", route156],
  ["PUT", "/company/units/:unit/privacy", route157],
  ["PUT", "/company/units/:unit/roles/:role", route158],
  ["DELETE", "/company/units/:unit/roles/:role", route158],
  ["GET", "/compliance/incident-deadlines", route161],
  ["GET", "/compliance/incidents", route167],
  ["POST", "/compliance/incidents", route167],
  ["GET", "/compliance/incidents/:incident", route166],
  ["GET", "/compliance/incidents/:incident/entries", route162],
  ["POST", "/compliance/incidents/:incident/entries", route162],
  ["POST", "/compliance/incidents/:incident/judgments", route163],
  ["POST", "/compliance/incidents/:incident/reminders", route164],
  ["POST", "/compliance/incidents/:incident/reports", route165],
  ["GET", "/compliance/privacy-notices", route168],
  ["POST", "/compliance/privacy-notices", route168],
  ["GET", "/compliance/privacy-provisions", route169],
  ["POST", "/compliance/privacy-provisions", route169],
  ["GET", "/compliance/privacy-requests", route174],
  ["POST", "/compliance/privacy-requests", route174],
  ["GET", "/compliance/privacy-requests/:privacyRequest/actions", route170],
  ["POST", "/compliance/privacy-requests/:privacyRequest/actions", route170],
  ["POST", "/compliance/privacy-requests/:privacyRequest/disclosures", route171],
  ["POST", "/compliance/privacy-requests/:privacyRequest/erasures", route172],
  ["GET", "/compliance/privacy-requests/:privacyRequest/verifications", route173],
  ["POST", "/compliance/privacy-requests/:privacyRequest/verifications", route173],
  ["GET", "/compliance/whistleblowing-access-events", route175],
  ["GET", "/compliance/whistleblowing-designations", route176],
  ["POST", "/compliance/whistleblowing-designations", route176],
  ["POST", "/compliance/whistleblowing-entries", route177],
  ["GET", "/compliance/whistleblowing-exclusions", route178],
  ["POST", "/compliance/whistleblowing-exclusions", route178],
  ["POST", "/compliance/whistleblowing-follow-ups", route179],
  ["GET", "/compliance/whistleblowing-handlers", route180],
  ["GET", "/compliance/whistleblowing-notices", route181],
  ["POST", "/compliance/whistleblowing-notices", route181],
  ["GET", "/compliance/whistleblowing-report-contents", route182],
  ["POST", "/compliance/whistleblowing-report-revisions", route183],
  ["GET", "/compliance/whistleblowing-reports", route184],
  ["POST", "/compliance/whistleblowing-submissions", route185],
  ["GET", "/compliance/whistleblowing-summaries", route186],
  ["GET", "/external/affiliations", route192],
  ["POST", "/external/affiliations", route192],
  ["DELETE", "/external/affiliations/:affiliation", route191],
  ["GET", "/external/affiliations/:affiliation/notes", route188],
  ["POST", "/external/affiliations/:affiliation/notes", route188],
  ["DELETE", "/external/affiliations/:affiliation/notes/:note", route187],
  ["GET", "/external/affiliations/:affiliation/roles", route190],
  ["POST", "/external/affiliations/:affiliation/roles", route190],
  ["DELETE", "/external/affiliations/:affiliation/roles/:role", route189],
  ["GET", "/external/bank-accounts", route194],
  ["POST", "/external/bank-accounts", route194],
  ["DELETE", "/external/bank-accounts/:bankAccount", route193],
  ["GET", "/external/contacts", route196],
  ["POST", "/external/contacts", route196],
  ["DELETE", "/external/contacts/:contact", route195],
  ["GET", "/external/counterparties", route198],
  ["POST", "/external/counterparties", route198],
  ["DELETE", "/external/counterparties/:counterparty", route197],
  ["GET", "/external/credit-limits", route200],
  ["POST", "/external/credit-limits", route200],
  ["GET", "/external/credit-limits/effective", route199],
  ["GET", "/external/organizations", route210],
  ["POST", "/external/organizations", route210],
  ["POST", "/external/organizations/registrations", route207],
  ["GET", "/external/organizations/relations", route209],
  ["POST", "/external/organizations/relations", route209],
  ["DELETE", "/external/organizations/relations/:relation", route208],
  ["DELETE", "/external/organizations/:organization", route206],
  ["GET", "/external/organizations/:organization/chart", route201],
  ["GET", "/external/organizations/:organization/departments", route203],
  ["POST", "/external/organizations/:organization/departments", route203],
  ["DELETE", "/external/organizations/:organization/departments/:department", route202],
  ["GET", "/external/organizations/:organization/notes", route205],
  ["POST", "/external/organizations/:organization/notes", route205],
  ["DELETE", "/external/organizations/:organization/notes/:note", route204],
  ["GET", "/external/people", route215],
  ["POST", "/external/people", route215],
  ["POST", "/external/people/registrations", route214],
  ["DELETE", "/external/people/:person", route213],
  ["GET", "/external/people/:person/notes", route212],
  ["POST", "/external/people/:person/notes", route212],
  ["DELETE", "/external/people/:person/notes/:note", route211],
  ["GET", "/external/screenings", route217],
  ["POST", "/external/screenings", route217],
  ["DELETE", "/external/screenings/:screening", route216],
  ["GET", "/goal/objectives", route223],
  ["POST", "/goal/objectives", route223],
  ["GET", "/goal/objectives/indicators", route220],
  ["POST", "/goal/objectives/indicators", route220],
  ["DELETE", "/goal/objectives/indicators/:indicator", route219],
  ["GET", "/goal/objectives/measurements", route222],
  ["POST", "/goal/objectives/measurements", route222],
  ["DELETE", "/goal/objectives/measurements/:measurement", route221],
  ["DELETE", "/goal/objectives/:objective", route218],
  ["GET", "/governance/meetings", route228],
  ["POST", "/governance/meetings", route228],
  ["GET", "/governance/meetings/:meeting", route227],
  ["POST", "/governance/meetings/:meeting/minutes", route224],
  ["POST", "/governance/meetings/:meeting/resolutions", route225],
  ["POST", "/governance/meetings/:meeting/signatures", route226],
  ["GET", "/governance/regulations", route233],
  ["POST", "/governance/regulations", route233],
  ["GET", "/governance/regulations/effective", route232],
  ["GET", "/governance/regulations/:regulation/acknowledgments", route229],
  ["POST", "/governance/regulations/:regulation/acknowledgments", route229],
  ["GET", "/governance/regulations/:regulation/events", route230],
  ["POST", "/governance/regulations/:regulation/events", route230],
  [
    "GET",
    "/governance/regulations/:regulation/revisions/:revision/documents/:attachmentId",
    route231,
  ],
  ["GET", "/governance/resolution-articles", route234],
  ["POST", "/governance/resolution-articles", route234],
  ["GET", "/governance/resolution-inspections", route235],
  ["POST", "/governance/resolution-inspections", route235],
  ["GET", "/governance/shareholder-classes", route236],
  ["POST", "/governance/shareholder-classes", route236],
  ["GET", "/governance/shareholder-inspections", route237],
  ["POST", "/governance/shareholder-inspections", route237],
  ["GET", "/governance/shareholder-movements", route238],
  ["POST", "/governance/shareholder-movements", route238],
  ["GET", "/governance/shareholder-register", route239],
  ["GET", "/governance/shareholders", route242],
  ["POST", "/governance/shareholders", route242],
  ["GET", "/governance/shareholders/:shareholder", route241],
  ["POST", "/governance/shareholders/:shareholder/links", route240],
  ["GET", "/governance/written-resolutions", route245],
  ["POST", "/governance/written-resolutions", route245],
  ["GET", "/governance/written-resolutions/:writtenResolution", route244],
  ["POST", "/governance/written-resolutions/:writtenResolution/consents", route243],
  ["GET", "/knowledge/announcements", route249],
  ["POST", "/knowledge/announcements", route249],
  ["DELETE", "/knowledge/announcements/:announcement", route248],
  ["GET", "/knowledge/announcements/:announcement/acknowledgments", route246],
  ["POST", "/knowledge/announcements/:announcement/acknowledgments", route246],
  ["POST", "/knowledge/announcements/:announcement/reminders", route247],
  ["GET", "/knowledge/documents", route251],
  ["POST", "/knowledge/documents", route251],
  ["DELETE", "/knowledge/documents/:document", route250],
  ["GET", "/knowledge/files", route255],
  ["POST", "/knowledge/files", route255],
  ["DELETE", "/knowledge/files/:file", route254],
  ["PUT", "/knowledge/files/:file/links/:type/:record", route252],
  ["DELETE", "/knowledge/files/:file/links/:type/:record", route252],
  ["GET", "/knowledge/files/:file/revisions/:revision/attachments/:attachmentId", route253],
  ["GET", "/marketing/campaigns", route261],
  ["POST", "/marketing/campaigns", route261],
  ["GET", "/marketing/campaigns/members", route259],
  ["POST", "/marketing/campaigns/members", route259],
  ["POST", "/marketing/campaigns/members/additions", route258],
  ["GET", "/marketing/campaigns/summaries", route260],
  ["DELETE", "/marketing/campaigns/:campaign", route257],
  ["DELETE", "/marketing/campaigns/:campaign/members/:type/:record", route256],
  ["GET", "/marketing/leads", route264],
  ["POST", "/marketing/leads", route264],
  ["DELETE", "/marketing/leads/:lead", route263],
  ["POST", "/marketing/leads/:lead/conversion", route262],
  ["GET", "/safety/accidents", route266],
  ["POST", "/safety/accidents", route266],
  ["GET", "/safety/accidents/reports", route265],
  ["POST", "/safety/accidents/reports", route265],
  ["GET", "/safety/committees", route268],
  ["POST", "/safety/committees", route268],
  ["GET", "/safety/committees/meetings", route267],
  ["POST", "/safety/committees/meetings", route267],
  ["GET", "/safety/driving/activities", route269],
  ["POST", "/safety/driving/activities", route269],
  ["GET", "/safety/driving/alcohol-checks", route270],
  ["POST", "/safety/driving/alcohol-checks", route270],
  ["GET", "/safety/driving/detectors", route271],
  ["POST", "/safety/driving/detectors", route271],
  ["GET", "/safety/driving/logs", route272],
  ["POST", "/safety/driving/logs", route272],
  ["GET", "/safety/driving/maintenances", route273],
  ["POST", "/safety/driving/maintenances", route273],
  ["GET", "/safety/driving/managers", route274],
  ["POST", "/safety/driving/managers", route274],
  ["GET", "/safety/health/access-events", route275],
  ["GET", "/safety/health/designations", route276],
  ["POST", "/safety/health/designations", route276],
  ["GET", "/safety/health/records", route278],
  ["POST", "/safety/health/records", route278],
  ["GET", "/safety/health/records/:record", route277],
  ["GET", "/support/feedback", route284],
  ["POST", "/support/feedback", route284],
  ["GET", "/support/feedback/labels", route283],
  ["POST", "/support/feedback/labels", route283],
  ["DELETE", "/support/feedback/labels/:label", route282],
  ["DELETE", "/support/feedback/:feedback", route281],
  ["POST", "/support/feedback/:feedback/changes", route279],
  ["GET", "/support/feedback/:feedback/replies", route280],
  ["POST", "/support/feedback/:feedback/replies", route280],
  ["GET", "/support/inquiries", route291],
  ["POST", "/support/inquiries", route291],
  ["GET", "/support/inquiries/assignees", route289],
  ["GET", "/support/inquiries/disclosure", route290],
  ["GET", "/support/inquiries/:inquiry/entries", route285],
  ["POST", "/support/inquiries/:inquiry/entries", route285],
  ["POST", "/support/inquiries/:inquiry/erasure", route286],
  ["GET", "/support/inquiries/:inquiry/harassment", route287],
  ["POST", "/support/inquiries/:inquiry/harassment", route287],
  ["GET", "/support/inquiries/:inquiry/links", route288],
  ["POST", "/support/inquiries/:inquiry/links", route288],
  ["GET", "/system/accounts", route299],
  ["POST", "/system/accounts", route299],
  ["GET", "/system/accounts/:accountId", route298],
  ["PATCH", "/system/accounts/:accountId", route298],
  ["GET", "/system/accounts/:accountId/identities", route293],
  ["POST", "/system/accounts/:accountId/identities", route293],
  ["GET", "/system/accounts/:accountId/identities/:identityId", route292],
  ["DELETE", "/system/accounts/:accountId/identities/:identityId", route292],
  ["POST", "/system/accounts/:accountId/passkey-enrollments", route294],
  ["PATCH", "/system/accounts/:accountId/password-credentials", route295],
  ["GET", "/system/accounts/:accountId/role-bindings", route297],
  ["POST", "/system/accounts/:accountId/role-bindings", route297],
  ["DELETE", "/system/accounts/:accountId/role-bindings/:bindingId", route296],
  ["GET", "/system/applications", route302],
  ["POST", "/system/applications", route302],
  ["PATCH", "/system/applications/:application", route301],
  ["GET", "/system/applications/:application/access", route300],
  ["POST", "/system/attachments", route307],
  ["POST", "/system/attachments/purge-unlinked", route306],
  ["GET", "/system/attachments/:attachmentId", route305],
  ["GET", "/system/attachments/:attachmentId/preservations", route304],
  ["POST", "/system/attachments/:attachmentId/preservations", route304],
  ["POST", "/system/attachments/:attachmentId/preservations/:preservationId/release", route303],
  ["GET", "/system/audit-disclosure-policies", route308],
  ["POST", "/system/audit-disclosure-policies", route308],
  ["GET", "/system/audit-events", route310],
  ["GET", "/system/audit-events/:eventId", route309],
  ["POST", "/system/auth/password/reset", route311],
  ["PATCH", "/system/auth/password/reset", route311],
  ["GET", "/system/batch-jobs", route312],
  ["POST", "/system/bootstrap", route313],
  ["GET", "/system/connectors", route315],
  ["POST", "/system/connectors", route315],
  ["PATCH", "/system/connectors/:connectorId", route314],
  ["GET", "/system/health", route316],
  ["POST", "/system/machine-sessions", route317],
  ["GET", "/system/notifications", route320],
  ["POST", "/system/notifications", route320],
  ["PATCH", "/system/notifications", route320],
  ["GET", "/system/notifications/messages", route319],
  ["POST", "/system/notifications/messages", route319],
  ["GET", "/system/notifications/unread-count", route321],
  ["GET", "/system/notifications/:notification", route318],
  ["PATCH", "/system/notifications/:notification", route318],
  ["DELETE", "/system/notifications/:notification", route318],
  ["GET", "/system/operation-controls", route322],
  ["POST", "/system/passkey-recoveries", route323],
  ["GET", "/system/permission-definitions", route324],
  ["GET", "/system/principals", route328],
  ["POST", "/system/principals", route328],
  ["GET", "/system/principals/:principalId", route327],
  ["PATCH", "/system/principals/:principalId", route327],
  ["GET", "/system/principals/:principalId/machine-credentials", route326],
  ["POST", "/system/principals/:principalId/machine-credentials", route326],
  ["DELETE", "/system/principals/:principalId/machine-credentials/:credentialId", route325],
  ["GET", "/system/roles", route330],
  ["POST", "/system/roles", route330],
  ["GET", "/system/roles/:roleId", route329],
  ["PATCH", "/system/roles/:roleId", route329],
  ["DELETE", "/system/roles/:roleId", route329],
  ["POST", "/system/step-up-grants", route331],
  ["GET", "/talent/development", route333],
  ["POST", "/talent/development", route333],
  ["DELETE", "/talent/development/:development", route332],
  ["GET", "/talent/meetings", route335],
  ["POST", "/talent/meetings", route335],
  ["DELETE", "/talent/meetings/:meeting", route334],
  ["GET", "/talent/recognition", route337],
  ["POST", "/talent/recognition", route337],
  ["DELETE", "/talent/recognition/:recognition", route336],
  ["GET", "/talent/recruitments/applications", route339],
  ["POST", "/talent/recruitments/applications", route339],
  [
    "GET",
    "/talent/recruitments/applications/:application/revisions/:revision/documents/:attachmentId",
    route338,
  ],
  ["GET", "/talent/recruitments/erasures", route340],
  ["POST", "/talent/recruitments/erasures", route340],
  ["GET", "/talent/recruitments/postings", route341],
  ["POST", "/talent/recruitments/postings", route341],
  ["GET", "/talent/responses", route343],
  ["POST", "/talent/responses", route343],
  ["DELETE", "/talent/responses/:response", route342],
  ["GET", "/talent/reviews/cycles", route345],
  ["POST", "/talent/reviews/cycles", route345],
  ["GET", "/talent/reviews/cycles/:cycle", route344],
  ["GET", "/talent/reviews/sheets", route349],
  ["POST", "/talent/reviews/sheets", route349],
  ["GET", "/talent/reviews/sheets/:sheet", route348],
  ["POST", "/talent/reviews/sheets/:sheet/commands", route346],
  ["GET", "/talent/reviews/sheets/:sheet/history", route347],
  ["GET", "/talent/surveys", route351],
  ["POST", "/talent/surveys", route351],
  ["DELETE", "/talent/surveys/:survey", route350],
  ["GET", "/work/plans/phases", route354],
  ["POST", "/work/plans/phases", route354],
  ["DELETE", "/work/plans/phases/:phase", route353],
  ["GET", "/work/plans/phases/:phase/impact", route352],
  ["GET", "/work/plans/reports", route356],
  ["POST", "/work/plans/reports", route356],
  ["DELETE", "/work/plans/reports/:report", route355],
  ["GET", "/work/projects", route359],
  ["POST", "/work/projects", route359],
  ["POST", "/work/projects/handovers", route358],
  ["DELETE", "/work/projects/:record", route357],
  ["GET", "/work/routines/definitions", route362],
  ["POST", "/work/routines/definitions", route362],
  ["DELETE", "/work/routines/definitions/:slug", route361],
  ["POST", "/work/routines/definitions/:slug/replacement", route360],
  ["GET", "/work/routines/runs", route364],
  ["POST", "/work/routines/runs", route364],
  ["DELETE", "/work/routines/runs/:run", route363],
  ["GET", "/work/tasks", route376],
  ["POST", "/work/tasks", route376],
  ["GET", "/work/tasks/:task", route375],
  ["DELETE", "/work/tasks/:task", route375],
  ["POST", "/work/tasks/:task/accept", route365],
  ["POST", "/work/tasks/:task/approve", route366],
  ["POST", "/work/tasks/:task/cancel", route367],
  ["GET", "/work/tasks/:task/evidence/:attachmentId", route368],
  ["POST", "/work/tasks/:task/handovers", route371],
  ["POST", "/work/tasks/:task/handovers/accept", route369],
  ["POST", "/work/tasks/:task/handovers/decline", route370],
  ["GET", "/work/tasks/:task/history", route372],
  ["POST", "/work/tasks/:task/results", route373],
  ["POST", "/work/tasks/:task/return", route374],
]

export function createRuntimeApp() {
  const app = createAppBase()
  for (const [method, path, load] of ROUTES) {
    app.on(method, path, lazyRouteHandlers(load, method, path))
  }
  return app
}
