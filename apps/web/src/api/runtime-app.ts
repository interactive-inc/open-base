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
const route60: RouteModuleLoader = () => import("@/routes/commerce.inventory.items")
const route59: RouteModuleLoader = () => import("@/routes/commerce.inventory.items.$item")
const route62: RouteModuleLoader = () => import("@/routes/commerce.inventory.locations")
const route61: RouteModuleLoader = () => import("@/routes/commerce.inventory.locations.$location")
const route63: RouteModuleLoader = () => import("@/routes/commerce.inventory.movements")
const route64: RouteModuleLoader = () => import("@/routes/commerce.inventory.on-hand")
const route65: RouteModuleLoader = () => import("@/routes/commerce.inventory.stocktakes")
const route66: RouteModuleLoader = () => import("@/routes/commerce.inventory.valuation")
const route73: RouteModuleLoader = () => import("@/routes/commerce.opportunities")
const route67: RouteModuleLoader = () => import("@/routes/commerce.opportunities.$opportunity")
const route68: RouteModuleLoader = () => import("@/routes/commerce.opportunities.aggregate")
const route69: RouteModuleLoader = () => import("@/routes/commerce.opportunities.dashboard")
const route70: RouteModuleLoader = () => import("@/routes/commerce.opportunities.reports")
const route72: RouteModuleLoader = () => import("@/routes/commerce.opportunities.stages")
const route71: RouteModuleLoader = () => import("@/routes/commerce.opportunities.stages.$stage")
const route74: RouteModuleLoader = () => import("@/routes/commerce.orders")
const route75: RouteModuleLoader = () => import("@/routes/commerce.purchases")
const route76: RouteModuleLoader = () => import("@/routes/commerce.quotations")
const route78: RouteModuleLoader = () => import("@/routes/commerce.signatures")
const route77: RouteModuleLoader = () =>
  import("@/routes/commerce.signatures.$signature.revisions.$revision.documents.$attachmentId")
const route83: RouteModuleLoader = () => import("@/routes/commerce.targets")
const route80: RouteModuleLoader = () => import("@/routes/commerce.targets.$target")
const route79: RouteModuleLoader = () => import("@/routes/commerce.targets.$target.outlook")
const route82: RouteModuleLoader = () => import("@/routes/commerce.targets.snapshots")
const route81: RouteModuleLoader = () => import("@/routes/commerce.targets.snapshots.$snapshot")
const route84: RouteModuleLoader = () => import("@/routes/company.account-directory")
const route85: RouteModuleLoader = () => import("@/routes/company.account-employee-links")
const route94: RouteModuleLoader = () => import("@/routes/company.application-requests")
const route90: RouteModuleLoader = () =>
  import("@/routes/company.application-requests.$applicationRequest")
const route86: RouteModuleLoader = () =>
  import("@/routes/company.application-requests.$applicationRequest.approve")
const route87: RouteModuleLoader = () =>
  import("@/routes/company.application-requests.$applicationRequest.reassign-workflow-step")
const route88: RouteModuleLoader = () =>
  import("@/routes/company.application-requests.$applicationRequest.reject")
const route89: RouteModuleLoader = () =>
  import("@/routes/company.application-requests.$applicationRequest.resubmit")
const route91: RouteModuleLoader = () => import("@/routes/company.application-requests.admin")
const route92: RouteModuleLoader = () => import("@/routes/company.application-requests.inbox")
const route93: RouteModuleLoader = () => import("@/routes/company.application-requests.me")
const route95: RouteModuleLoader = () =>
  import("@/routes/company.application-requests.workflow-repairs")
const route98: RouteModuleLoader = () => import("@/routes/company.application-templates")
const route96: RouteModuleLoader = () => import("@/routes/company.application-templates.$code")
const route97: RouteModuleLoader = () =>
  import("@/routes/company.application-templates.$code.workflow")
const route100: RouteModuleLoader = () => import("@/routes/company.approval-delegations")
const route99: RouteModuleLoader = () =>
  import("@/routes/company.approval-delegations.$approvalDelegation")
const route101: RouteModuleLoader = () => import("@/routes/company.audit-event-exports")
const route103: RouteModuleLoader = () => import("@/routes/company.audit-events")
const route102: RouteModuleLoader = () => import("@/routes/company.audit-events.$eventId")
const route104: RouteModuleLoader = () => import("@/routes/company.authority-resolutions")
const route105: RouteModuleLoader = () => import("@/routes/company.bootstrap")
const route108: RouteModuleLoader = () => import("@/routes/company.calendars")
const route106: RouteModuleLoader = () => import("@/routes/company.calendars.$calendar")
const route107: RouteModuleLoader = () => import("@/routes/company.calendars.business-days")
const route109: RouteModuleLoader = () => import("@/routes/company.capabilities")
const route110: RouteModuleLoader = () => import("@/routes/company.changes")
const route111: RouteModuleLoader = () => import("@/routes/company.current-profile")
const route113: RouteModuleLoader = () => import("@/routes/company.dashboard")
const route112: RouteModuleLoader = () => import("@/routes/company.dashboard.management")
const route114: RouteModuleLoader = () => import("@/routes/company.definitions")
const route116: RouteModuleLoader = () => import("@/routes/company.employee-directory")
const route115: RouteModuleLoader = () => import("@/routes/company.employee-directory.$code")
const route117: RouteModuleLoader = () => import("@/routes/company.employee-lifecycle.$code.events")
const route118: RouteModuleLoader = () => import("@/routes/company.employee-lifecycle.$code.state")
const route119: RouteModuleLoader = () => import("@/routes/company.employee-registrations")
const route120: RouteModuleLoader = () => import("@/routes/company.employees")
const route121: RouteModuleLoader = () => import("@/routes/company.employment-start-corrections")
const route122: RouteModuleLoader = () => import("@/routes/company.employments")
const route123: RouteModuleLoader = () => import("@/routes/company.external-identity-imports")
const route124: RouteModuleLoader = () => import("@/routes/company.features")
const route125: RouteModuleLoader = () => import("@/routes/company.grade-assignment-history")
const route126: RouteModuleLoader = () => import("@/routes/company.inbox.counts")
const route127: RouteModuleLoader = () => import("@/routes/company.my-direct-reports")
const route128: RouteModuleLoader = () => import("@/routes/company.my-organization-units")
const route129: RouteModuleLoader = () => import("@/routes/company.my-profile")
const route130: RouteModuleLoader = () => import("@/routes/company.my-unit-access")
const route131: RouteModuleLoader = () => import("@/routes/company.notifications")
const route132: RouteModuleLoader = () => import("@/routes/company.officers")
const route133: RouteModuleLoader = () => import("@/routes/company.organization-changes")
const route134: RouteModuleLoader = () => import("@/routes/company.organization-profile")
const route135: RouteModuleLoader = () => import("@/routes/company.organization-snapshots")
const route136: RouteModuleLoader = () => import("@/routes/company.organization-tree")
const route139: RouteModuleLoader = () => import("@/routes/company.organization-units")
const route138: RouteModuleLoader = () => import("@/routes/company.organization-units.$code")
const route137: RouteModuleLoader = () =>
  import("@/routes/company.organization-units.$code.members")
const route140: RouteModuleLoader = () => import("@/routes/company.people")
const route141: RouteModuleLoader = () => import("@/routes/company.person-external-accounts")
const route143: RouteModuleLoader = () => import("@/routes/company.personal-data-erasure-requests")
const route142: RouteModuleLoader = () =>
  import("@/routes/company.personal-data-erasure-requests.$personalDataErasureRequest.execute")
const route144: RouteModuleLoader = () => import("@/routes/company.personnel-action-events")
const route145: RouteModuleLoader = () => import("@/routes/company.personnel-action-executions")
const route146: RouteModuleLoader = () => import("@/routes/company.personnel-action-requests")
const route147: RouteModuleLoader = () => import("@/routes/company.personnel-actions")
const route148: RouteModuleLoader = () => import("@/routes/company.personnel-annotations")
const route149: RouteModuleLoader = () => import("@/routes/company.profile")
const route150: RouteModuleLoader = () => import("@/routes/company.reporting-lines.$employeeCode")
const route151: RouteModuleLoader = () =>
  import("@/routes/company.resource-history.$type.$resource")
const route152: RouteModuleLoader = () => import("@/routes/company.unit-roles")
const route157: RouteModuleLoader = () => import("@/routes/company.units")
const route156: RouteModuleLoader = () => import("@/routes/company.units.$unit")
const route153: RouteModuleLoader = () => import("@/routes/company.units.$unit.members.$account")
const route154: RouteModuleLoader = () => import("@/routes/company.units.$unit.privacy")
const route155: RouteModuleLoader = () => import("@/routes/company.units.$unit.roles.$role")
const route158: RouteModuleLoader = () => import("@/routes/compliance.incident-deadlines")
const route164: RouteModuleLoader = () => import("@/routes/compliance.incidents")
const route163: RouteModuleLoader = () => import("@/routes/compliance.incidents.$incident")
const route159: RouteModuleLoader = () => import("@/routes/compliance.incidents.$incident.entries")
const route160: RouteModuleLoader = () =>
  import("@/routes/compliance.incidents.$incident.judgments")
const route161: RouteModuleLoader = () =>
  import("@/routes/compliance.incidents.$incident.reminders")
const route162: RouteModuleLoader = () => import("@/routes/compliance.incidents.$incident.reports")
const route165: RouteModuleLoader = () => import("@/routes/compliance.privacy-notices")
const route166: RouteModuleLoader = () => import("@/routes/compliance.privacy-provisions")
const route171: RouteModuleLoader = () => import("@/routes/compliance.privacy-requests")
const route167: RouteModuleLoader = () =>
  import("@/routes/compliance.privacy-requests.$privacyRequest.actions")
const route168: RouteModuleLoader = () =>
  import("@/routes/compliance.privacy-requests.$privacyRequest.disclosures")
const route169: RouteModuleLoader = () =>
  import("@/routes/compliance.privacy-requests.$privacyRequest.erasures")
const route170: RouteModuleLoader = () =>
  import("@/routes/compliance.privacy-requests.$privacyRequest.verifications")
const route172: RouteModuleLoader = () => import("@/routes/compliance.whistleblowing-access-events")
const route173: RouteModuleLoader = () => import("@/routes/compliance.whistleblowing-designations")
const route174: RouteModuleLoader = () => import("@/routes/compliance.whistleblowing-entries")
const route175: RouteModuleLoader = () => import("@/routes/compliance.whistleblowing-exclusions")
const route176: RouteModuleLoader = () => import("@/routes/compliance.whistleblowing-follow-ups")
const route177: RouteModuleLoader = () => import("@/routes/compliance.whistleblowing-handlers")
const route178: RouteModuleLoader = () => import("@/routes/compliance.whistleblowing-notices")
const route179: RouteModuleLoader = () =>
  import("@/routes/compliance.whistleblowing-report-contents")
const route180: RouteModuleLoader = () =>
  import("@/routes/compliance.whistleblowing-report-revisions")
const route181: RouteModuleLoader = () => import("@/routes/compliance.whistleblowing-reports")
const route182: RouteModuleLoader = () => import("@/routes/compliance.whistleblowing-submissions")
const route183: RouteModuleLoader = () => import("@/routes/compliance.whistleblowing-summaries")
const route189: RouteModuleLoader = () => import("@/routes/external.affiliations")
const route188: RouteModuleLoader = () => import("@/routes/external.affiliations.$affiliation")
const route185: RouteModuleLoader = () =>
  import("@/routes/external.affiliations.$affiliation.notes")
const route184: RouteModuleLoader = () =>
  import("@/routes/external.affiliations.$affiliation.notes.$note")
const route187: RouteModuleLoader = () =>
  import("@/routes/external.affiliations.$affiliation.roles")
const route186: RouteModuleLoader = () =>
  import("@/routes/external.affiliations.$affiliation.roles.$role")
const route191: RouteModuleLoader = () => import("@/routes/external.bank-accounts")
const route190: RouteModuleLoader = () => import("@/routes/external.bank-accounts.$bankAccount")
const route193: RouteModuleLoader = () => import("@/routes/external.contacts")
const route192: RouteModuleLoader = () => import("@/routes/external.contacts.$contact")
const route195: RouteModuleLoader = () => import("@/routes/external.counterparties")
const route194: RouteModuleLoader = () => import("@/routes/external.counterparties.$counterparty")
const route197: RouteModuleLoader = () => import("@/routes/external.credit-limits")
const route196: RouteModuleLoader = () => import("@/routes/external.credit-limits.effective")
const route207: RouteModuleLoader = () => import("@/routes/external.organizations")
const route203: RouteModuleLoader = () => import("@/routes/external.organizations.$organization")
const route198: RouteModuleLoader = () =>
  import("@/routes/external.organizations.$organization.chart")
const route200: RouteModuleLoader = () =>
  import("@/routes/external.organizations.$organization.departments")
const route199: RouteModuleLoader = () =>
  import("@/routes/external.organizations.$organization.departments.$department")
const route202: RouteModuleLoader = () =>
  import("@/routes/external.organizations.$organization.notes")
const route201: RouteModuleLoader = () =>
  import("@/routes/external.organizations.$organization.notes.$note")
const route204: RouteModuleLoader = () => import("@/routes/external.organizations.registrations")
const route206: RouteModuleLoader = () => import("@/routes/external.organizations.relations")
const route205: RouteModuleLoader = () =>
  import("@/routes/external.organizations.relations.$relation")
const route212: RouteModuleLoader = () => import("@/routes/external.people")
const route210: RouteModuleLoader = () => import("@/routes/external.people.$person")
const route209: RouteModuleLoader = () => import("@/routes/external.people.$person.notes")
const route208: RouteModuleLoader = () => import("@/routes/external.people.$person.notes.$note")
const route211: RouteModuleLoader = () => import("@/routes/external.people.registrations")
const route214: RouteModuleLoader = () => import("@/routes/external.screenings")
const route213: RouteModuleLoader = () => import("@/routes/external.screenings.$screening")
const route220: RouteModuleLoader = () => import("@/routes/goal.objectives")
const route215: RouteModuleLoader = () => import("@/routes/goal.objectives.$objective")
const route217: RouteModuleLoader = () => import("@/routes/goal.objectives.indicators")
const route216: RouteModuleLoader = () => import("@/routes/goal.objectives.indicators.$indicator")
const route219: RouteModuleLoader = () => import("@/routes/goal.objectives.measurements")
const route218: RouteModuleLoader = () =>
  import("@/routes/goal.objectives.measurements.$measurement")
const route225: RouteModuleLoader = () => import("@/routes/governance.meetings")
const route224: RouteModuleLoader = () => import("@/routes/governance.meetings.$meeting")
const route221: RouteModuleLoader = () => import("@/routes/governance.meetings.$meeting.minutes")
const route222: RouteModuleLoader = () =>
  import("@/routes/governance.meetings.$meeting.resolutions")
const route223: RouteModuleLoader = () => import("@/routes/governance.meetings.$meeting.signatures")
const route230: RouteModuleLoader = () => import("@/routes/governance.regulations")
const route226: RouteModuleLoader = () =>
  import("@/routes/governance.regulations.$regulation.acknowledgments")
const route227: RouteModuleLoader = () =>
  import("@/routes/governance.regulations.$regulation.events")
const route228: RouteModuleLoader = () =>
  import("@/routes/governance.regulations.$regulation.revisions.$revision.documents.$attachmentId")
const route229: RouteModuleLoader = () => import("@/routes/governance.regulations.effective")
const route231: RouteModuleLoader = () => import("@/routes/governance.resolution-articles")
const route232: RouteModuleLoader = () => import("@/routes/governance.resolution-inspections")
const route233: RouteModuleLoader = () => import("@/routes/governance.shareholder-classes")
const route234: RouteModuleLoader = () => import("@/routes/governance.shareholder-inspections")
const route235: RouteModuleLoader = () => import("@/routes/governance.shareholder-movements")
const route236: RouteModuleLoader = () => import("@/routes/governance.shareholder-register")
const route239: RouteModuleLoader = () => import("@/routes/governance.shareholders")
const route238: RouteModuleLoader = () => import("@/routes/governance.shareholders.$shareholder")
const route237: RouteModuleLoader = () =>
  import("@/routes/governance.shareholders.$shareholder.links")
const route242: RouteModuleLoader = () => import("@/routes/governance.written-resolutions")
const route241: RouteModuleLoader = () =>
  import("@/routes/governance.written-resolutions.$writtenResolution")
const route240: RouteModuleLoader = () =>
  import("@/routes/governance.written-resolutions.$writtenResolution.consents")
const route246: RouteModuleLoader = () => import("@/routes/knowledge.announcements")
const route245: RouteModuleLoader = () => import("@/routes/knowledge.announcements.$announcement")
const route243: RouteModuleLoader = () =>
  import("@/routes/knowledge.announcements.$announcement.acknowledgments")
const route244: RouteModuleLoader = () =>
  import("@/routes/knowledge.announcements.$announcement.reminders")
const route248: RouteModuleLoader = () => import("@/routes/knowledge.documents")
const route247: RouteModuleLoader = () => import("@/routes/knowledge.documents.$document")
const route252: RouteModuleLoader = () => import("@/routes/knowledge.files")
const route251: RouteModuleLoader = () => import("@/routes/knowledge.files.$file")
const route249: RouteModuleLoader = () =>
  import("@/routes/knowledge.files.$file.links.$type.$record")
const route250: RouteModuleLoader = () =>
  import("@/routes/knowledge.files.$file.revisions.$revision.attachments.$attachmentId")
const route258: RouteModuleLoader = () => import("@/routes/marketing.campaigns")
const route254: RouteModuleLoader = () => import("@/routes/marketing.campaigns.$campaign")
const route253: RouteModuleLoader = () =>
  import("@/routes/marketing.campaigns.$campaign.members.$type.$record")
const route256: RouteModuleLoader = () => import("@/routes/marketing.campaigns.members")
const route255: RouteModuleLoader = () => import("@/routes/marketing.campaigns.members.additions")
const route257: RouteModuleLoader = () => import("@/routes/marketing.campaigns.summaries")
const route261: RouteModuleLoader = () => import("@/routes/marketing.leads")
const route260: RouteModuleLoader = () => import("@/routes/marketing.leads.$lead")
const route259: RouteModuleLoader = () => import("@/routes/marketing.leads.$lead.conversion")
const route263: RouteModuleLoader = () => import("@/routes/safety.accidents")
const route262: RouteModuleLoader = () => import("@/routes/safety.accidents.reports")
const route265: RouteModuleLoader = () => import("@/routes/safety.committees")
const route264: RouteModuleLoader = () => import("@/routes/safety.committees.meetings")
const route266: RouteModuleLoader = () => import("@/routes/safety.driving.activities")
const route267: RouteModuleLoader = () => import("@/routes/safety.driving.alcohol-checks")
const route268: RouteModuleLoader = () => import("@/routes/safety.driving.detectors")
const route269: RouteModuleLoader = () => import("@/routes/safety.driving.logs")
const route270: RouteModuleLoader = () => import("@/routes/safety.driving.maintenances")
const route271: RouteModuleLoader = () => import("@/routes/safety.driving.managers")
const route272: RouteModuleLoader = () => import("@/routes/safety.health.access-events")
const route273: RouteModuleLoader = () => import("@/routes/safety.health.designations")
const route275: RouteModuleLoader = () => import("@/routes/safety.health.records")
const route274: RouteModuleLoader = () => import("@/routes/safety.health.records.$record")
const route281: RouteModuleLoader = () => import("@/routes/support.feedback")
const route278: RouteModuleLoader = () => import("@/routes/support.feedback.$feedback")
const route276: RouteModuleLoader = () => import("@/routes/support.feedback.$feedback.changes")
const route277: RouteModuleLoader = () => import("@/routes/support.feedback.$feedback.replies")
const route280: RouteModuleLoader = () => import("@/routes/support.feedback.labels")
const route279: RouteModuleLoader = () => import("@/routes/support.feedback.labels.$label")
const route288: RouteModuleLoader = () => import("@/routes/support.inquiries")
const route282: RouteModuleLoader = () => import("@/routes/support.inquiries.$inquiry.entries")
const route283: RouteModuleLoader = () => import("@/routes/support.inquiries.$inquiry.erasure")
const route284: RouteModuleLoader = () => import("@/routes/support.inquiries.$inquiry.harassment")
const route285: RouteModuleLoader = () => import("@/routes/support.inquiries.$inquiry.links")
const route286: RouteModuleLoader = () => import("@/routes/support.inquiries.assignees")
const route287: RouteModuleLoader = () => import("@/routes/support.inquiries.disclosure")
const route296: RouteModuleLoader = () => import("@/routes/system.accounts")
const route295: RouteModuleLoader = () => import("@/routes/system.accounts.$accountId")
const route290: RouteModuleLoader = () => import("@/routes/system.accounts.$accountId.identities")
const route289: RouteModuleLoader = () =>
  import("@/routes/system.accounts.$accountId.identities.$identityId")
const route291: RouteModuleLoader = () =>
  import("@/routes/system.accounts.$accountId.passkey-enrollments")
const route292: RouteModuleLoader = () =>
  import("@/routes/system.accounts.$accountId.password-credentials")
const route294: RouteModuleLoader = () =>
  import("@/routes/system.accounts.$accountId.role-bindings")
const route293: RouteModuleLoader = () =>
  import("@/routes/system.accounts.$accountId.role-bindings.$bindingId")
const route299: RouteModuleLoader = () => import("@/routes/system.applications")
const route298: RouteModuleLoader = () => import("@/routes/system.applications.$application")
const route297: RouteModuleLoader = () => import("@/routes/system.applications.$application.access")
const route304: RouteModuleLoader = () => import("@/routes/system.attachments")
const route302: RouteModuleLoader = () => import("@/routes/system.attachments.$attachmentId")
const route301: RouteModuleLoader = () =>
  import("@/routes/system.attachments.$attachmentId.preservations")
const route300: RouteModuleLoader = () =>
  import("@/routes/system.attachments.$attachmentId.preservations.$preservationId.release")
const route303: RouteModuleLoader = () => import("@/routes/system.attachments.purge-unlinked")
const route305: RouteModuleLoader = () => import("@/routes/system.audit-disclosure-policies")
const route307: RouteModuleLoader = () => import("@/routes/system.audit-events")
const route306: RouteModuleLoader = () => import("@/routes/system.audit-events.$eventId")
const route308: RouteModuleLoader = () => import("@/routes/system.auth.password.reset")
const route309: RouteModuleLoader = () => import("@/routes/system.batch-jobs")
const route310: RouteModuleLoader = () => import("@/routes/system.bootstrap")
const route312: RouteModuleLoader = () => import("@/routes/system.connectors")
const route311: RouteModuleLoader = () => import("@/routes/system.connectors.$connectorId")
const route313: RouteModuleLoader = () => import("@/routes/system.health")
const route314: RouteModuleLoader = () => import("@/routes/system.machine-sessions")
const route317: RouteModuleLoader = () => import("@/routes/system.notifications")
const route315: RouteModuleLoader = () => import("@/routes/system.notifications.$notification")
const route316: RouteModuleLoader = () => import("@/routes/system.notifications.messages")
const route318: RouteModuleLoader = () => import("@/routes/system.notifications.unread-count")
const route319: RouteModuleLoader = () => import("@/routes/system.operation-controls")
const route320: RouteModuleLoader = () => import("@/routes/system.passkey-recoveries")
const route321: RouteModuleLoader = () => import("@/routes/system.permission-definitions")
const route325: RouteModuleLoader = () => import("@/routes/system.principals")
const route324: RouteModuleLoader = () => import("@/routes/system.principals.$principalId")
const route323: RouteModuleLoader = () =>
  import("@/routes/system.principals.$principalId.machine-credentials")
const route322: RouteModuleLoader = () =>
  import("@/routes/system.principals.$principalId.machine-credentials.$credentialId")
const route327: RouteModuleLoader = () => import("@/routes/system.roles")
const route326: RouteModuleLoader = () => import("@/routes/system.roles.$roleId")
const route328: RouteModuleLoader = () => import("@/routes/system.step-up-grants")
const route330: RouteModuleLoader = () => import("@/routes/talent.development")
const route329: RouteModuleLoader = () => import("@/routes/talent.development.$development")
const route332: RouteModuleLoader = () => import("@/routes/talent.meetings")
const route331: RouteModuleLoader = () => import("@/routes/talent.meetings.$meeting")
const route334: RouteModuleLoader = () => import("@/routes/talent.recognition")
const route333: RouteModuleLoader = () => import("@/routes/talent.recognition.$recognition")
const route336: RouteModuleLoader = () => import("@/routes/talent.recruitments.applications")
const route335: RouteModuleLoader = () =>
  import("@/routes/talent.recruitments.applications.$application.revisions.$revision.documents.$attachmentId")
const route337: RouteModuleLoader = () => import("@/routes/talent.recruitments.erasures")
const route338: RouteModuleLoader = () => import("@/routes/talent.recruitments.postings")
const route340: RouteModuleLoader = () => import("@/routes/talent.responses")
const route339: RouteModuleLoader = () => import("@/routes/talent.responses.$response")
const route342: RouteModuleLoader = () => import("@/routes/talent.reviews.cycles")
const route341: RouteModuleLoader = () => import("@/routes/talent.reviews.cycles.$cycle")
const route346: RouteModuleLoader = () => import("@/routes/talent.reviews.sheets")
const route345: RouteModuleLoader = () => import("@/routes/talent.reviews.sheets.$sheet")
const route343: RouteModuleLoader = () => import("@/routes/talent.reviews.sheets.$sheet.commands")
const route344: RouteModuleLoader = () => import("@/routes/talent.reviews.sheets.$sheet.history")
const route348: RouteModuleLoader = () => import("@/routes/talent.surveys")
const route347: RouteModuleLoader = () => import("@/routes/talent.surveys.$survey")
const route351: RouteModuleLoader = () => import("@/routes/work.plans.phases")
const route350: RouteModuleLoader = () => import("@/routes/work.plans.phases.$phase")
const route349: RouteModuleLoader = () => import("@/routes/work.plans.phases.$phase.impact")
const route353: RouteModuleLoader = () => import("@/routes/work.plans.reports")
const route352: RouteModuleLoader = () => import("@/routes/work.plans.reports.$report")
const route355: RouteModuleLoader = () => import("@/routes/work.projects")
const route354: RouteModuleLoader = () => import("@/routes/work.projects.$record")
const route358: RouteModuleLoader = () => import("@/routes/work.routines.definitions")
const route357: RouteModuleLoader = () => import("@/routes/work.routines.definitions.$slug")
const route356: RouteModuleLoader = () =>
  import("@/routes/work.routines.definitions.$slug.replacement")
const route360: RouteModuleLoader = () => import("@/routes/work.routines.runs")
const route359: RouteModuleLoader = () => import("@/routes/work.routines.runs.$run")
const route372: RouteModuleLoader = () => import("@/routes/work.tasks")
const route371: RouteModuleLoader = () => import("@/routes/work.tasks.$task")
const route361: RouteModuleLoader = () => import("@/routes/work.tasks.$task.accept")
const route362: RouteModuleLoader = () => import("@/routes/work.tasks.$task.approve")
const route363: RouteModuleLoader = () => import("@/routes/work.tasks.$task.cancel")
const route364: RouteModuleLoader = () => import("@/routes/work.tasks.$task.evidence.$attachmentId")
const route367: RouteModuleLoader = () => import("@/routes/work.tasks.$task.handovers")
const route365: RouteModuleLoader = () => import("@/routes/work.tasks.$task.handovers.accept")
const route366: RouteModuleLoader = () => import("@/routes/work.tasks.$task.handovers.decline")
const route368: RouteModuleLoader = () => import("@/routes/work.tasks.$task.history")
const route369: RouteModuleLoader = () => import("@/routes/work.tasks.$task.results")
const route370: RouteModuleLoader = () => import("@/routes/work.tasks.$task.return")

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
  ["GET", "/commerce/inventory/items", route60],
  ["POST", "/commerce/inventory/items", route60],
  ["DELETE", "/commerce/inventory/items/:item", route59],
  ["GET", "/commerce/inventory/locations", route62],
  ["POST", "/commerce/inventory/locations", route62],
  ["DELETE", "/commerce/inventory/locations/:location", route61],
  ["GET", "/commerce/inventory/movements", route63],
  ["POST", "/commerce/inventory/movements", route63],
  ["GET", "/commerce/inventory/on-hand", route64],
  ["GET", "/commerce/inventory/stocktakes", route65],
  ["POST", "/commerce/inventory/stocktakes", route65],
  ["GET", "/commerce/inventory/valuation", route66],
  ["GET", "/commerce/opportunities", route73],
  ["POST", "/commerce/opportunities", route73],
  ["GET", "/commerce/opportunities/aggregate", route68],
  ["GET", "/commerce/opportunities/dashboard", route69],
  ["GET", "/commerce/opportunities/reports", route70],
  ["POST", "/commerce/opportunities/reports", route70],
  ["GET", "/commerce/opportunities/stages", route72],
  ["POST", "/commerce/opportunities/stages", route72],
  ["DELETE", "/commerce/opportunities/stages/:stage", route71],
  ["DELETE", "/commerce/opportunities/:opportunity", route67],
  ["GET", "/commerce/orders", route74],
  ["POST", "/commerce/orders", route74],
  ["GET", "/commerce/purchases", route75],
  ["POST", "/commerce/purchases", route75],
  ["GET", "/commerce/quotations", route76],
  ["POST", "/commerce/quotations", route76],
  ["GET", "/commerce/signatures", route78],
  ["POST", "/commerce/signatures", route78],
  ["GET", "/commerce/signatures/:signature/revisions/:revision/documents/:attachmentId", route77],
  ["GET", "/commerce/targets", route83],
  ["POST", "/commerce/targets", route83],
  ["GET", "/commerce/targets/snapshots", route82],
  ["POST", "/commerce/targets/snapshots", route82],
  ["DELETE", "/commerce/targets/snapshots/:snapshot", route81],
  ["DELETE", "/commerce/targets/:target", route80],
  ["GET", "/commerce/targets/:target/outlook", route79],
  ["GET", "/company/account-directory", route84],
  ["GET", "/company/account-employee-links", route85],
  ["POST", "/company/account-employee-links", route85],
  ["GET", "/company/application-requests", route94],
  ["POST", "/company/application-requests", route94],
  ["GET", "/company/application-requests/admin", route91],
  ["GET", "/company/application-requests/inbox", route92],
  ["GET", "/company/application-requests/me", route93],
  ["GET", "/company/application-requests/workflow-repairs", route95],
  ["GET", "/company/application-requests/:applicationRequest", route90],
  ["DELETE", "/company/application-requests/:applicationRequest", route90],
  ["POST", "/company/application-requests/:applicationRequest/approve", route86],
  ["POST", "/company/application-requests/:applicationRequest/reassign-workflow-step", route87],
  ["POST", "/company/application-requests/:applicationRequest/reject", route88],
  ["POST", "/company/application-requests/:applicationRequest/resubmit", route89],
  ["GET", "/company/application-templates", route98],
  ["POST", "/company/application-templates", route98],
  ["GET", "/company/application-templates/:code", route96],
  ["PUT", "/company/application-templates/:code", route96],
  ["DELETE", "/company/application-templates/:code", route96],
  ["GET", "/company/application-templates/:code/workflow", route97],
  ["PUT", "/company/application-templates/:code/workflow", route97],
  ["GET", "/company/approval-delegations", route100],
  ["POST", "/company/approval-delegations", route100],
  ["DELETE", "/company/approval-delegations/:approvalDelegation", route99],
  ["POST", "/company/audit-event-exports", route101],
  ["GET", "/company/audit-events", route103],
  ["GET", "/company/audit-events/:eventId", route102],
  ["POST", "/company/authority-resolutions", route104],
  ["POST", "/company/bootstrap", route105],
  ["GET", "/company/calendars", route108],
  ["POST", "/company/calendars", route108],
  ["GET", "/company/calendars/business-days", route107],
  ["DELETE", "/company/calendars/:calendar", route106],
  ["GET", "/company/capabilities", route109],
  ["GET", "/company/changes", route110],
  ["GET", "/company/current-profile", route111],
  ["GET", "/company/dashboard", route113],
  ["GET", "/company/dashboard/management", route112],
  ["GET", "/company/definitions", route114],
  ["POST", "/company/definitions", route114],
  ["GET", "/company/employee-directory", route116],
  ["GET", "/company/employee-directory/:code", route115],
  ["PUT", "/company/employee-directory/:code", route115],
  ["GET", "/company/employee-lifecycle/:code/events", route117],
  ["GET", "/company/employee-lifecycle/:code/state", route118],
  ["POST", "/company/employee-registrations", route119],
  ["GET", "/company/employees", route120],
  ["POST", "/company/employees", route120],
  ["GET", "/company/employment-start-corrections", route121],
  ["POST", "/company/employment-start-corrections", route121],
  ["GET", "/company/employments", route122],
  ["POST", "/company/employments", route122],
  ["POST", "/company/external-identity-imports", route123],
  ["GET", "/company/features", route124],
  ["GET", "/company/grade-assignment-history", route125],
  ["GET", "/company/inbox/counts", route126],
  ["GET", "/company/my-direct-reports", route127],
  ["GET", "/company/my-organization-units", route128],
  ["GET", "/company/my-profile", route129],
  ["PUT", "/company/my-profile", route129],
  ["GET", "/company/my-unit-access", route130],
  ["POST", "/company/notifications", route131],
  ["GET", "/company/officers", route132],
  ["POST", "/company/officers", route132],
  ["POST", "/company/organization-changes", route133],
  ["GET", "/company/organization-profile", route134],
  ["PUT", "/company/organization-profile", route134],
  ["GET", "/company/organization-snapshots", route135],
  ["GET", "/company/organization-tree", route136],
  ["GET", "/company/organization-units", route139],
  ["POST", "/company/organization-units", route139],
  ["GET", "/company/organization-units/:code", route138],
  ["PUT", "/company/organization-units/:code", route138],
  ["DELETE", "/company/organization-units/:code", route138],
  ["GET", "/company/organization-units/:code/members", route137],
  ["GET", "/company/people", route140],
  ["POST", "/company/people", route140],
  ["GET", "/company/person-external-accounts", route141],
  ["POST", "/company/person-external-accounts", route141],
  ["POST", "/company/personal-data-erasure-requests", route143],
  ["POST", "/company/personal-data-erasure-requests/:personalDataErasureRequest/execute", route142],
  ["GET", "/company/personnel-action-events", route144],
  ["POST", "/company/personnel-action-executions", route145],
  ["GET", "/company/personnel-action-requests", route146],
  ["POST", "/company/personnel-action-requests", route146],
  ["GET", "/company/personnel-actions", route147],
  ["GET", "/company/personnel-annotations", route148],
  ["GET", "/company/profile", route149],
  ["POST", "/company/profile", route149],
  ["GET", "/company/reporting-lines/:employeeCode", route150],
  ["GET", "/company/resource-history/:type/:resource", route151],
  ["GET", "/company/unit-roles", route152],
  ["GET", "/company/units", route157],
  ["POST", "/company/units", route157],
  ["GET", "/company/units/:unit", route156],
  ["PUT", "/company/units/:unit", route156],
  ["PUT", "/company/units/:unit/members/:account", route153],
  ["DELETE", "/company/units/:unit/members/:account", route153],
  ["PUT", "/company/units/:unit/privacy", route154],
  ["PUT", "/company/units/:unit/roles/:role", route155],
  ["DELETE", "/company/units/:unit/roles/:role", route155],
  ["GET", "/compliance/incident-deadlines", route158],
  ["GET", "/compliance/incidents", route164],
  ["POST", "/compliance/incidents", route164],
  ["GET", "/compliance/incidents/:incident", route163],
  ["GET", "/compliance/incidents/:incident/entries", route159],
  ["POST", "/compliance/incidents/:incident/entries", route159],
  ["POST", "/compliance/incidents/:incident/judgments", route160],
  ["POST", "/compliance/incidents/:incident/reminders", route161],
  ["POST", "/compliance/incidents/:incident/reports", route162],
  ["GET", "/compliance/privacy-notices", route165],
  ["POST", "/compliance/privacy-notices", route165],
  ["GET", "/compliance/privacy-provisions", route166],
  ["POST", "/compliance/privacy-provisions", route166],
  ["GET", "/compliance/privacy-requests", route171],
  ["POST", "/compliance/privacy-requests", route171],
  ["GET", "/compliance/privacy-requests/:privacyRequest/actions", route167],
  ["POST", "/compliance/privacy-requests/:privacyRequest/actions", route167],
  ["POST", "/compliance/privacy-requests/:privacyRequest/disclosures", route168],
  ["POST", "/compliance/privacy-requests/:privacyRequest/erasures", route169],
  ["GET", "/compliance/privacy-requests/:privacyRequest/verifications", route170],
  ["POST", "/compliance/privacy-requests/:privacyRequest/verifications", route170],
  ["GET", "/compliance/whistleblowing-access-events", route172],
  ["GET", "/compliance/whistleblowing-designations", route173],
  ["POST", "/compliance/whistleblowing-designations", route173],
  ["POST", "/compliance/whistleblowing-entries", route174],
  ["GET", "/compliance/whistleblowing-exclusions", route175],
  ["POST", "/compliance/whistleblowing-exclusions", route175],
  ["POST", "/compliance/whistleblowing-follow-ups", route176],
  ["GET", "/compliance/whistleblowing-handlers", route177],
  ["GET", "/compliance/whistleblowing-notices", route178],
  ["POST", "/compliance/whistleblowing-notices", route178],
  ["GET", "/compliance/whistleblowing-report-contents", route179],
  ["POST", "/compliance/whistleblowing-report-revisions", route180],
  ["GET", "/compliance/whistleblowing-reports", route181],
  ["POST", "/compliance/whistleblowing-submissions", route182],
  ["GET", "/compliance/whistleblowing-summaries", route183],
  ["GET", "/external/affiliations", route189],
  ["POST", "/external/affiliations", route189],
  ["DELETE", "/external/affiliations/:affiliation", route188],
  ["GET", "/external/affiliations/:affiliation/notes", route185],
  ["POST", "/external/affiliations/:affiliation/notes", route185],
  ["DELETE", "/external/affiliations/:affiliation/notes/:note", route184],
  ["GET", "/external/affiliations/:affiliation/roles", route187],
  ["POST", "/external/affiliations/:affiliation/roles", route187],
  ["DELETE", "/external/affiliations/:affiliation/roles/:role", route186],
  ["GET", "/external/bank-accounts", route191],
  ["POST", "/external/bank-accounts", route191],
  ["DELETE", "/external/bank-accounts/:bankAccount", route190],
  ["GET", "/external/contacts", route193],
  ["POST", "/external/contacts", route193],
  ["DELETE", "/external/contacts/:contact", route192],
  ["GET", "/external/counterparties", route195],
  ["POST", "/external/counterparties", route195],
  ["DELETE", "/external/counterparties/:counterparty", route194],
  ["GET", "/external/credit-limits", route197],
  ["POST", "/external/credit-limits", route197],
  ["GET", "/external/credit-limits/effective", route196],
  ["GET", "/external/organizations", route207],
  ["POST", "/external/organizations", route207],
  ["POST", "/external/organizations/registrations", route204],
  ["GET", "/external/organizations/relations", route206],
  ["POST", "/external/organizations/relations", route206],
  ["DELETE", "/external/organizations/relations/:relation", route205],
  ["DELETE", "/external/organizations/:organization", route203],
  ["GET", "/external/organizations/:organization/chart", route198],
  ["GET", "/external/organizations/:organization/departments", route200],
  ["POST", "/external/organizations/:organization/departments", route200],
  ["DELETE", "/external/organizations/:organization/departments/:department", route199],
  ["GET", "/external/organizations/:organization/notes", route202],
  ["POST", "/external/organizations/:organization/notes", route202],
  ["DELETE", "/external/organizations/:organization/notes/:note", route201],
  ["GET", "/external/people", route212],
  ["POST", "/external/people", route212],
  ["POST", "/external/people/registrations", route211],
  ["DELETE", "/external/people/:person", route210],
  ["GET", "/external/people/:person/notes", route209],
  ["POST", "/external/people/:person/notes", route209],
  ["DELETE", "/external/people/:person/notes/:note", route208],
  ["GET", "/external/screenings", route214],
  ["POST", "/external/screenings", route214],
  ["DELETE", "/external/screenings/:screening", route213],
  ["GET", "/goal/objectives", route220],
  ["POST", "/goal/objectives", route220],
  ["GET", "/goal/objectives/indicators", route217],
  ["POST", "/goal/objectives/indicators", route217],
  ["DELETE", "/goal/objectives/indicators/:indicator", route216],
  ["GET", "/goal/objectives/measurements", route219],
  ["POST", "/goal/objectives/measurements", route219],
  ["DELETE", "/goal/objectives/measurements/:measurement", route218],
  ["DELETE", "/goal/objectives/:objective", route215],
  ["GET", "/governance/meetings", route225],
  ["POST", "/governance/meetings", route225],
  ["GET", "/governance/meetings/:meeting", route224],
  ["POST", "/governance/meetings/:meeting/minutes", route221],
  ["POST", "/governance/meetings/:meeting/resolutions", route222],
  ["POST", "/governance/meetings/:meeting/signatures", route223],
  ["GET", "/governance/regulations", route230],
  ["POST", "/governance/regulations", route230],
  ["GET", "/governance/regulations/effective", route229],
  ["GET", "/governance/regulations/:regulation/acknowledgments", route226],
  ["POST", "/governance/regulations/:regulation/acknowledgments", route226],
  ["GET", "/governance/regulations/:regulation/events", route227],
  ["POST", "/governance/regulations/:regulation/events", route227],
  [
    "GET",
    "/governance/regulations/:regulation/revisions/:revision/documents/:attachmentId",
    route228,
  ],
  ["GET", "/governance/resolution-articles", route231],
  ["POST", "/governance/resolution-articles", route231],
  ["GET", "/governance/resolution-inspections", route232],
  ["POST", "/governance/resolution-inspections", route232],
  ["GET", "/governance/shareholder-classes", route233],
  ["POST", "/governance/shareholder-classes", route233],
  ["GET", "/governance/shareholder-inspections", route234],
  ["POST", "/governance/shareholder-inspections", route234],
  ["GET", "/governance/shareholder-movements", route235],
  ["POST", "/governance/shareholder-movements", route235],
  ["GET", "/governance/shareholder-register", route236],
  ["GET", "/governance/shareholders", route239],
  ["POST", "/governance/shareholders", route239],
  ["GET", "/governance/shareholders/:shareholder", route238],
  ["POST", "/governance/shareholders/:shareholder/links", route237],
  ["GET", "/governance/written-resolutions", route242],
  ["POST", "/governance/written-resolutions", route242],
  ["GET", "/governance/written-resolutions/:writtenResolution", route241],
  ["POST", "/governance/written-resolutions/:writtenResolution/consents", route240],
  ["GET", "/knowledge/announcements", route246],
  ["POST", "/knowledge/announcements", route246],
  ["DELETE", "/knowledge/announcements/:announcement", route245],
  ["GET", "/knowledge/announcements/:announcement/acknowledgments", route243],
  ["POST", "/knowledge/announcements/:announcement/acknowledgments", route243],
  ["POST", "/knowledge/announcements/:announcement/reminders", route244],
  ["GET", "/knowledge/documents", route248],
  ["POST", "/knowledge/documents", route248],
  ["DELETE", "/knowledge/documents/:document", route247],
  ["GET", "/knowledge/files", route252],
  ["POST", "/knowledge/files", route252],
  ["DELETE", "/knowledge/files/:file", route251],
  ["PUT", "/knowledge/files/:file/links/:type/:record", route249],
  ["DELETE", "/knowledge/files/:file/links/:type/:record", route249],
  ["GET", "/knowledge/files/:file/revisions/:revision/attachments/:attachmentId", route250],
  ["GET", "/marketing/campaigns", route258],
  ["POST", "/marketing/campaigns", route258],
  ["GET", "/marketing/campaigns/members", route256],
  ["POST", "/marketing/campaigns/members", route256],
  ["POST", "/marketing/campaigns/members/additions", route255],
  ["GET", "/marketing/campaigns/summaries", route257],
  ["DELETE", "/marketing/campaigns/:campaign", route254],
  ["DELETE", "/marketing/campaigns/:campaign/members/:type/:record", route253],
  ["GET", "/marketing/leads", route261],
  ["POST", "/marketing/leads", route261],
  ["DELETE", "/marketing/leads/:lead", route260],
  ["POST", "/marketing/leads/:lead/conversion", route259],
  ["GET", "/safety/accidents", route263],
  ["POST", "/safety/accidents", route263],
  ["GET", "/safety/accidents/reports", route262],
  ["POST", "/safety/accidents/reports", route262],
  ["GET", "/safety/committees", route265],
  ["POST", "/safety/committees", route265],
  ["GET", "/safety/committees/meetings", route264],
  ["POST", "/safety/committees/meetings", route264],
  ["GET", "/safety/driving/activities", route266],
  ["POST", "/safety/driving/activities", route266],
  ["GET", "/safety/driving/alcohol-checks", route267],
  ["POST", "/safety/driving/alcohol-checks", route267],
  ["GET", "/safety/driving/detectors", route268],
  ["POST", "/safety/driving/detectors", route268],
  ["GET", "/safety/driving/logs", route269],
  ["POST", "/safety/driving/logs", route269],
  ["GET", "/safety/driving/maintenances", route270],
  ["POST", "/safety/driving/maintenances", route270],
  ["GET", "/safety/driving/managers", route271],
  ["POST", "/safety/driving/managers", route271],
  ["GET", "/safety/health/access-events", route272],
  ["GET", "/safety/health/designations", route273],
  ["POST", "/safety/health/designations", route273],
  ["GET", "/safety/health/records", route275],
  ["POST", "/safety/health/records", route275],
  ["GET", "/safety/health/records/:record", route274],
  ["GET", "/support/feedback", route281],
  ["POST", "/support/feedback", route281],
  ["GET", "/support/feedback/labels", route280],
  ["POST", "/support/feedback/labels", route280],
  ["DELETE", "/support/feedback/labels/:label", route279],
  ["DELETE", "/support/feedback/:feedback", route278],
  ["POST", "/support/feedback/:feedback/changes", route276],
  ["GET", "/support/feedback/:feedback/replies", route277],
  ["POST", "/support/feedback/:feedback/replies", route277],
  ["GET", "/support/inquiries", route288],
  ["POST", "/support/inquiries", route288],
  ["GET", "/support/inquiries/assignees", route286],
  ["GET", "/support/inquiries/disclosure", route287],
  ["GET", "/support/inquiries/:inquiry/entries", route282],
  ["POST", "/support/inquiries/:inquiry/entries", route282],
  ["POST", "/support/inquiries/:inquiry/erasure", route283],
  ["GET", "/support/inquiries/:inquiry/harassment", route284],
  ["POST", "/support/inquiries/:inquiry/harassment", route284],
  ["GET", "/support/inquiries/:inquiry/links", route285],
  ["POST", "/support/inquiries/:inquiry/links", route285],
  ["GET", "/system/accounts", route296],
  ["POST", "/system/accounts", route296],
  ["GET", "/system/accounts/:accountId", route295],
  ["PATCH", "/system/accounts/:accountId", route295],
  ["GET", "/system/accounts/:accountId/identities", route290],
  ["POST", "/system/accounts/:accountId/identities", route290],
  ["GET", "/system/accounts/:accountId/identities/:identityId", route289],
  ["DELETE", "/system/accounts/:accountId/identities/:identityId", route289],
  ["POST", "/system/accounts/:accountId/passkey-enrollments", route291],
  ["PATCH", "/system/accounts/:accountId/password-credentials", route292],
  ["GET", "/system/accounts/:accountId/role-bindings", route294],
  ["POST", "/system/accounts/:accountId/role-bindings", route294],
  ["DELETE", "/system/accounts/:accountId/role-bindings/:bindingId", route293],
  ["GET", "/system/applications", route299],
  ["POST", "/system/applications", route299],
  ["PATCH", "/system/applications/:application", route298],
  ["GET", "/system/applications/:application/access", route297],
  ["POST", "/system/attachments", route304],
  ["POST", "/system/attachments/purge-unlinked", route303],
  ["GET", "/system/attachments/:attachmentId", route302],
  ["GET", "/system/attachments/:attachmentId/preservations", route301],
  ["POST", "/system/attachments/:attachmentId/preservations", route301],
  ["POST", "/system/attachments/:attachmentId/preservations/:preservationId/release", route300],
  ["GET", "/system/audit-disclosure-policies", route305],
  ["POST", "/system/audit-disclosure-policies", route305],
  ["GET", "/system/audit-events", route307],
  ["GET", "/system/audit-events/:eventId", route306],
  ["POST", "/system/auth/password/reset", route308],
  ["PATCH", "/system/auth/password/reset", route308],
  ["GET", "/system/batch-jobs", route309],
  ["POST", "/system/bootstrap", route310],
  ["GET", "/system/connectors", route312],
  ["POST", "/system/connectors", route312],
  ["PATCH", "/system/connectors/:connectorId", route311],
  ["GET", "/system/health", route313],
  ["POST", "/system/machine-sessions", route314],
  ["GET", "/system/notifications", route317],
  ["POST", "/system/notifications", route317],
  ["PATCH", "/system/notifications", route317],
  ["GET", "/system/notifications/messages", route316],
  ["POST", "/system/notifications/messages", route316],
  ["GET", "/system/notifications/unread-count", route318],
  ["GET", "/system/notifications/:notification", route315],
  ["PATCH", "/system/notifications/:notification", route315],
  ["DELETE", "/system/notifications/:notification", route315],
  ["GET", "/system/operation-controls", route319],
  ["POST", "/system/passkey-recoveries", route320],
  ["GET", "/system/permission-definitions", route321],
  ["GET", "/system/principals", route325],
  ["POST", "/system/principals", route325],
  ["GET", "/system/principals/:principalId", route324],
  ["PATCH", "/system/principals/:principalId", route324],
  ["GET", "/system/principals/:principalId/machine-credentials", route323],
  ["POST", "/system/principals/:principalId/machine-credentials", route323],
  ["DELETE", "/system/principals/:principalId/machine-credentials/:credentialId", route322],
  ["GET", "/system/roles", route327],
  ["POST", "/system/roles", route327],
  ["GET", "/system/roles/:roleId", route326],
  ["PATCH", "/system/roles/:roleId", route326],
  ["DELETE", "/system/roles/:roleId", route326],
  ["POST", "/system/step-up-grants", route328],
  ["GET", "/talent/development", route330],
  ["POST", "/talent/development", route330],
  ["DELETE", "/talent/development/:development", route329],
  ["GET", "/talent/meetings", route332],
  ["POST", "/talent/meetings", route332],
  ["DELETE", "/talent/meetings/:meeting", route331],
  ["GET", "/talent/recognition", route334],
  ["POST", "/talent/recognition", route334],
  ["DELETE", "/talent/recognition/:recognition", route333],
  ["GET", "/talent/recruitments/applications", route336],
  ["POST", "/talent/recruitments/applications", route336],
  [
    "GET",
    "/talent/recruitments/applications/:application/revisions/:revision/documents/:attachmentId",
    route335,
  ],
  ["GET", "/talent/recruitments/erasures", route337],
  ["POST", "/talent/recruitments/erasures", route337],
  ["GET", "/talent/recruitments/postings", route338],
  ["POST", "/talent/recruitments/postings", route338],
  ["GET", "/talent/responses", route340],
  ["POST", "/talent/responses", route340],
  ["DELETE", "/talent/responses/:response", route339],
  ["GET", "/talent/reviews/cycles", route342],
  ["POST", "/talent/reviews/cycles", route342],
  ["GET", "/talent/reviews/cycles/:cycle", route341],
  ["GET", "/talent/reviews/sheets", route346],
  ["POST", "/talent/reviews/sheets", route346],
  ["GET", "/talent/reviews/sheets/:sheet", route345],
  ["POST", "/talent/reviews/sheets/:sheet/commands", route343],
  ["GET", "/talent/reviews/sheets/:sheet/history", route344],
  ["GET", "/talent/surveys", route348],
  ["POST", "/talent/surveys", route348],
  ["DELETE", "/talent/surveys/:survey", route347],
  ["GET", "/work/plans/phases", route351],
  ["POST", "/work/plans/phases", route351],
  ["DELETE", "/work/plans/phases/:phase", route350],
  ["GET", "/work/plans/phases/:phase/impact", route349],
  ["GET", "/work/plans/reports", route353],
  ["POST", "/work/plans/reports", route353],
  ["DELETE", "/work/plans/reports/:report", route352],
  ["GET", "/work/projects", route355],
  ["POST", "/work/projects", route355],
  ["DELETE", "/work/projects/:record", route354],
  ["GET", "/work/routines/definitions", route358],
  ["POST", "/work/routines/definitions", route358],
  ["DELETE", "/work/routines/definitions/:slug", route357],
  ["POST", "/work/routines/definitions/:slug/replacement", route356],
  ["GET", "/work/routines/runs", route360],
  ["POST", "/work/routines/runs", route360],
  ["DELETE", "/work/routines/runs/:run", route359],
  ["GET", "/work/tasks", route372],
  ["POST", "/work/tasks", route372],
  ["GET", "/work/tasks/:task", route371],
  ["DELETE", "/work/tasks/:task", route371],
  ["POST", "/work/tasks/:task/accept", route361],
  ["POST", "/work/tasks/:task/approve", route362],
  ["POST", "/work/tasks/:task/cancel", route363],
  ["GET", "/work/tasks/:task/evidence/:attachmentId", route364],
  ["POST", "/work/tasks/:task/handovers", route367],
  ["POST", "/work/tasks/:task/handovers/accept", route365],
  ["POST", "/work/tasks/:task/handovers/decline", route366],
  ["GET", "/work/tasks/:task/history", route368],
  ["POST", "/work/tasks/:task/results", route369],
  ["POST", "/work/tasks/:task/return", route370],
]

export function createRuntimeApp() {
  const app = createAppBase()
  for (const [method, path, load] of ROUTES) {
    app.on(method, path, lazyRouteHandlers(load, method, path))
  }
  return app
}
