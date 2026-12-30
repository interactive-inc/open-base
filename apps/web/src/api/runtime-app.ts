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
const route44: RouteModuleLoader = () => import("@/routes/attendance.leave")
const route45: RouteModuleLoader = () => import("@/routes/attendance.schedules")
const route46: RouteModuleLoader = () => import("@/routes/attendance.shifts")
const route47: RouteModuleLoader = () => import("@/routes/attendance.totals")
const route49: RouteModuleLoader = () => import("@/routes/catalog.offerings")
const route48: RouteModuleLoader = () => import("@/routes/catalog.offerings.$offering")
const route51: RouteModuleLoader = () => import("@/routes/catalog.price-lists")
const route50: RouteModuleLoader = () => import("@/routes/catalog.price-lists.$priceList")
const route55: RouteModuleLoader = () => import("@/routes/commerce.activities")
const route52: RouteModuleLoader = () => import("@/routes/commerce.activities.$activity")
const route53: RouteModuleLoader = () => import("@/routes/commerce.activities.counts")
const route54: RouteModuleLoader = () => import("@/routes/commerce.activities.summaries")
const route57: RouteModuleLoader = () => import("@/routes/commerce.contracts")
const route56: RouteModuleLoader = () =>
  import("@/routes/commerce.contracts.$contract.revisions.$revision.documents.$attachmentId")
const route59: RouteModuleLoader = () => import("@/routes/commerce.inventory.items")
const route58: RouteModuleLoader = () => import("@/routes/commerce.inventory.items.$item")
const route61: RouteModuleLoader = () => import("@/routes/commerce.inventory.locations")
const route60: RouteModuleLoader = () => import("@/routes/commerce.inventory.locations.$location")
const route62: RouteModuleLoader = () => import("@/routes/commerce.inventory.movements")
const route63: RouteModuleLoader = () => import("@/routes/commerce.inventory.on-hand")
const route64: RouteModuleLoader = () => import("@/routes/commerce.inventory.stocktakes")
const route65: RouteModuleLoader = () => import("@/routes/commerce.inventory.valuation")
const route69: RouteModuleLoader = () => import("@/routes/commerce.opportunities")
const route66: RouteModuleLoader = () => import("@/routes/commerce.opportunities.$opportunity")
const route68: RouteModuleLoader = () => import("@/routes/commerce.opportunities.stages")
const route67: RouteModuleLoader = () => import("@/routes/commerce.opportunities.stages.$stage")
const route70: RouteModuleLoader = () => import("@/routes/commerce.orders")
const route71: RouteModuleLoader = () => import("@/routes/commerce.purchases")
const route72: RouteModuleLoader = () => import("@/routes/commerce.quotations")
const route74: RouteModuleLoader = () => import("@/routes/commerce.signatures")
const route73: RouteModuleLoader = () =>
  import("@/routes/commerce.signatures.$signature.revisions.$revision.documents.$attachmentId")
const route79: RouteModuleLoader = () => import("@/routes/commerce.targets")
const route76: RouteModuleLoader = () => import("@/routes/commerce.targets.$target")
const route75: RouteModuleLoader = () => import("@/routes/commerce.targets.$target.outlook")
const route78: RouteModuleLoader = () => import("@/routes/commerce.targets.snapshots")
const route77: RouteModuleLoader = () => import("@/routes/commerce.targets.snapshots.$snapshot")
const route80: RouteModuleLoader = () => import("@/routes/company.account-directory")
const route81: RouteModuleLoader = () => import("@/routes/company.account-employee-links")
const route90: RouteModuleLoader = () => import("@/routes/company.application-requests")
const route86: RouteModuleLoader = () =>
  import("@/routes/company.application-requests.$applicationRequest")
const route82: RouteModuleLoader = () =>
  import("@/routes/company.application-requests.$applicationRequest.approve")
const route83: RouteModuleLoader = () =>
  import("@/routes/company.application-requests.$applicationRequest.reassign-workflow-step")
const route84: RouteModuleLoader = () =>
  import("@/routes/company.application-requests.$applicationRequest.reject")
const route85: RouteModuleLoader = () =>
  import("@/routes/company.application-requests.$applicationRequest.resubmit")
const route87: RouteModuleLoader = () => import("@/routes/company.application-requests.admin")
const route88: RouteModuleLoader = () => import("@/routes/company.application-requests.inbox")
const route89: RouteModuleLoader = () => import("@/routes/company.application-requests.me")
const route91: RouteModuleLoader = () =>
  import("@/routes/company.application-requests.workflow-repairs")
const route94: RouteModuleLoader = () => import("@/routes/company.application-templates")
const route92: RouteModuleLoader = () => import("@/routes/company.application-templates.$code")
const route93: RouteModuleLoader = () =>
  import("@/routes/company.application-templates.$code.workflow")
const route96: RouteModuleLoader = () => import("@/routes/company.approval-delegations")
const route95: RouteModuleLoader = () =>
  import("@/routes/company.approval-delegations.$approvalDelegation")
const route97: RouteModuleLoader = () => import("@/routes/company.audit-event-exports")
const route99: RouteModuleLoader = () => import("@/routes/company.audit-events")
const route98: RouteModuleLoader = () => import("@/routes/company.audit-events.$eventId")
const route100: RouteModuleLoader = () => import("@/routes/company.authority-resolutions")
const route101: RouteModuleLoader = () => import("@/routes/company.bootstrap")
const route104: RouteModuleLoader = () => import("@/routes/company.calendars")
const route102: RouteModuleLoader = () => import("@/routes/company.calendars.$calendar")
const route103: RouteModuleLoader = () => import("@/routes/company.calendars.business-days")
const route105: RouteModuleLoader = () => import("@/routes/company.capabilities")
const route106: RouteModuleLoader = () => import("@/routes/company.changes")
const route107: RouteModuleLoader = () => import("@/routes/company.current-profile")
const route109: RouteModuleLoader = () => import("@/routes/company.dashboard")
const route108: RouteModuleLoader = () => import("@/routes/company.dashboard.management")
const route110: RouteModuleLoader = () => import("@/routes/company.definitions")
const route112: RouteModuleLoader = () => import("@/routes/company.employee-directory")
const route111: RouteModuleLoader = () => import("@/routes/company.employee-directory.$code")
const route113: RouteModuleLoader = () => import("@/routes/company.employee-lifecycle.$code.events")
const route114: RouteModuleLoader = () => import("@/routes/company.employee-lifecycle.$code.state")
const route115: RouteModuleLoader = () => import("@/routes/company.employee-registrations")
const route116: RouteModuleLoader = () => import("@/routes/company.employees")
const route117: RouteModuleLoader = () => import("@/routes/company.employment-start-corrections")
const route118: RouteModuleLoader = () => import("@/routes/company.employments")
const route119: RouteModuleLoader = () => import("@/routes/company.external-identity-imports")
const route120: RouteModuleLoader = () => import("@/routes/company.features")
const route121: RouteModuleLoader = () => import("@/routes/company.grade-assignment-history")
const route122: RouteModuleLoader = () => import("@/routes/company.inbox.counts")
const route123: RouteModuleLoader = () => import("@/routes/company.my-direct-reports")
const route124: RouteModuleLoader = () => import("@/routes/company.my-organization-units")
const route125: RouteModuleLoader = () => import("@/routes/company.my-profile")
const route126: RouteModuleLoader = () => import("@/routes/company.my-unit-access")
const route127: RouteModuleLoader = () => import("@/routes/company.notifications")
const route128: RouteModuleLoader = () => import("@/routes/company.officers")
const route129: RouteModuleLoader = () => import("@/routes/company.organization-changes")
const route130: RouteModuleLoader = () => import("@/routes/company.organization-profile")
const route131: RouteModuleLoader = () => import("@/routes/company.organization-snapshots")
const route132: RouteModuleLoader = () => import("@/routes/company.organization-tree")
const route135: RouteModuleLoader = () => import("@/routes/company.organization-units")
const route134: RouteModuleLoader = () => import("@/routes/company.organization-units.$code")
const route133: RouteModuleLoader = () =>
  import("@/routes/company.organization-units.$code.members")
const route136: RouteModuleLoader = () => import("@/routes/company.people")
const route137: RouteModuleLoader = () => import("@/routes/company.person-external-accounts")
const route139: RouteModuleLoader = () => import("@/routes/company.personal-data-erasure-requests")
const route138: RouteModuleLoader = () =>
  import("@/routes/company.personal-data-erasure-requests.$personalDataErasureRequest.execute")
const route140: RouteModuleLoader = () => import("@/routes/company.personnel-action-events")
const route141: RouteModuleLoader = () => import("@/routes/company.personnel-action-executions")
const route142: RouteModuleLoader = () => import("@/routes/company.personnel-action-requests")
const route143: RouteModuleLoader = () => import("@/routes/company.personnel-actions")
const route144: RouteModuleLoader = () => import("@/routes/company.personnel-annotations")
const route145: RouteModuleLoader = () => import("@/routes/company.profile")
const route146: RouteModuleLoader = () => import("@/routes/company.reporting-lines.$employeeCode")
const route147: RouteModuleLoader = () =>
  import("@/routes/company.resource-history.$type.$resource")
const route148: RouteModuleLoader = () => import("@/routes/company.unit-roles")
const route153: RouteModuleLoader = () => import("@/routes/company.units")
const route152: RouteModuleLoader = () => import("@/routes/company.units.$unit")
const route149: RouteModuleLoader = () => import("@/routes/company.units.$unit.members.$account")
const route150: RouteModuleLoader = () => import("@/routes/company.units.$unit.privacy")
const route151: RouteModuleLoader = () => import("@/routes/company.units.$unit.roles.$role")
const route154: RouteModuleLoader = () => import("@/routes/compliance.incident-deadlines")
const route160: RouteModuleLoader = () => import("@/routes/compliance.incidents")
const route159: RouteModuleLoader = () => import("@/routes/compliance.incidents.$incident")
const route155: RouteModuleLoader = () => import("@/routes/compliance.incidents.$incident.entries")
const route156: RouteModuleLoader = () =>
  import("@/routes/compliance.incidents.$incident.judgments")
const route157: RouteModuleLoader = () =>
  import("@/routes/compliance.incidents.$incident.reminders")
const route158: RouteModuleLoader = () => import("@/routes/compliance.incidents.$incident.reports")
const route161: RouteModuleLoader = () => import("@/routes/compliance.privacy-notices")
const route162: RouteModuleLoader = () => import("@/routes/compliance.privacy-provisions")
const route167: RouteModuleLoader = () => import("@/routes/compliance.privacy-requests")
const route163: RouteModuleLoader = () =>
  import("@/routes/compliance.privacy-requests.$privacyRequest.actions")
const route164: RouteModuleLoader = () =>
  import("@/routes/compliance.privacy-requests.$privacyRequest.disclosures")
const route165: RouteModuleLoader = () =>
  import("@/routes/compliance.privacy-requests.$privacyRequest.erasures")
const route166: RouteModuleLoader = () =>
  import("@/routes/compliance.privacy-requests.$privacyRequest.verifications")
const route168: RouteModuleLoader = () => import("@/routes/compliance.whistleblowing-access-events")
const route169: RouteModuleLoader = () => import("@/routes/compliance.whistleblowing-designations")
const route170: RouteModuleLoader = () => import("@/routes/compliance.whistleblowing-entries")
const route171: RouteModuleLoader = () => import("@/routes/compliance.whistleblowing-exclusions")
const route172: RouteModuleLoader = () => import("@/routes/compliance.whistleblowing-follow-ups")
const route173: RouteModuleLoader = () => import("@/routes/compliance.whistleblowing-handlers")
const route174: RouteModuleLoader = () => import("@/routes/compliance.whistleblowing-notices")
const route175: RouteModuleLoader = () =>
  import("@/routes/compliance.whistleblowing-report-contents")
const route176: RouteModuleLoader = () =>
  import("@/routes/compliance.whistleblowing-report-revisions")
const route177: RouteModuleLoader = () => import("@/routes/compliance.whistleblowing-reports")
const route178: RouteModuleLoader = () => import("@/routes/compliance.whistleblowing-submissions")
const route179: RouteModuleLoader = () => import("@/routes/compliance.whistleblowing-summaries")
const route185: RouteModuleLoader = () => import("@/routes/external.affiliations")
const route184: RouteModuleLoader = () => import("@/routes/external.affiliations.$affiliation")
const route181: RouteModuleLoader = () =>
  import("@/routes/external.affiliations.$affiliation.notes")
const route180: RouteModuleLoader = () =>
  import("@/routes/external.affiliations.$affiliation.notes.$note")
const route183: RouteModuleLoader = () =>
  import("@/routes/external.affiliations.$affiliation.roles")
const route182: RouteModuleLoader = () =>
  import("@/routes/external.affiliations.$affiliation.roles.$role")
const route187: RouteModuleLoader = () => import("@/routes/external.bank-accounts")
const route186: RouteModuleLoader = () => import("@/routes/external.bank-accounts.$bankAccount")
const route189: RouteModuleLoader = () => import("@/routes/external.contacts")
const route188: RouteModuleLoader = () => import("@/routes/external.contacts.$contact")
const route191: RouteModuleLoader = () => import("@/routes/external.counterparties")
const route190: RouteModuleLoader = () => import("@/routes/external.counterparties.$counterparty")
const route193: RouteModuleLoader = () => import("@/routes/external.credit-limits")
const route192: RouteModuleLoader = () => import("@/routes/external.credit-limits.effective")
const route203: RouteModuleLoader = () => import("@/routes/external.organizations")
const route199: RouteModuleLoader = () => import("@/routes/external.organizations.$organization")
const route194: RouteModuleLoader = () =>
  import("@/routes/external.organizations.$organization.chart")
const route196: RouteModuleLoader = () =>
  import("@/routes/external.organizations.$organization.departments")
const route195: RouteModuleLoader = () =>
  import("@/routes/external.organizations.$organization.departments.$department")
const route198: RouteModuleLoader = () =>
  import("@/routes/external.organizations.$organization.notes")
const route197: RouteModuleLoader = () =>
  import("@/routes/external.organizations.$organization.notes.$note")
const route200: RouteModuleLoader = () => import("@/routes/external.organizations.registrations")
const route202: RouteModuleLoader = () => import("@/routes/external.organizations.relations")
const route201: RouteModuleLoader = () =>
  import("@/routes/external.organizations.relations.$relation")
const route208: RouteModuleLoader = () => import("@/routes/external.people")
const route206: RouteModuleLoader = () => import("@/routes/external.people.$person")
const route205: RouteModuleLoader = () => import("@/routes/external.people.$person.notes")
const route204: RouteModuleLoader = () => import("@/routes/external.people.$person.notes.$note")
const route207: RouteModuleLoader = () => import("@/routes/external.people.registrations")
const route210: RouteModuleLoader = () => import("@/routes/external.screenings")
const route209: RouteModuleLoader = () => import("@/routes/external.screenings.$screening")
const route216: RouteModuleLoader = () => import("@/routes/goal.objectives")
const route211: RouteModuleLoader = () => import("@/routes/goal.objectives.$objective")
const route213: RouteModuleLoader = () => import("@/routes/goal.objectives.indicators")
const route212: RouteModuleLoader = () => import("@/routes/goal.objectives.indicators.$indicator")
const route215: RouteModuleLoader = () => import("@/routes/goal.objectives.measurements")
const route214: RouteModuleLoader = () =>
  import("@/routes/goal.objectives.measurements.$measurement")
const route221: RouteModuleLoader = () => import("@/routes/governance.meetings")
const route220: RouteModuleLoader = () => import("@/routes/governance.meetings.$meeting")
const route217: RouteModuleLoader = () => import("@/routes/governance.meetings.$meeting.minutes")
const route218: RouteModuleLoader = () =>
  import("@/routes/governance.meetings.$meeting.resolutions")
const route219: RouteModuleLoader = () => import("@/routes/governance.meetings.$meeting.signatures")
const route226: RouteModuleLoader = () => import("@/routes/governance.regulations")
const route222: RouteModuleLoader = () =>
  import("@/routes/governance.regulations.$regulation.acknowledgments")
const route223: RouteModuleLoader = () =>
  import("@/routes/governance.regulations.$regulation.events")
const route224: RouteModuleLoader = () =>
  import("@/routes/governance.regulations.$regulation.revisions.$revision.documents.$attachmentId")
const route225: RouteModuleLoader = () => import("@/routes/governance.regulations.effective")
const route227: RouteModuleLoader = () => import("@/routes/governance.resolution-articles")
const route228: RouteModuleLoader = () => import("@/routes/governance.resolution-inspections")
const route229: RouteModuleLoader = () => import("@/routes/governance.shareholder-classes")
const route230: RouteModuleLoader = () => import("@/routes/governance.shareholder-inspections")
const route231: RouteModuleLoader = () => import("@/routes/governance.shareholder-movements")
const route232: RouteModuleLoader = () => import("@/routes/governance.shareholder-register")
const route235: RouteModuleLoader = () => import("@/routes/governance.shareholders")
const route234: RouteModuleLoader = () => import("@/routes/governance.shareholders.$shareholder")
const route233: RouteModuleLoader = () =>
  import("@/routes/governance.shareholders.$shareholder.links")
const route238: RouteModuleLoader = () => import("@/routes/governance.written-resolutions")
const route237: RouteModuleLoader = () =>
  import("@/routes/governance.written-resolutions.$writtenResolution")
const route236: RouteModuleLoader = () =>
  import("@/routes/governance.written-resolutions.$writtenResolution.consents")
const route242: RouteModuleLoader = () => import("@/routes/knowledge.announcements")
const route241: RouteModuleLoader = () => import("@/routes/knowledge.announcements.$announcement")
const route239: RouteModuleLoader = () =>
  import("@/routes/knowledge.announcements.$announcement.acknowledgments")
const route240: RouteModuleLoader = () =>
  import("@/routes/knowledge.announcements.$announcement.reminders")
const route244: RouteModuleLoader = () => import("@/routes/knowledge.documents")
const route243: RouteModuleLoader = () => import("@/routes/knowledge.documents.$document")
const route248: RouteModuleLoader = () => import("@/routes/knowledge.files")
const route247: RouteModuleLoader = () => import("@/routes/knowledge.files.$file")
const route245: RouteModuleLoader = () =>
  import("@/routes/knowledge.files.$file.links.$type.$record")
const route246: RouteModuleLoader = () =>
  import("@/routes/knowledge.files.$file.revisions.$revision.attachments.$attachmentId")
const route254: RouteModuleLoader = () => import("@/routes/marketing.campaigns")
const route250: RouteModuleLoader = () => import("@/routes/marketing.campaigns.$campaign")
const route249: RouteModuleLoader = () =>
  import("@/routes/marketing.campaigns.$campaign.members.$type.$record")
const route252: RouteModuleLoader = () => import("@/routes/marketing.campaigns.members")
const route251: RouteModuleLoader = () => import("@/routes/marketing.campaigns.members.additions")
const route253: RouteModuleLoader = () => import("@/routes/marketing.campaigns.summaries")
const route257: RouteModuleLoader = () => import("@/routes/marketing.leads")
const route256: RouteModuleLoader = () => import("@/routes/marketing.leads.$lead")
const route255: RouteModuleLoader = () => import("@/routes/marketing.leads.$lead.conversion")
const route259: RouteModuleLoader = () => import("@/routes/safety.accidents")
const route258: RouteModuleLoader = () => import("@/routes/safety.accidents.reports")
const route261: RouteModuleLoader = () => import("@/routes/safety.committees")
const route260: RouteModuleLoader = () => import("@/routes/safety.committees.meetings")
const route262: RouteModuleLoader = () => import("@/routes/safety.driving.alcohol-checks")
const route263: RouteModuleLoader = () => import("@/routes/safety.driving.detectors")
const route264: RouteModuleLoader = () => import("@/routes/safety.driving.logs")
const route265: RouteModuleLoader = () => import("@/routes/safety.driving.maintenances")
const route266: RouteModuleLoader = () => import("@/routes/safety.driving.managers")
const route267: RouteModuleLoader = () => import("@/routes/safety.health.access-events")
const route268: RouteModuleLoader = () => import("@/routes/safety.health.designations")
const route270: RouteModuleLoader = () => import("@/routes/safety.health.records")
const route269: RouteModuleLoader = () => import("@/routes/safety.health.records.$record")
const route276: RouteModuleLoader = () => import("@/routes/support.feedback")
const route273: RouteModuleLoader = () => import("@/routes/support.feedback.$feedback")
const route271: RouteModuleLoader = () => import("@/routes/support.feedback.$feedback.changes")
const route272: RouteModuleLoader = () => import("@/routes/support.feedback.$feedback.replies")
const route275: RouteModuleLoader = () => import("@/routes/support.feedback.labels")
const route274: RouteModuleLoader = () => import("@/routes/support.feedback.labels.$label")
const route282: RouteModuleLoader = () => import("@/routes/support.inquiries")
const route277: RouteModuleLoader = () => import("@/routes/support.inquiries.$inquiry.entries")
const route278: RouteModuleLoader = () => import("@/routes/support.inquiries.$inquiry.erasure")
const route279: RouteModuleLoader = () => import("@/routes/support.inquiries.$inquiry.harassment")
const route280: RouteModuleLoader = () => import("@/routes/support.inquiries.$inquiry.links")
const route281: RouteModuleLoader = () => import("@/routes/support.inquiries.disclosure")
const route290: RouteModuleLoader = () => import("@/routes/system.accounts")
const route289: RouteModuleLoader = () => import("@/routes/system.accounts.$accountId")
const route284: RouteModuleLoader = () => import("@/routes/system.accounts.$accountId.identities")
const route283: RouteModuleLoader = () =>
  import("@/routes/system.accounts.$accountId.identities.$identityId")
const route285: RouteModuleLoader = () =>
  import("@/routes/system.accounts.$accountId.passkey-enrollments")
const route286: RouteModuleLoader = () =>
  import("@/routes/system.accounts.$accountId.password-credentials")
const route288: RouteModuleLoader = () =>
  import("@/routes/system.accounts.$accountId.role-bindings")
const route287: RouteModuleLoader = () =>
  import("@/routes/system.accounts.$accountId.role-bindings.$bindingId")
const route293: RouteModuleLoader = () => import("@/routes/system.applications")
const route292: RouteModuleLoader = () => import("@/routes/system.applications.$application")
const route291: RouteModuleLoader = () => import("@/routes/system.applications.$application.access")
const route298: RouteModuleLoader = () => import("@/routes/system.attachments")
const route296: RouteModuleLoader = () => import("@/routes/system.attachments.$attachmentId")
const route295: RouteModuleLoader = () =>
  import("@/routes/system.attachments.$attachmentId.preservations")
const route294: RouteModuleLoader = () =>
  import("@/routes/system.attachments.$attachmentId.preservations.$preservationId.release")
const route297: RouteModuleLoader = () => import("@/routes/system.attachments.purge-unlinked")
const route299: RouteModuleLoader = () => import("@/routes/system.audit-disclosure-policies")
const route301: RouteModuleLoader = () => import("@/routes/system.audit-events")
const route300: RouteModuleLoader = () => import("@/routes/system.audit-events.$eventId")
const route302: RouteModuleLoader = () => import("@/routes/system.auth.password.reset")
const route303: RouteModuleLoader = () => import("@/routes/system.batch-jobs")
const route304: RouteModuleLoader = () => import("@/routes/system.bootstrap")
const route306: RouteModuleLoader = () => import("@/routes/system.connectors")
const route305: RouteModuleLoader = () => import("@/routes/system.connectors.$connectorId")
const route307: RouteModuleLoader = () => import("@/routes/system.health")
const route308: RouteModuleLoader = () => import("@/routes/system.machine-sessions")
const route311: RouteModuleLoader = () => import("@/routes/system.notifications")
const route309: RouteModuleLoader = () => import("@/routes/system.notifications.$notification")
const route310: RouteModuleLoader = () => import("@/routes/system.notifications.messages")
const route312: RouteModuleLoader = () => import("@/routes/system.notifications.unread-count")
const route313: RouteModuleLoader = () => import("@/routes/system.passkey-recoveries")
const route314: RouteModuleLoader = () => import("@/routes/system.permission-definitions")
const route318: RouteModuleLoader = () => import("@/routes/system.principals")
const route317: RouteModuleLoader = () => import("@/routes/system.principals.$principalId")
const route316: RouteModuleLoader = () =>
  import("@/routes/system.principals.$principalId.machine-credentials")
const route315: RouteModuleLoader = () =>
  import("@/routes/system.principals.$principalId.machine-credentials.$credentialId")
const route320: RouteModuleLoader = () => import("@/routes/system.roles")
const route319: RouteModuleLoader = () => import("@/routes/system.roles.$roleId")
const route321: RouteModuleLoader = () => import("@/routes/system.step-up-grants")
const route323: RouteModuleLoader = () => import("@/routes/talent.development")
const route322: RouteModuleLoader = () => import("@/routes/talent.development.$development")
const route325: RouteModuleLoader = () => import("@/routes/talent.meetings")
const route324: RouteModuleLoader = () => import("@/routes/talent.meetings.$meeting")
const route327: RouteModuleLoader = () => import("@/routes/talent.recognition")
const route326: RouteModuleLoader = () => import("@/routes/talent.recognition.$recognition")
const route328: RouteModuleLoader = () => import("@/routes/talent.recruitments.applications")
const route329: RouteModuleLoader = () => import("@/routes/talent.recruitments.erasures")
const route330: RouteModuleLoader = () => import("@/routes/talent.recruitments.postings")
const route332: RouteModuleLoader = () => import("@/routes/talent.responses")
const route331: RouteModuleLoader = () => import("@/routes/talent.responses.$response")
const route334: RouteModuleLoader = () => import("@/routes/talent.reviews.cycles")
const route333: RouteModuleLoader = () => import("@/routes/talent.reviews.cycles.$cycle")
const route338: RouteModuleLoader = () => import("@/routes/talent.reviews.sheets")
const route337: RouteModuleLoader = () => import("@/routes/talent.reviews.sheets.$sheet")
const route335: RouteModuleLoader = () => import("@/routes/talent.reviews.sheets.$sheet.commands")
const route336: RouteModuleLoader = () => import("@/routes/talent.reviews.sheets.$sheet.history")
const route340: RouteModuleLoader = () => import("@/routes/talent.surveys")
const route339: RouteModuleLoader = () => import("@/routes/talent.surveys.$survey")
const route343: RouteModuleLoader = () => import("@/routes/work.plans.phases")
const route342: RouteModuleLoader = () => import("@/routes/work.plans.phases.$phase")
const route341: RouteModuleLoader = () => import("@/routes/work.plans.phases.$phase.impact")
const route345: RouteModuleLoader = () => import("@/routes/work.plans.reports")
const route344: RouteModuleLoader = () => import("@/routes/work.plans.reports.$report")
const route347: RouteModuleLoader = () => import("@/routes/work.projects")
const route346: RouteModuleLoader = () => import("@/routes/work.projects.$record")
const route350: RouteModuleLoader = () => import("@/routes/work.routines.definitions")
const route349: RouteModuleLoader = () => import("@/routes/work.routines.definitions.$slug")
const route348: RouteModuleLoader = () =>
  import("@/routes/work.routines.definitions.$slug.replacement")
const route352: RouteModuleLoader = () => import("@/routes/work.routines.runs")
const route351: RouteModuleLoader = () => import("@/routes/work.routines.runs.$run")
const route364: RouteModuleLoader = () => import("@/routes/work.tasks")
const route363: RouteModuleLoader = () => import("@/routes/work.tasks.$task")
const route353: RouteModuleLoader = () => import("@/routes/work.tasks.$task.accept")
const route354: RouteModuleLoader = () => import("@/routes/work.tasks.$task.approve")
const route355: RouteModuleLoader = () => import("@/routes/work.tasks.$task.cancel")
const route356: RouteModuleLoader = () => import("@/routes/work.tasks.$task.evidence.$attachmentId")
const route359: RouteModuleLoader = () => import("@/routes/work.tasks.$task.handovers")
const route357: RouteModuleLoader = () => import("@/routes/work.tasks.$task.handovers.accept")
const route358: RouteModuleLoader = () => import("@/routes/work.tasks.$task.handovers.decline")
const route360: RouteModuleLoader = () => import("@/routes/work.tasks.$task.history")
const route361: RouteModuleLoader = () => import("@/routes/work.tasks.$task.results")
const route362: RouteModuleLoader = () => import("@/routes/work.tasks.$task.return")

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
  ["GET", "/attendance/leave", route44],
  ["POST", "/attendance/leave", route44],
  ["GET", "/attendance/schedules", route45],
  ["POST", "/attendance/schedules", route45],
  ["GET", "/attendance/shifts", route46],
  ["POST", "/attendance/shifts", route46],
  ["GET", "/attendance/totals", route47],
  ["GET", "/catalog/offerings", route49],
  ["POST", "/catalog/offerings", route49],
  ["DELETE", "/catalog/offerings/:offering", route48],
  ["GET", "/catalog/price-lists", route51],
  ["POST", "/catalog/price-lists", route51],
  ["DELETE", "/catalog/price-lists/:priceList", route50],
  ["GET", "/commerce/activities", route55],
  ["POST", "/commerce/activities", route55],
  ["GET", "/commerce/activities/counts", route53],
  ["GET", "/commerce/activities/summaries", route54],
  ["DELETE", "/commerce/activities/:activity", route52],
  ["GET", "/commerce/contracts", route57],
  ["POST", "/commerce/contracts", route57],
  ["GET", "/commerce/contracts/:contract/revisions/:revision/documents/:attachmentId", route56],
  ["GET", "/commerce/inventory/items", route59],
  ["POST", "/commerce/inventory/items", route59],
  ["DELETE", "/commerce/inventory/items/:item", route58],
  ["GET", "/commerce/inventory/locations", route61],
  ["POST", "/commerce/inventory/locations", route61],
  ["DELETE", "/commerce/inventory/locations/:location", route60],
  ["GET", "/commerce/inventory/movements", route62],
  ["POST", "/commerce/inventory/movements", route62],
  ["GET", "/commerce/inventory/on-hand", route63],
  ["GET", "/commerce/inventory/stocktakes", route64],
  ["POST", "/commerce/inventory/stocktakes", route64],
  ["GET", "/commerce/inventory/valuation", route65],
  ["GET", "/commerce/opportunities", route69],
  ["POST", "/commerce/opportunities", route69],
  ["GET", "/commerce/opportunities/stages", route68],
  ["POST", "/commerce/opportunities/stages", route68],
  ["DELETE", "/commerce/opportunities/stages/:stage", route67],
  ["DELETE", "/commerce/opportunities/:opportunity", route66],
  ["GET", "/commerce/orders", route70],
  ["POST", "/commerce/orders", route70],
  ["GET", "/commerce/purchases", route71],
  ["POST", "/commerce/purchases", route71],
  ["GET", "/commerce/quotations", route72],
  ["POST", "/commerce/quotations", route72],
  ["GET", "/commerce/signatures", route74],
  ["POST", "/commerce/signatures", route74],
  ["GET", "/commerce/signatures/:signature/revisions/:revision/documents/:attachmentId", route73],
  ["GET", "/commerce/targets", route79],
  ["POST", "/commerce/targets", route79],
  ["GET", "/commerce/targets/snapshots", route78],
  ["POST", "/commerce/targets/snapshots", route78],
  ["DELETE", "/commerce/targets/snapshots/:snapshot", route77],
  ["DELETE", "/commerce/targets/:target", route76],
  ["GET", "/commerce/targets/:target/outlook", route75],
  ["GET", "/company/account-directory", route80],
  ["GET", "/company/account-employee-links", route81],
  ["POST", "/company/account-employee-links", route81],
  ["GET", "/company/application-requests", route90],
  ["POST", "/company/application-requests", route90],
  ["GET", "/company/application-requests/admin", route87],
  ["GET", "/company/application-requests/inbox", route88],
  ["GET", "/company/application-requests/me", route89],
  ["GET", "/company/application-requests/workflow-repairs", route91],
  ["GET", "/company/application-requests/:applicationRequest", route86],
  ["DELETE", "/company/application-requests/:applicationRequest", route86],
  ["POST", "/company/application-requests/:applicationRequest/approve", route82],
  ["POST", "/company/application-requests/:applicationRequest/reassign-workflow-step", route83],
  ["POST", "/company/application-requests/:applicationRequest/reject", route84],
  ["POST", "/company/application-requests/:applicationRequest/resubmit", route85],
  ["GET", "/company/application-templates", route94],
  ["POST", "/company/application-templates", route94],
  ["GET", "/company/application-templates/:code", route92],
  ["PUT", "/company/application-templates/:code", route92],
  ["DELETE", "/company/application-templates/:code", route92],
  ["GET", "/company/application-templates/:code/workflow", route93],
  ["PUT", "/company/application-templates/:code/workflow", route93],
  ["GET", "/company/approval-delegations", route96],
  ["POST", "/company/approval-delegations", route96],
  ["DELETE", "/company/approval-delegations/:approvalDelegation", route95],
  ["POST", "/company/audit-event-exports", route97],
  ["GET", "/company/audit-events", route99],
  ["GET", "/company/audit-events/:eventId", route98],
  ["POST", "/company/authority-resolutions", route100],
  ["POST", "/company/bootstrap", route101],
  ["GET", "/company/calendars", route104],
  ["POST", "/company/calendars", route104],
  ["GET", "/company/calendars/business-days", route103],
  ["DELETE", "/company/calendars/:calendar", route102],
  ["GET", "/company/capabilities", route105],
  ["GET", "/company/changes", route106],
  ["GET", "/company/current-profile", route107],
  ["GET", "/company/dashboard", route109],
  ["GET", "/company/dashboard/management", route108],
  ["GET", "/company/definitions", route110],
  ["POST", "/company/definitions", route110],
  ["GET", "/company/employee-directory", route112],
  ["GET", "/company/employee-directory/:code", route111],
  ["PUT", "/company/employee-directory/:code", route111],
  ["GET", "/company/employee-lifecycle/:code/events", route113],
  ["GET", "/company/employee-lifecycle/:code/state", route114],
  ["POST", "/company/employee-registrations", route115],
  ["GET", "/company/employees", route116],
  ["POST", "/company/employees", route116],
  ["GET", "/company/employment-start-corrections", route117],
  ["POST", "/company/employment-start-corrections", route117],
  ["GET", "/company/employments", route118],
  ["POST", "/company/employments", route118],
  ["POST", "/company/external-identity-imports", route119],
  ["GET", "/company/features", route120],
  ["GET", "/company/grade-assignment-history", route121],
  ["GET", "/company/inbox/counts", route122],
  ["GET", "/company/my-direct-reports", route123],
  ["GET", "/company/my-organization-units", route124],
  ["GET", "/company/my-profile", route125],
  ["PUT", "/company/my-profile", route125],
  ["GET", "/company/my-unit-access", route126],
  ["POST", "/company/notifications", route127],
  ["GET", "/company/officers", route128],
  ["POST", "/company/officers", route128],
  ["POST", "/company/organization-changes", route129],
  ["GET", "/company/organization-profile", route130],
  ["PUT", "/company/organization-profile", route130],
  ["GET", "/company/organization-snapshots", route131],
  ["GET", "/company/organization-tree", route132],
  ["GET", "/company/organization-units", route135],
  ["POST", "/company/organization-units", route135],
  ["GET", "/company/organization-units/:code", route134],
  ["PUT", "/company/organization-units/:code", route134],
  ["DELETE", "/company/organization-units/:code", route134],
  ["GET", "/company/organization-units/:code/members", route133],
  ["GET", "/company/people", route136],
  ["POST", "/company/people", route136],
  ["GET", "/company/person-external-accounts", route137],
  ["POST", "/company/person-external-accounts", route137],
  ["POST", "/company/personal-data-erasure-requests", route139],
  ["POST", "/company/personal-data-erasure-requests/:personalDataErasureRequest/execute", route138],
  ["GET", "/company/personnel-action-events", route140],
  ["POST", "/company/personnel-action-executions", route141],
  ["GET", "/company/personnel-action-requests", route142],
  ["POST", "/company/personnel-action-requests", route142],
  ["GET", "/company/personnel-actions", route143],
  ["GET", "/company/personnel-annotations", route144],
  ["GET", "/company/profile", route145],
  ["POST", "/company/profile", route145],
  ["GET", "/company/reporting-lines/:employeeCode", route146],
  ["GET", "/company/resource-history/:type/:resource", route147],
  ["GET", "/company/unit-roles", route148],
  ["GET", "/company/units", route153],
  ["POST", "/company/units", route153],
  ["GET", "/company/units/:unit", route152],
  ["PUT", "/company/units/:unit", route152],
  ["PUT", "/company/units/:unit/members/:account", route149],
  ["DELETE", "/company/units/:unit/members/:account", route149],
  ["PUT", "/company/units/:unit/privacy", route150],
  ["PUT", "/company/units/:unit/roles/:role", route151],
  ["DELETE", "/company/units/:unit/roles/:role", route151],
  ["GET", "/compliance/incident-deadlines", route154],
  ["GET", "/compliance/incidents", route160],
  ["POST", "/compliance/incidents", route160],
  ["GET", "/compliance/incidents/:incident", route159],
  ["GET", "/compliance/incidents/:incident/entries", route155],
  ["POST", "/compliance/incidents/:incident/entries", route155],
  ["POST", "/compliance/incidents/:incident/judgments", route156],
  ["POST", "/compliance/incidents/:incident/reminders", route157],
  ["POST", "/compliance/incidents/:incident/reports", route158],
  ["GET", "/compliance/privacy-notices", route161],
  ["POST", "/compliance/privacy-notices", route161],
  ["GET", "/compliance/privacy-provisions", route162],
  ["POST", "/compliance/privacy-provisions", route162],
  ["GET", "/compliance/privacy-requests", route167],
  ["POST", "/compliance/privacy-requests", route167],
  ["GET", "/compliance/privacy-requests/:privacyRequest/actions", route163],
  ["POST", "/compliance/privacy-requests/:privacyRequest/actions", route163],
  ["POST", "/compliance/privacy-requests/:privacyRequest/disclosures", route164],
  ["POST", "/compliance/privacy-requests/:privacyRequest/erasures", route165],
  ["GET", "/compliance/privacy-requests/:privacyRequest/verifications", route166],
  ["POST", "/compliance/privacy-requests/:privacyRequest/verifications", route166],
  ["GET", "/compliance/whistleblowing-access-events", route168],
  ["GET", "/compliance/whistleblowing-designations", route169],
  ["POST", "/compliance/whistleblowing-designations", route169],
  ["POST", "/compliance/whistleblowing-entries", route170],
  ["GET", "/compliance/whistleblowing-exclusions", route171],
  ["POST", "/compliance/whistleblowing-exclusions", route171],
  ["POST", "/compliance/whistleblowing-follow-ups", route172],
  ["GET", "/compliance/whistleblowing-handlers", route173],
  ["GET", "/compliance/whistleblowing-notices", route174],
  ["POST", "/compliance/whistleblowing-notices", route174],
  ["GET", "/compliance/whistleblowing-report-contents", route175],
  ["POST", "/compliance/whistleblowing-report-revisions", route176],
  ["GET", "/compliance/whistleblowing-reports", route177],
  ["POST", "/compliance/whistleblowing-submissions", route178],
  ["GET", "/compliance/whistleblowing-summaries", route179],
  ["GET", "/external/affiliations", route185],
  ["POST", "/external/affiliations", route185],
  ["DELETE", "/external/affiliations/:affiliation", route184],
  ["GET", "/external/affiliations/:affiliation/notes", route181],
  ["POST", "/external/affiliations/:affiliation/notes", route181],
  ["DELETE", "/external/affiliations/:affiliation/notes/:note", route180],
  ["GET", "/external/affiliations/:affiliation/roles", route183],
  ["POST", "/external/affiliations/:affiliation/roles", route183],
  ["DELETE", "/external/affiliations/:affiliation/roles/:role", route182],
  ["GET", "/external/bank-accounts", route187],
  ["POST", "/external/bank-accounts", route187],
  ["DELETE", "/external/bank-accounts/:bankAccount", route186],
  ["GET", "/external/contacts", route189],
  ["POST", "/external/contacts", route189],
  ["DELETE", "/external/contacts/:contact", route188],
  ["GET", "/external/counterparties", route191],
  ["POST", "/external/counterparties", route191],
  ["DELETE", "/external/counterparties/:counterparty", route190],
  ["GET", "/external/credit-limits", route193],
  ["POST", "/external/credit-limits", route193],
  ["GET", "/external/credit-limits/effective", route192],
  ["GET", "/external/organizations", route203],
  ["POST", "/external/organizations", route203],
  ["POST", "/external/organizations/registrations", route200],
  ["GET", "/external/organizations/relations", route202],
  ["POST", "/external/organizations/relations", route202],
  ["DELETE", "/external/organizations/relations/:relation", route201],
  ["DELETE", "/external/organizations/:organization", route199],
  ["GET", "/external/organizations/:organization/chart", route194],
  ["GET", "/external/organizations/:organization/departments", route196],
  ["POST", "/external/organizations/:organization/departments", route196],
  ["DELETE", "/external/organizations/:organization/departments/:department", route195],
  ["GET", "/external/organizations/:organization/notes", route198],
  ["POST", "/external/organizations/:organization/notes", route198],
  ["DELETE", "/external/organizations/:organization/notes/:note", route197],
  ["GET", "/external/people", route208],
  ["POST", "/external/people", route208],
  ["POST", "/external/people/registrations", route207],
  ["DELETE", "/external/people/:person", route206],
  ["GET", "/external/people/:person/notes", route205],
  ["POST", "/external/people/:person/notes", route205],
  ["DELETE", "/external/people/:person/notes/:note", route204],
  ["GET", "/external/screenings", route210],
  ["POST", "/external/screenings", route210],
  ["DELETE", "/external/screenings/:screening", route209],
  ["GET", "/goal/objectives", route216],
  ["POST", "/goal/objectives", route216],
  ["GET", "/goal/objectives/indicators", route213],
  ["POST", "/goal/objectives/indicators", route213],
  ["DELETE", "/goal/objectives/indicators/:indicator", route212],
  ["GET", "/goal/objectives/measurements", route215],
  ["POST", "/goal/objectives/measurements", route215],
  ["DELETE", "/goal/objectives/measurements/:measurement", route214],
  ["DELETE", "/goal/objectives/:objective", route211],
  ["GET", "/governance/meetings", route221],
  ["POST", "/governance/meetings", route221],
  ["GET", "/governance/meetings/:meeting", route220],
  ["POST", "/governance/meetings/:meeting/minutes", route217],
  ["POST", "/governance/meetings/:meeting/resolutions", route218],
  ["POST", "/governance/meetings/:meeting/signatures", route219],
  ["GET", "/governance/regulations", route226],
  ["POST", "/governance/regulations", route226],
  ["GET", "/governance/regulations/effective", route225],
  ["GET", "/governance/regulations/:regulation/acknowledgments", route222],
  ["POST", "/governance/regulations/:regulation/acknowledgments", route222],
  ["GET", "/governance/regulations/:regulation/events", route223],
  ["POST", "/governance/regulations/:regulation/events", route223],
  [
    "GET",
    "/governance/regulations/:regulation/revisions/:revision/documents/:attachmentId",
    route224,
  ],
  ["GET", "/governance/resolution-articles", route227],
  ["POST", "/governance/resolution-articles", route227],
  ["GET", "/governance/resolution-inspections", route228],
  ["POST", "/governance/resolution-inspections", route228],
  ["GET", "/governance/shareholder-classes", route229],
  ["POST", "/governance/shareholder-classes", route229],
  ["GET", "/governance/shareholder-inspections", route230],
  ["POST", "/governance/shareholder-inspections", route230],
  ["GET", "/governance/shareholder-movements", route231],
  ["POST", "/governance/shareholder-movements", route231],
  ["GET", "/governance/shareholder-register", route232],
  ["GET", "/governance/shareholders", route235],
  ["POST", "/governance/shareholders", route235],
  ["GET", "/governance/shareholders/:shareholder", route234],
  ["POST", "/governance/shareholders/:shareholder/links", route233],
  ["GET", "/governance/written-resolutions", route238],
  ["POST", "/governance/written-resolutions", route238],
  ["GET", "/governance/written-resolutions/:writtenResolution", route237],
  ["POST", "/governance/written-resolutions/:writtenResolution/consents", route236],
  ["GET", "/knowledge/announcements", route242],
  ["POST", "/knowledge/announcements", route242],
  ["DELETE", "/knowledge/announcements/:announcement", route241],
  ["GET", "/knowledge/announcements/:announcement/acknowledgments", route239],
  ["POST", "/knowledge/announcements/:announcement/acknowledgments", route239],
  ["POST", "/knowledge/announcements/:announcement/reminders", route240],
  ["GET", "/knowledge/documents", route244],
  ["POST", "/knowledge/documents", route244],
  ["DELETE", "/knowledge/documents/:document", route243],
  ["GET", "/knowledge/files", route248],
  ["POST", "/knowledge/files", route248],
  ["DELETE", "/knowledge/files/:file", route247],
  ["PUT", "/knowledge/files/:file/links/:type/:record", route245],
  ["DELETE", "/knowledge/files/:file/links/:type/:record", route245],
  ["GET", "/knowledge/files/:file/revisions/:revision/attachments/:attachmentId", route246],
  ["GET", "/marketing/campaigns", route254],
  ["POST", "/marketing/campaigns", route254],
  ["GET", "/marketing/campaigns/members", route252],
  ["POST", "/marketing/campaigns/members", route252],
  ["POST", "/marketing/campaigns/members/additions", route251],
  ["GET", "/marketing/campaigns/summaries", route253],
  ["DELETE", "/marketing/campaigns/:campaign", route250],
  ["DELETE", "/marketing/campaigns/:campaign/members/:type/:record", route249],
  ["GET", "/marketing/leads", route257],
  ["POST", "/marketing/leads", route257],
  ["DELETE", "/marketing/leads/:lead", route256],
  ["POST", "/marketing/leads/:lead/conversion", route255],
  ["GET", "/safety/accidents", route259],
  ["POST", "/safety/accidents", route259],
  ["GET", "/safety/accidents/reports", route258],
  ["POST", "/safety/accidents/reports", route258],
  ["GET", "/safety/committees", route261],
  ["POST", "/safety/committees", route261],
  ["GET", "/safety/committees/meetings", route260],
  ["POST", "/safety/committees/meetings", route260],
  ["GET", "/safety/driving/alcohol-checks", route262],
  ["POST", "/safety/driving/alcohol-checks", route262],
  ["GET", "/safety/driving/detectors", route263],
  ["POST", "/safety/driving/detectors", route263],
  ["GET", "/safety/driving/logs", route264],
  ["POST", "/safety/driving/logs", route264],
  ["GET", "/safety/driving/maintenances", route265],
  ["POST", "/safety/driving/maintenances", route265],
  ["GET", "/safety/driving/managers", route266],
  ["POST", "/safety/driving/managers", route266],
  ["GET", "/safety/health/access-events", route267],
  ["GET", "/safety/health/designations", route268],
  ["POST", "/safety/health/designations", route268],
  ["GET", "/safety/health/records", route270],
  ["POST", "/safety/health/records", route270],
  ["GET", "/safety/health/records/:record", route269],
  ["GET", "/support/feedback", route276],
  ["POST", "/support/feedback", route276],
  ["GET", "/support/feedback/labels", route275],
  ["POST", "/support/feedback/labels", route275],
  ["DELETE", "/support/feedback/labels/:label", route274],
  ["DELETE", "/support/feedback/:feedback", route273],
  ["POST", "/support/feedback/:feedback/changes", route271],
  ["GET", "/support/feedback/:feedback/replies", route272],
  ["POST", "/support/feedback/:feedback/replies", route272],
  ["GET", "/support/inquiries", route282],
  ["POST", "/support/inquiries", route282],
  ["GET", "/support/inquiries/disclosure", route281],
  ["GET", "/support/inquiries/:inquiry/entries", route277],
  ["POST", "/support/inquiries/:inquiry/entries", route277],
  ["POST", "/support/inquiries/:inquiry/erasure", route278],
  ["GET", "/support/inquiries/:inquiry/harassment", route279],
  ["POST", "/support/inquiries/:inquiry/harassment", route279],
  ["GET", "/support/inquiries/:inquiry/links", route280],
  ["POST", "/support/inquiries/:inquiry/links", route280],
  ["GET", "/system/accounts", route290],
  ["POST", "/system/accounts", route290],
  ["GET", "/system/accounts/:accountId", route289],
  ["PATCH", "/system/accounts/:accountId", route289],
  ["GET", "/system/accounts/:accountId/identities", route284],
  ["POST", "/system/accounts/:accountId/identities", route284],
  ["GET", "/system/accounts/:accountId/identities/:identityId", route283],
  ["DELETE", "/system/accounts/:accountId/identities/:identityId", route283],
  ["POST", "/system/accounts/:accountId/passkey-enrollments", route285],
  ["PATCH", "/system/accounts/:accountId/password-credentials", route286],
  ["GET", "/system/accounts/:accountId/role-bindings", route288],
  ["POST", "/system/accounts/:accountId/role-bindings", route288],
  ["DELETE", "/system/accounts/:accountId/role-bindings/:bindingId", route287],
  ["GET", "/system/applications", route293],
  ["POST", "/system/applications", route293],
  ["PATCH", "/system/applications/:application", route292],
  ["GET", "/system/applications/:application/access", route291],
  ["POST", "/system/attachments", route298],
  ["POST", "/system/attachments/purge-unlinked", route297],
  ["GET", "/system/attachments/:attachmentId", route296],
  ["GET", "/system/attachments/:attachmentId/preservations", route295],
  ["POST", "/system/attachments/:attachmentId/preservations", route295],
  ["POST", "/system/attachments/:attachmentId/preservations/:preservationId/release", route294],
  ["GET", "/system/audit-disclosure-policies", route299],
  ["POST", "/system/audit-disclosure-policies", route299],
  ["GET", "/system/audit-events", route301],
  ["GET", "/system/audit-events/:eventId", route300],
  ["POST", "/system/auth/password/reset", route302],
  ["PATCH", "/system/auth/password/reset", route302],
  ["GET", "/system/batch-jobs", route303],
  ["POST", "/system/bootstrap", route304],
  ["GET", "/system/connectors", route306],
  ["POST", "/system/connectors", route306],
  ["PATCH", "/system/connectors/:connectorId", route305],
  ["GET", "/system/health", route307],
  ["POST", "/system/machine-sessions", route308],
  ["GET", "/system/notifications", route311],
  ["POST", "/system/notifications", route311],
  ["PATCH", "/system/notifications", route311],
  ["GET", "/system/notifications/messages", route310],
  ["POST", "/system/notifications/messages", route310],
  ["GET", "/system/notifications/unread-count", route312],
  ["GET", "/system/notifications/:notification", route309],
  ["PATCH", "/system/notifications/:notification", route309],
  ["DELETE", "/system/notifications/:notification", route309],
  ["POST", "/system/passkey-recoveries", route313],
  ["GET", "/system/permission-definitions", route314],
  ["GET", "/system/principals", route318],
  ["POST", "/system/principals", route318],
  ["GET", "/system/principals/:principalId", route317],
  ["PATCH", "/system/principals/:principalId", route317],
  ["GET", "/system/principals/:principalId/machine-credentials", route316],
  ["POST", "/system/principals/:principalId/machine-credentials", route316],
  ["DELETE", "/system/principals/:principalId/machine-credentials/:credentialId", route315],
  ["GET", "/system/roles", route320],
  ["POST", "/system/roles", route320],
  ["GET", "/system/roles/:roleId", route319],
  ["PATCH", "/system/roles/:roleId", route319],
  ["DELETE", "/system/roles/:roleId", route319],
  ["POST", "/system/step-up-grants", route321],
  ["GET", "/talent/development", route323],
  ["POST", "/talent/development", route323],
  ["DELETE", "/talent/development/:development", route322],
  ["GET", "/talent/meetings", route325],
  ["POST", "/talent/meetings", route325],
  ["DELETE", "/talent/meetings/:meeting", route324],
  ["GET", "/talent/recognition", route327],
  ["POST", "/talent/recognition", route327],
  ["DELETE", "/talent/recognition/:recognition", route326],
  ["GET", "/talent/recruitments/applications", route328],
  ["POST", "/talent/recruitments/applications", route328],
  ["GET", "/talent/recruitments/erasures", route329],
  ["POST", "/talent/recruitments/erasures", route329],
  ["GET", "/talent/recruitments/postings", route330],
  ["POST", "/talent/recruitments/postings", route330],
  ["GET", "/talent/responses", route332],
  ["POST", "/talent/responses", route332],
  ["DELETE", "/talent/responses/:response", route331],
  ["GET", "/talent/reviews/cycles", route334],
  ["POST", "/talent/reviews/cycles", route334],
  ["GET", "/talent/reviews/cycles/:cycle", route333],
  ["GET", "/talent/reviews/sheets", route338],
  ["POST", "/talent/reviews/sheets", route338],
  ["GET", "/talent/reviews/sheets/:sheet", route337],
  ["POST", "/talent/reviews/sheets/:sheet/commands", route335],
  ["GET", "/talent/reviews/sheets/:sheet/history", route336],
  ["GET", "/talent/surveys", route340],
  ["POST", "/talent/surveys", route340],
  ["DELETE", "/talent/surveys/:survey", route339],
  ["GET", "/work/plans/phases", route343],
  ["POST", "/work/plans/phases", route343],
  ["DELETE", "/work/plans/phases/:phase", route342],
  ["GET", "/work/plans/phases/:phase/impact", route341],
  ["GET", "/work/plans/reports", route345],
  ["POST", "/work/plans/reports", route345],
  ["DELETE", "/work/plans/reports/:report", route344],
  ["GET", "/work/projects", route347],
  ["POST", "/work/projects", route347],
  ["DELETE", "/work/projects/:record", route346],
  ["GET", "/work/routines/definitions", route350],
  ["POST", "/work/routines/definitions", route350],
  ["DELETE", "/work/routines/definitions/:slug", route349],
  ["POST", "/work/routines/definitions/:slug/replacement", route348],
  ["GET", "/work/routines/runs", route352],
  ["POST", "/work/routines/runs", route352],
  ["DELETE", "/work/routines/runs/:run", route351],
  ["GET", "/work/tasks", route364],
  ["POST", "/work/tasks", route364],
  ["GET", "/work/tasks/:task", route363],
  ["DELETE", "/work/tasks/:task", route363],
  ["POST", "/work/tasks/:task/accept", route353],
  ["POST", "/work/tasks/:task/approve", route354],
  ["POST", "/work/tasks/:task/cancel", route355],
  ["GET", "/work/tasks/:task/evidence/:attachmentId", route356],
  ["POST", "/work/tasks/:task/handovers", route359],
  ["POST", "/work/tasks/:task/handovers/accept", route357],
  ["POST", "/work/tasks/:task/handovers/decline", route358],
  ["GET", "/work/tasks/:task/history", route360],
  ["POST", "/work/tasks/:task/results", route361],
  ["POST", "/work/tasks/:task/return", route362],
]

export function createRuntimeApp() {
  const app = createAppBase()
  for (const [method, path, load] of ROUTES) {
    app.on(method, path, lazyRouteHandlers(load, method, path))
  }
  return app
}
