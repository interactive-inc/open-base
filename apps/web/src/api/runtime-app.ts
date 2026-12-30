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
const route48: RouteModuleLoader = () => import("@/routes/catalog.offerings")
const route47: RouteModuleLoader = () => import("@/routes/catalog.offerings.$offering")
const route50: RouteModuleLoader = () => import("@/routes/catalog.price-lists")
const route49: RouteModuleLoader = () => import("@/routes/catalog.price-lists.$priceList")
const route54: RouteModuleLoader = () => import("@/routes/commerce.activities")
const route51: RouteModuleLoader = () => import("@/routes/commerce.activities.$activity")
const route52: RouteModuleLoader = () => import("@/routes/commerce.activities.counts")
const route53: RouteModuleLoader = () => import("@/routes/commerce.activities.summaries")
const route56: RouteModuleLoader = () => import("@/routes/commerce.contracts")
const route55: RouteModuleLoader = () =>
  import("@/routes/commerce.contracts.$contract.revisions.$revision.documents.$attachmentId")
const route58: RouteModuleLoader = () => import("@/routes/commerce.inventory.items")
const route57: RouteModuleLoader = () => import("@/routes/commerce.inventory.items.$item")
const route60: RouteModuleLoader = () => import("@/routes/commerce.inventory.locations")
const route59: RouteModuleLoader = () => import("@/routes/commerce.inventory.locations.$location")
const route61: RouteModuleLoader = () => import("@/routes/commerce.inventory.movements")
const route62: RouteModuleLoader = () => import("@/routes/commerce.inventory.on-hand")
const route63: RouteModuleLoader = () => import("@/routes/commerce.inventory.stocktakes")
const route64: RouteModuleLoader = () => import("@/routes/commerce.inventory.valuation")
const route68: RouteModuleLoader = () => import("@/routes/commerce.opportunities")
const route65: RouteModuleLoader = () => import("@/routes/commerce.opportunities.$opportunity")
const route67: RouteModuleLoader = () => import("@/routes/commerce.opportunities.stages")
const route66: RouteModuleLoader = () => import("@/routes/commerce.opportunities.stages.$stage")
const route69: RouteModuleLoader = () => import("@/routes/commerce.orders")
const route70: RouteModuleLoader = () => import("@/routes/commerce.purchases")
const route71: RouteModuleLoader = () => import("@/routes/commerce.quotations")
const route73: RouteModuleLoader = () => import("@/routes/commerce.signatures")
const route72: RouteModuleLoader = () =>
  import("@/routes/commerce.signatures.$signature.revisions.$revision.documents.$attachmentId")
const route78: RouteModuleLoader = () => import("@/routes/commerce.targets")
const route75: RouteModuleLoader = () => import("@/routes/commerce.targets.$target")
const route74: RouteModuleLoader = () => import("@/routes/commerce.targets.$target.outlook")
const route77: RouteModuleLoader = () => import("@/routes/commerce.targets.snapshots")
const route76: RouteModuleLoader = () => import("@/routes/commerce.targets.snapshots.$snapshot")
const route79: RouteModuleLoader = () => import("@/routes/company.account-directory")
const route80: RouteModuleLoader = () => import("@/routes/company.account-employee-links")
const route89: RouteModuleLoader = () => import("@/routes/company.application-requests")
const route85: RouteModuleLoader = () =>
  import("@/routes/company.application-requests.$applicationRequest")
const route81: RouteModuleLoader = () =>
  import("@/routes/company.application-requests.$applicationRequest.approve")
const route82: RouteModuleLoader = () =>
  import("@/routes/company.application-requests.$applicationRequest.reassign-workflow-step")
const route83: RouteModuleLoader = () =>
  import("@/routes/company.application-requests.$applicationRequest.reject")
const route84: RouteModuleLoader = () =>
  import("@/routes/company.application-requests.$applicationRequest.resubmit")
const route86: RouteModuleLoader = () => import("@/routes/company.application-requests.admin")
const route87: RouteModuleLoader = () => import("@/routes/company.application-requests.inbox")
const route88: RouteModuleLoader = () => import("@/routes/company.application-requests.me")
const route90: RouteModuleLoader = () =>
  import("@/routes/company.application-requests.workflow-repairs")
const route93: RouteModuleLoader = () => import("@/routes/company.application-templates")
const route91: RouteModuleLoader = () => import("@/routes/company.application-templates.$code")
const route92: RouteModuleLoader = () =>
  import("@/routes/company.application-templates.$code.workflow")
const route95: RouteModuleLoader = () => import("@/routes/company.approval-delegations")
const route94: RouteModuleLoader = () =>
  import("@/routes/company.approval-delegations.$approvalDelegation")
const route96: RouteModuleLoader = () => import("@/routes/company.audit-event-exports")
const route98: RouteModuleLoader = () => import("@/routes/company.audit-events")
const route97: RouteModuleLoader = () => import("@/routes/company.audit-events.$eventId")
const route99: RouteModuleLoader = () => import("@/routes/company.authority-resolutions")
const route100: RouteModuleLoader = () => import("@/routes/company.bootstrap")
const route103: RouteModuleLoader = () => import("@/routes/company.calendars")
const route101: RouteModuleLoader = () => import("@/routes/company.calendars.$calendar")
const route102: RouteModuleLoader = () => import("@/routes/company.calendars.business-days")
const route104: RouteModuleLoader = () => import("@/routes/company.capabilities")
const route105: RouteModuleLoader = () => import("@/routes/company.changes")
const route106: RouteModuleLoader = () => import("@/routes/company.current-profile")
const route108: RouteModuleLoader = () => import("@/routes/company.dashboard")
const route107: RouteModuleLoader = () => import("@/routes/company.dashboard.management")
const route109: RouteModuleLoader = () => import("@/routes/company.definitions")
const route111: RouteModuleLoader = () => import("@/routes/company.employee-directory")
const route110: RouteModuleLoader = () => import("@/routes/company.employee-directory.$code")
const route112: RouteModuleLoader = () => import("@/routes/company.employee-lifecycle.$code.events")
const route113: RouteModuleLoader = () => import("@/routes/company.employee-lifecycle.$code.state")
const route114: RouteModuleLoader = () => import("@/routes/company.employee-registrations")
const route115: RouteModuleLoader = () => import("@/routes/company.employees")
const route116: RouteModuleLoader = () => import("@/routes/company.employment-start-corrections")
const route117: RouteModuleLoader = () => import("@/routes/company.employments")
const route118: RouteModuleLoader = () => import("@/routes/company.external-identity-imports")
const route119: RouteModuleLoader = () => import("@/routes/company.features")
const route120: RouteModuleLoader = () => import("@/routes/company.grade-assignment-history")
const route121: RouteModuleLoader = () => import("@/routes/company.inbox.counts")
const route122: RouteModuleLoader = () => import("@/routes/company.my-direct-reports")
const route123: RouteModuleLoader = () => import("@/routes/company.my-organization-units")
const route124: RouteModuleLoader = () => import("@/routes/company.my-profile")
const route125: RouteModuleLoader = () => import("@/routes/company.my-unit-access")
const route126: RouteModuleLoader = () => import("@/routes/company.notifications")
const route127: RouteModuleLoader = () => import("@/routes/company.officers")
const route128: RouteModuleLoader = () => import("@/routes/company.organization-changes")
const route129: RouteModuleLoader = () => import("@/routes/company.organization-profile")
const route130: RouteModuleLoader = () => import("@/routes/company.organization-snapshots")
const route131: RouteModuleLoader = () => import("@/routes/company.organization-tree")
const route134: RouteModuleLoader = () => import("@/routes/company.organization-units")
const route133: RouteModuleLoader = () => import("@/routes/company.organization-units.$code")
const route132: RouteModuleLoader = () =>
  import("@/routes/company.organization-units.$code.members")
const route135: RouteModuleLoader = () => import("@/routes/company.people")
const route136: RouteModuleLoader = () => import("@/routes/company.person-external-accounts")
const route138: RouteModuleLoader = () => import("@/routes/company.personal-data-erasure-requests")
const route137: RouteModuleLoader = () =>
  import("@/routes/company.personal-data-erasure-requests.$personalDataErasureRequest.execute")
const route139: RouteModuleLoader = () => import("@/routes/company.personnel-action-events")
const route140: RouteModuleLoader = () => import("@/routes/company.personnel-action-executions")
const route141: RouteModuleLoader = () => import("@/routes/company.personnel-action-requests")
const route142: RouteModuleLoader = () => import("@/routes/company.personnel-actions")
const route143: RouteModuleLoader = () => import("@/routes/company.personnel-annotations")
const route144: RouteModuleLoader = () => import("@/routes/company.profile")
const route145: RouteModuleLoader = () => import("@/routes/company.reporting-lines.$employeeCode")
const route146: RouteModuleLoader = () =>
  import("@/routes/company.resource-history.$type.$resource")
const route147: RouteModuleLoader = () => import("@/routes/company.unit-roles")
const route152: RouteModuleLoader = () => import("@/routes/company.units")
const route151: RouteModuleLoader = () => import("@/routes/company.units.$unit")
const route148: RouteModuleLoader = () => import("@/routes/company.units.$unit.members.$account")
const route149: RouteModuleLoader = () => import("@/routes/company.units.$unit.privacy")
const route150: RouteModuleLoader = () => import("@/routes/company.units.$unit.roles.$role")
const route153: RouteModuleLoader = () => import("@/routes/compliance.incident-deadlines")
const route159: RouteModuleLoader = () => import("@/routes/compliance.incidents")
const route158: RouteModuleLoader = () => import("@/routes/compliance.incidents.$incident")
const route154: RouteModuleLoader = () => import("@/routes/compliance.incidents.$incident.entries")
const route155: RouteModuleLoader = () =>
  import("@/routes/compliance.incidents.$incident.judgments")
const route156: RouteModuleLoader = () =>
  import("@/routes/compliance.incidents.$incident.reminders")
const route157: RouteModuleLoader = () => import("@/routes/compliance.incidents.$incident.reports")
const route160: RouteModuleLoader = () => import("@/routes/compliance.privacy-notices")
const route161: RouteModuleLoader = () => import("@/routes/compliance.privacy-provisions")
const route166: RouteModuleLoader = () => import("@/routes/compliance.privacy-requests")
const route162: RouteModuleLoader = () =>
  import("@/routes/compliance.privacy-requests.$privacyRequest.actions")
const route163: RouteModuleLoader = () =>
  import("@/routes/compliance.privacy-requests.$privacyRequest.disclosures")
const route164: RouteModuleLoader = () =>
  import("@/routes/compliance.privacy-requests.$privacyRequest.erasures")
const route165: RouteModuleLoader = () =>
  import("@/routes/compliance.privacy-requests.$privacyRequest.verifications")
const route167: RouteModuleLoader = () => import("@/routes/compliance.whistleblowing-access-events")
const route168: RouteModuleLoader = () => import("@/routes/compliance.whistleblowing-designations")
const route169: RouteModuleLoader = () => import("@/routes/compliance.whistleblowing-entries")
const route170: RouteModuleLoader = () => import("@/routes/compliance.whistleblowing-exclusions")
const route171: RouteModuleLoader = () => import("@/routes/compliance.whistleblowing-follow-ups")
const route172: RouteModuleLoader = () => import("@/routes/compliance.whistleblowing-handlers")
const route173: RouteModuleLoader = () => import("@/routes/compliance.whistleblowing-notices")
const route174: RouteModuleLoader = () =>
  import("@/routes/compliance.whistleblowing-report-contents")
const route175: RouteModuleLoader = () =>
  import("@/routes/compliance.whistleblowing-report-revisions")
const route176: RouteModuleLoader = () => import("@/routes/compliance.whistleblowing-reports")
const route177: RouteModuleLoader = () => import("@/routes/compliance.whistleblowing-submissions")
const route178: RouteModuleLoader = () => import("@/routes/compliance.whistleblowing-summaries")
const route184: RouteModuleLoader = () => import("@/routes/external.affiliations")
const route183: RouteModuleLoader = () => import("@/routes/external.affiliations.$affiliation")
const route180: RouteModuleLoader = () =>
  import("@/routes/external.affiliations.$affiliation.notes")
const route179: RouteModuleLoader = () =>
  import("@/routes/external.affiliations.$affiliation.notes.$note")
const route182: RouteModuleLoader = () =>
  import("@/routes/external.affiliations.$affiliation.roles")
const route181: RouteModuleLoader = () =>
  import("@/routes/external.affiliations.$affiliation.roles.$role")
const route186: RouteModuleLoader = () => import("@/routes/external.bank-accounts")
const route185: RouteModuleLoader = () => import("@/routes/external.bank-accounts.$bankAccount")
const route188: RouteModuleLoader = () => import("@/routes/external.contacts")
const route187: RouteModuleLoader = () => import("@/routes/external.contacts.$contact")
const route190: RouteModuleLoader = () => import("@/routes/external.counterparties")
const route189: RouteModuleLoader = () => import("@/routes/external.counterparties.$counterparty")
const route192: RouteModuleLoader = () => import("@/routes/external.credit-limits")
const route191: RouteModuleLoader = () => import("@/routes/external.credit-limits.effective")
const route202: RouteModuleLoader = () => import("@/routes/external.organizations")
const route198: RouteModuleLoader = () => import("@/routes/external.organizations.$organization")
const route193: RouteModuleLoader = () =>
  import("@/routes/external.organizations.$organization.chart")
const route195: RouteModuleLoader = () =>
  import("@/routes/external.organizations.$organization.departments")
const route194: RouteModuleLoader = () =>
  import("@/routes/external.organizations.$organization.departments.$department")
const route197: RouteModuleLoader = () =>
  import("@/routes/external.organizations.$organization.notes")
const route196: RouteModuleLoader = () =>
  import("@/routes/external.organizations.$organization.notes.$note")
const route199: RouteModuleLoader = () => import("@/routes/external.organizations.registrations")
const route201: RouteModuleLoader = () => import("@/routes/external.organizations.relations")
const route200: RouteModuleLoader = () =>
  import("@/routes/external.organizations.relations.$relation")
const route207: RouteModuleLoader = () => import("@/routes/external.people")
const route205: RouteModuleLoader = () => import("@/routes/external.people.$person")
const route204: RouteModuleLoader = () => import("@/routes/external.people.$person.notes")
const route203: RouteModuleLoader = () => import("@/routes/external.people.$person.notes.$note")
const route206: RouteModuleLoader = () => import("@/routes/external.people.registrations")
const route209: RouteModuleLoader = () => import("@/routes/external.screenings")
const route208: RouteModuleLoader = () => import("@/routes/external.screenings.$screening")
const route215: RouteModuleLoader = () => import("@/routes/goal.objectives")
const route210: RouteModuleLoader = () => import("@/routes/goal.objectives.$objective")
const route212: RouteModuleLoader = () => import("@/routes/goal.objectives.indicators")
const route211: RouteModuleLoader = () => import("@/routes/goal.objectives.indicators.$indicator")
const route214: RouteModuleLoader = () => import("@/routes/goal.objectives.measurements")
const route213: RouteModuleLoader = () =>
  import("@/routes/goal.objectives.measurements.$measurement")
const route220: RouteModuleLoader = () => import("@/routes/governance.meetings")
const route219: RouteModuleLoader = () => import("@/routes/governance.meetings.$meeting")
const route216: RouteModuleLoader = () => import("@/routes/governance.meetings.$meeting.minutes")
const route217: RouteModuleLoader = () =>
  import("@/routes/governance.meetings.$meeting.resolutions")
const route218: RouteModuleLoader = () => import("@/routes/governance.meetings.$meeting.signatures")
const route225: RouteModuleLoader = () => import("@/routes/governance.regulations")
const route221: RouteModuleLoader = () =>
  import("@/routes/governance.regulations.$regulation.acknowledgments")
const route222: RouteModuleLoader = () =>
  import("@/routes/governance.regulations.$regulation.events")
const route223: RouteModuleLoader = () =>
  import("@/routes/governance.regulations.$regulation.revisions.$revision.documents.$attachmentId")
const route224: RouteModuleLoader = () => import("@/routes/governance.regulations.effective")
const route226: RouteModuleLoader = () => import("@/routes/governance.resolution-articles")
const route227: RouteModuleLoader = () => import("@/routes/governance.resolution-inspections")
const route228: RouteModuleLoader = () => import("@/routes/governance.shareholder-classes")
const route229: RouteModuleLoader = () => import("@/routes/governance.shareholder-inspections")
const route230: RouteModuleLoader = () => import("@/routes/governance.shareholder-movements")
const route231: RouteModuleLoader = () => import("@/routes/governance.shareholder-register")
const route234: RouteModuleLoader = () => import("@/routes/governance.shareholders")
const route233: RouteModuleLoader = () => import("@/routes/governance.shareholders.$shareholder")
const route232: RouteModuleLoader = () =>
  import("@/routes/governance.shareholders.$shareholder.links")
const route237: RouteModuleLoader = () => import("@/routes/governance.written-resolutions")
const route236: RouteModuleLoader = () =>
  import("@/routes/governance.written-resolutions.$writtenResolution")
const route235: RouteModuleLoader = () =>
  import("@/routes/governance.written-resolutions.$writtenResolution.consents")
const route241: RouteModuleLoader = () => import("@/routes/knowledge.announcements")
const route240: RouteModuleLoader = () => import("@/routes/knowledge.announcements.$announcement")
const route238: RouteModuleLoader = () =>
  import("@/routes/knowledge.announcements.$announcement.acknowledgments")
const route239: RouteModuleLoader = () =>
  import("@/routes/knowledge.announcements.$announcement.reminders")
const route243: RouteModuleLoader = () => import("@/routes/knowledge.documents")
const route242: RouteModuleLoader = () => import("@/routes/knowledge.documents.$document")
const route247: RouteModuleLoader = () => import("@/routes/knowledge.files")
const route246: RouteModuleLoader = () => import("@/routes/knowledge.files.$file")
const route244: RouteModuleLoader = () =>
  import("@/routes/knowledge.files.$file.links.$type.$record")
const route245: RouteModuleLoader = () =>
  import("@/routes/knowledge.files.$file.revisions.$revision.attachments.$attachmentId")
const route253: RouteModuleLoader = () => import("@/routes/marketing.campaigns")
const route249: RouteModuleLoader = () => import("@/routes/marketing.campaigns.$campaign")
const route248: RouteModuleLoader = () =>
  import("@/routes/marketing.campaigns.$campaign.members.$type.$record")
const route251: RouteModuleLoader = () => import("@/routes/marketing.campaigns.members")
const route250: RouteModuleLoader = () => import("@/routes/marketing.campaigns.members.additions")
const route252: RouteModuleLoader = () => import("@/routes/marketing.campaigns.summaries")
const route256: RouteModuleLoader = () => import("@/routes/marketing.leads")
const route255: RouteModuleLoader = () => import("@/routes/marketing.leads.$lead")
const route254: RouteModuleLoader = () => import("@/routes/marketing.leads.$lead.conversion")
const route258: RouteModuleLoader = () => import("@/routes/safety.accidents")
const route257: RouteModuleLoader = () => import("@/routes/safety.accidents.reports")
const route260: RouteModuleLoader = () => import("@/routes/safety.committees")
const route259: RouteModuleLoader = () => import("@/routes/safety.committees.meetings")
const route261: RouteModuleLoader = () => import("@/routes/safety.driving.alcohol-checks")
const route262: RouteModuleLoader = () => import("@/routes/safety.driving.detectors")
const route263: RouteModuleLoader = () => import("@/routes/safety.driving.logs")
const route264: RouteModuleLoader = () => import("@/routes/safety.driving.maintenances")
const route265: RouteModuleLoader = () => import("@/routes/safety.driving.managers")
const route266: RouteModuleLoader = () => import("@/routes/safety.health.access-events")
const route267: RouteModuleLoader = () => import("@/routes/safety.health.designations")
const route269: RouteModuleLoader = () => import("@/routes/safety.health.records")
const route268: RouteModuleLoader = () => import("@/routes/safety.health.records.$record")
const route275: RouteModuleLoader = () => import("@/routes/support.feedback")
const route272: RouteModuleLoader = () => import("@/routes/support.feedback.$feedback")
const route270: RouteModuleLoader = () => import("@/routes/support.feedback.$feedback.changes")
const route271: RouteModuleLoader = () => import("@/routes/support.feedback.$feedback.replies")
const route274: RouteModuleLoader = () => import("@/routes/support.feedback.labels")
const route273: RouteModuleLoader = () => import("@/routes/support.feedback.labels.$label")
const route281: RouteModuleLoader = () => import("@/routes/support.inquiries")
const route276: RouteModuleLoader = () => import("@/routes/support.inquiries.$inquiry.entries")
const route277: RouteModuleLoader = () => import("@/routes/support.inquiries.$inquiry.erasure")
const route278: RouteModuleLoader = () => import("@/routes/support.inquiries.$inquiry.harassment")
const route279: RouteModuleLoader = () => import("@/routes/support.inquiries.$inquiry.links")
const route280: RouteModuleLoader = () => import("@/routes/support.inquiries.disclosure")
const route289: RouteModuleLoader = () => import("@/routes/system.accounts")
const route288: RouteModuleLoader = () => import("@/routes/system.accounts.$accountId")
const route283: RouteModuleLoader = () => import("@/routes/system.accounts.$accountId.identities")
const route282: RouteModuleLoader = () =>
  import("@/routes/system.accounts.$accountId.identities.$identityId")
const route284: RouteModuleLoader = () =>
  import("@/routes/system.accounts.$accountId.passkey-enrollments")
const route285: RouteModuleLoader = () =>
  import("@/routes/system.accounts.$accountId.password-credentials")
const route287: RouteModuleLoader = () =>
  import("@/routes/system.accounts.$accountId.role-bindings")
const route286: RouteModuleLoader = () =>
  import("@/routes/system.accounts.$accountId.role-bindings.$bindingId")
const route292: RouteModuleLoader = () => import("@/routes/system.applications")
const route291: RouteModuleLoader = () => import("@/routes/system.applications.$application")
const route290: RouteModuleLoader = () => import("@/routes/system.applications.$application.access")
const route297: RouteModuleLoader = () => import("@/routes/system.attachments")
const route295: RouteModuleLoader = () => import("@/routes/system.attachments.$attachmentId")
const route294: RouteModuleLoader = () =>
  import("@/routes/system.attachments.$attachmentId.preservations")
const route293: RouteModuleLoader = () =>
  import("@/routes/system.attachments.$attachmentId.preservations.$preservationId.release")
const route296: RouteModuleLoader = () => import("@/routes/system.attachments.purge-unlinked")
const route298: RouteModuleLoader = () => import("@/routes/system.audit-disclosure-policies")
const route300: RouteModuleLoader = () => import("@/routes/system.audit-events")
const route299: RouteModuleLoader = () => import("@/routes/system.audit-events.$eventId")
const route301: RouteModuleLoader = () => import("@/routes/system.auth.password.reset")
const route302: RouteModuleLoader = () => import("@/routes/system.batch-jobs")
const route303: RouteModuleLoader = () => import("@/routes/system.bootstrap")
const route305: RouteModuleLoader = () => import("@/routes/system.connectors")
const route304: RouteModuleLoader = () => import("@/routes/system.connectors.$connectorId")
const route306: RouteModuleLoader = () => import("@/routes/system.health")
const route307: RouteModuleLoader = () => import("@/routes/system.machine-sessions")
const route310: RouteModuleLoader = () => import("@/routes/system.notifications")
const route308: RouteModuleLoader = () => import("@/routes/system.notifications.$notification")
const route309: RouteModuleLoader = () => import("@/routes/system.notifications.messages")
const route311: RouteModuleLoader = () => import("@/routes/system.notifications.unread-count")
const route312: RouteModuleLoader = () => import("@/routes/system.passkey-recoveries")
const route313: RouteModuleLoader = () => import("@/routes/system.permission-definitions")
const route317: RouteModuleLoader = () => import("@/routes/system.principals")
const route316: RouteModuleLoader = () => import("@/routes/system.principals.$principalId")
const route315: RouteModuleLoader = () =>
  import("@/routes/system.principals.$principalId.machine-credentials")
const route314: RouteModuleLoader = () =>
  import("@/routes/system.principals.$principalId.machine-credentials.$credentialId")
const route319: RouteModuleLoader = () => import("@/routes/system.roles")
const route318: RouteModuleLoader = () => import("@/routes/system.roles.$roleId")
const route320: RouteModuleLoader = () => import("@/routes/system.step-up-grants")
const route322: RouteModuleLoader = () => import("@/routes/talent.development")
const route321: RouteModuleLoader = () => import("@/routes/talent.development.$development")
const route324: RouteModuleLoader = () => import("@/routes/talent.meetings")
const route323: RouteModuleLoader = () => import("@/routes/talent.meetings.$meeting")
const route326: RouteModuleLoader = () => import("@/routes/talent.recognition")
const route325: RouteModuleLoader = () => import("@/routes/talent.recognition.$recognition")
const route327: RouteModuleLoader = () => import("@/routes/talent.recruitments.applications")
const route328: RouteModuleLoader = () => import("@/routes/talent.recruitments.erasures")
const route329: RouteModuleLoader = () => import("@/routes/talent.recruitments.postings")
const route331: RouteModuleLoader = () => import("@/routes/talent.responses")
const route330: RouteModuleLoader = () => import("@/routes/talent.responses.$response")
const route333: RouteModuleLoader = () => import("@/routes/talent.reviews.cycles")
const route332: RouteModuleLoader = () => import("@/routes/talent.reviews.cycles.$cycle")
const route337: RouteModuleLoader = () => import("@/routes/talent.reviews.sheets")
const route336: RouteModuleLoader = () => import("@/routes/talent.reviews.sheets.$sheet")
const route334: RouteModuleLoader = () => import("@/routes/talent.reviews.sheets.$sheet.commands")
const route335: RouteModuleLoader = () => import("@/routes/talent.reviews.sheets.$sheet.history")
const route339: RouteModuleLoader = () => import("@/routes/talent.surveys")
const route338: RouteModuleLoader = () => import("@/routes/talent.surveys.$survey")
const route342: RouteModuleLoader = () => import("@/routes/work.plans.phases")
const route341: RouteModuleLoader = () => import("@/routes/work.plans.phases.$phase")
const route340: RouteModuleLoader = () => import("@/routes/work.plans.phases.$phase.impact")
const route344: RouteModuleLoader = () => import("@/routes/work.plans.reports")
const route343: RouteModuleLoader = () => import("@/routes/work.plans.reports.$report")
const route346: RouteModuleLoader = () => import("@/routes/work.projects")
const route345: RouteModuleLoader = () => import("@/routes/work.projects.$record")
const route349: RouteModuleLoader = () => import("@/routes/work.routines.definitions")
const route348: RouteModuleLoader = () => import("@/routes/work.routines.definitions.$slug")
const route347: RouteModuleLoader = () =>
  import("@/routes/work.routines.definitions.$slug.replacement")
const route351: RouteModuleLoader = () => import("@/routes/work.routines.runs")
const route350: RouteModuleLoader = () => import("@/routes/work.routines.runs.$run")
const route363: RouteModuleLoader = () => import("@/routes/work.tasks")
const route362: RouteModuleLoader = () => import("@/routes/work.tasks.$task")
const route352: RouteModuleLoader = () => import("@/routes/work.tasks.$task.accept")
const route353: RouteModuleLoader = () => import("@/routes/work.tasks.$task.approve")
const route354: RouteModuleLoader = () => import("@/routes/work.tasks.$task.cancel")
const route355: RouteModuleLoader = () => import("@/routes/work.tasks.$task.evidence.$attachmentId")
const route358: RouteModuleLoader = () => import("@/routes/work.tasks.$task.handovers")
const route356: RouteModuleLoader = () => import("@/routes/work.tasks.$task.handovers.accept")
const route357: RouteModuleLoader = () => import("@/routes/work.tasks.$task.handovers.decline")
const route359: RouteModuleLoader = () => import("@/routes/work.tasks.$task.history")
const route360: RouteModuleLoader = () => import("@/routes/work.tasks.$task.results")
const route361: RouteModuleLoader = () => import("@/routes/work.tasks.$task.return")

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
  ["GET", "/catalog/offerings", route48],
  ["POST", "/catalog/offerings", route48],
  ["DELETE", "/catalog/offerings/:offering", route47],
  ["GET", "/catalog/price-lists", route50],
  ["POST", "/catalog/price-lists", route50],
  ["DELETE", "/catalog/price-lists/:priceList", route49],
  ["GET", "/commerce/activities", route54],
  ["POST", "/commerce/activities", route54],
  ["GET", "/commerce/activities/counts", route52],
  ["GET", "/commerce/activities/summaries", route53],
  ["DELETE", "/commerce/activities/:activity", route51],
  ["GET", "/commerce/contracts", route56],
  ["POST", "/commerce/contracts", route56],
  ["GET", "/commerce/contracts/:contract/revisions/:revision/documents/:attachmentId", route55],
  ["GET", "/commerce/inventory/items", route58],
  ["POST", "/commerce/inventory/items", route58],
  ["DELETE", "/commerce/inventory/items/:item", route57],
  ["GET", "/commerce/inventory/locations", route60],
  ["POST", "/commerce/inventory/locations", route60],
  ["DELETE", "/commerce/inventory/locations/:location", route59],
  ["GET", "/commerce/inventory/movements", route61],
  ["POST", "/commerce/inventory/movements", route61],
  ["GET", "/commerce/inventory/on-hand", route62],
  ["GET", "/commerce/inventory/stocktakes", route63],
  ["POST", "/commerce/inventory/stocktakes", route63],
  ["GET", "/commerce/inventory/valuation", route64],
  ["GET", "/commerce/opportunities", route68],
  ["POST", "/commerce/opportunities", route68],
  ["GET", "/commerce/opportunities/stages", route67],
  ["POST", "/commerce/opportunities/stages", route67],
  ["DELETE", "/commerce/opportunities/stages/:stage", route66],
  ["DELETE", "/commerce/opportunities/:opportunity", route65],
  ["GET", "/commerce/orders", route69],
  ["POST", "/commerce/orders", route69],
  ["GET", "/commerce/purchases", route70],
  ["POST", "/commerce/purchases", route70],
  ["GET", "/commerce/quotations", route71],
  ["POST", "/commerce/quotations", route71],
  ["GET", "/commerce/signatures", route73],
  ["POST", "/commerce/signatures", route73],
  ["GET", "/commerce/signatures/:signature/revisions/:revision/documents/:attachmentId", route72],
  ["GET", "/commerce/targets", route78],
  ["POST", "/commerce/targets", route78],
  ["GET", "/commerce/targets/snapshots", route77],
  ["POST", "/commerce/targets/snapshots", route77],
  ["DELETE", "/commerce/targets/snapshots/:snapshot", route76],
  ["DELETE", "/commerce/targets/:target", route75],
  ["GET", "/commerce/targets/:target/outlook", route74],
  ["GET", "/company/account-directory", route79],
  ["GET", "/company/account-employee-links", route80],
  ["POST", "/company/account-employee-links", route80],
  ["GET", "/company/application-requests", route89],
  ["POST", "/company/application-requests", route89],
  ["GET", "/company/application-requests/admin", route86],
  ["GET", "/company/application-requests/inbox", route87],
  ["GET", "/company/application-requests/me", route88],
  ["GET", "/company/application-requests/workflow-repairs", route90],
  ["GET", "/company/application-requests/:applicationRequest", route85],
  ["DELETE", "/company/application-requests/:applicationRequest", route85],
  ["POST", "/company/application-requests/:applicationRequest/approve", route81],
  ["POST", "/company/application-requests/:applicationRequest/reassign-workflow-step", route82],
  ["POST", "/company/application-requests/:applicationRequest/reject", route83],
  ["POST", "/company/application-requests/:applicationRequest/resubmit", route84],
  ["GET", "/company/application-templates", route93],
  ["POST", "/company/application-templates", route93],
  ["GET", "/company/application-templates/:code", route91],
  ["PUT", "/company/application-templates/:code", route91],
  ["DELETE", "/company/application-templates/:code", route91],
  ["GET", "/company/application-templates/:code/workflow", route92],
  ["PUT", "/company/application-templates/:code/workflow", route92],
  ["GET", "/company/approval-delegations", route95],
  ["POST", "/company/approval-delegations", route95],
  ["DELETE", "/company/approval-delegations/:approvalDelegation", route94],
  ["POST", "/company/audit-event-exports", route96],
  ["GET", "/company/audit-events", route98],
  ["GET", "/company/audit-events/:eventId", route97],
  ["POST", "/company/authority-resolutions", route99],
  ["POST", "/company/bootstrap", route100],
  ["GET", "/company/calendars", route103],
  ["POST", "/company/calendars", route103],
  ["GET", "/company/calendars/business-days", route102],
  ["DELETE", "/company/calendars/:calendar", route101],
  ["GET", "/company/capabilities", route104],
  ["GET", "/company/changes", route105],
  ["GET", "/company/current-profile", route106],
  ["GET", "/company/dashboard", route108],
  ["GET", "/company/dashboard/management", route107],
  ["GET", "/company/definitions", route109],
  ["POST", "/company/definitions", route109],
  ["GET", "/company/employee-directory", route111],
  ["GET", "/company/employee-directory/:code", route110],
  ["PUT", "/company/employee-directory/:code", route110],
  ["GET", "/company/employee-lifecycle/:code/events", route112],
  ["GET", "/company/employee-lifecycle/:code/state", route113],
  ["POST", "/company/employee-registrations", route114],
  ["GET", "/company/employees", route115],
  ["POST", "/company/employees", route115],
  ["GET", "/company/employment-start-corrections", route116],
  ["POST", "/company/employment-start-corrections", route116],
  ["GET", "/company/employments", route117],
  ["POST", "/company/employments", route117],
  ["POST", "/company/external-identity-imports", route118],
  ["GET", "/company/features", route119],
  ["GET", "/company/grade-assignment-history", route120],
  ["GET", "/company/inbox/counts", route121],
  ["GET", "/company/my-direct-reports", route122],
  ["GET", "/company/my-organization-units", route123],
  ["GET", "/company/my-profile", route124],
  ["PUT", "/company/my-profile", route124],
  ["GET", "/company/my-unit-access", route125],
  ["POST", "/company/notifications", route126],
  ["GET", "/company/officers", route127],
  ["POST", "/company/officers", route127],
  ["POST", "/company/organization-changes", route128],
  ["GET", "/company/organization-profile", route129],
  ["PUT", "/company/organization-profile", route129],
  ["GET", "/company/organization-snapshots", route130],
  ["GET", "/company/organization-tree", route131],
  ["GET", "/company/organization-units", route134],
  ["POST", "/company/organization-units", route134],
  ["GET", "/company/organization-units/:code", route133],
  ["PUT", "/company/organization-units/:code", route133],
  ["DELETE", "/company/organization-units/:code", route133],
  ["GET", "/company/organization-units/:code/members", route132],
  ["GET", "/company/people", route135],
  ["POST", "/company/people", route135],
  ["GET", "/company/person-external-accounts", route136],
  ["POST", "/company/person-external-accounts", route136],
  ["POST", "/company/personal-data-erasure-requests", route138],
  ["POST", "/company/personal-data-erasure-requests/:personalDataErasureRequest/execute", route137],
  ["GET", "/company/personnel-action-events", route139],
  ["POST", "/company/personnel-action-executions", route140],
  ["GET", "/company/personnel-action-requests", route141],
  ["POST", "/company/personnel-action-requests", route141],
  ["GET", "/company/personnel-actions", route142],
  ["GET", "/company/personnel-annotations", route143],
  ["GET", "/company/profile", route144],
  ["POST", "/company/profile", route144],
  ["GET", "/company/reporting-lines/:employeeCode", route145],
  ["GET", "/company/resource-history/:type/:resource", route146],
  ["GET", "/company/unit-roles", route147],
  ["GET", "/company/units", route152],
  ["POST", "/company/units", route152],
  ["GET", "/company/units/:unit", route151],
  ["PUT", "/company/units/:unit", route151],
  ["PUT", "/company/units/:unit/members/:account", route148],
  ["DELETE", "/company/units/:unit/members/:account", route148],
  ["PUT", "/company/units/:unit/privacy", route149],
  ["PUT", "/company/units/:unit/roles/:role", route150],
  ["DELETE", "/company/units/:unit/roles/:role", route150],
  ["GET", "/compliance/incident-deadlines", route153],
  ["GET", "/compliance/incidents", route159],
  ["POST", "/compliance/incidents", route159],
  ["GET", "/compliance/incidents/:incident", route158],
  ["GET", "/compliance/incidents/:incident/entries", route154],
  ["POST", "/compliance/incidents/:incident/entries", route154],
  ["POST", "/compliance/incidents/:incident/judgments", route155],
  ["POST", "/compliance/incidents/:incident/reminders", route156],
  ["POST", "/compliance/incidents/:incident/reports", route157],
  ["GET", "/compliance/privacy-notices", route160],
  ["POST", "/compliance/privacy-notices", route160],
  ["GET", "/compliance/privacy-provisions", route161],
  ["POST", "/compliance/privacy-provisions", route161],
  ["GET", "/compliance/privacy-requests", route166],
  ["POST", "/compliance/privacy-requests", route166],
  ["GET", "/compliance/privacy-requests/:privacyRequest/actions", route162],
  ["POST", "/compliance/privacy-requests/:privacyRequest/actions", route162],
  ["POST", "/compliance/privacy-requests/:privacyRequest/disclosures", route163],
  ["POST", "/compliance/privacy-requests/:privacyRequest/erasures", route164],
  ["GET", "/compliance/privacy-requests/:privacyRequest/verifications", route165],
  ["POST", "/compliance/privacy-requests/:privacyRequest/verifications", route165],
  ["GET", "/compliance/whistleblowing-access-events", route167],
  ["GET", "/compliance/whistleblowing-designations", route168],
  ["POST", "/compliance/whistleblowing-designations", route168],
  ["POST", "/compliance/whistleblowing-entries", route169],
  ["GET", "/compliance/whistleblowing-exclusions", route170],
  ["POST", "/compliance/whistleblowing-exclusions", route170],
  ["POST", "/compliance/whistleblowing-follow-ups", route171],
  ["GET", "/compliance/whistleblowing-handlers", route172],
  ["GET", "/compliance/whistleblowing-notices", route173],
  ["POST", "/compliance/whistleblowing-notices", route173],
  ["GET", "/compliance/whistleblowing-report-contents", route174],
  ["POST", "/compliance/whistleblowing-report-revisions", route175],
  ["GET", "/compliance/whistleblowing-reports", route176],
  ["POST", "/compliance/whistleblowing-submissions", route177],
  ["GET", "/compliance/whistleblowing-summaries", route178],
  ["GET", "/external/affiliations", route184],
  ["POST", "/external/affiliations", route184],
  ["DELETE", "/external/affiliations/:affiliation", route183],
  ["GET", "/external/affiliations/:affiliation/notes", route180],
  ["POST", "/external/affiliations/:affiliation/notes", route180],
  ["DELETE", "/external/affiliations/:affiliation/notes/:note", route179],
  ["GET", "/external/affiliations/:affiliation/roles", route182],
  ["POST", "/external/affiliations/:affiliation/roles", route182],
  ["DELETE", "/external/affiliations/:affiliation/roles/:role", route181],
  ["GET", "/external/bank-accounts", route186],
  ["POST", "/external/bank-accounts", route186],
  ["DELETE", "/external/bank-accounts/:bankAccount", route185],
  ["GET", "/external/contacts", route188],
  ["POST", "/external/contacts", route188],
  ["DELETE", "/external/contacts/:contact", route187],
  ["GET", "/external/counterparties", route190],
  ["POST", "/external/counterparties", route190],
  ["DELETE", "/external/counterparties/:counterparty", route189],
  ["GET", "/external/credit-limits", route192],
  ["POST", "/external/credit-limits", route192],
  ["GET", "/external/credit-limits/effective", route191],
  ["GET", "/external/organizations", route202],
  ["POST", "/external/organizations", route202],
  ["POST", "/external/organizations/registrations", route199],
  ["GET", "/external/organizations/relations", route201],
  ["POST", "/external/organizations/relations", route201],
  ["DELETE", "/external/organizations/relations/:relation", route200],
  ["DELETE", "/external/organizations/:organization", route198],
  ["GET", "/external/organizations/:organization/chart", route193],
  ["GET", "/external/organizations/:organization/departments", route195],
  ["POST", "/external/organizations/:organization/departments", route195],
  ["DELETE", "/external/organizations/:organization/departments/:department", route194],
  ["GET", "/external/organizations/:organization/notes", route197],
  ["POST", "/external/organizations/:organization/notes", route197],
  ["DELETE", "/external/organizations/:organization/notes/:note", route196],
  ["GET", "/external/people", route207],
  ["POST", "/external/people", route207],
  ["POST", "/external/people/registrations", route206],
  ["DELETE", "/external/people/:person", route205],
  ["GET", "/external/people/:person/notes", route204],
  ["POST", "/external/people/:person/notes", route204],
  ["DELETE", "/external/people/:person/notes/:note", route203],
  ["GET", "/external/screenings", route209],
  ["POST", "/external/screenings", route209],
  ["DELETE", "/external/screenings/:screening", route208],
  ["GET", "/goal/objectives", route215],
  ["POST", "/goal/objectives", route215],
  ["GET", "/goal/objectives/indicators", route212],
  ["POST", "/goal/objectives/indicators", route212],
  ["DELETE", "/goal/objectives/indicators/:indicator", route211],
  ["GET", "/goal/objectives/measurements", route214],
  ["POST", "/goal/objectives/measurements", route214],
  ["DELETE", "/goal/objectives/measurements/:measurement", route213],
  ["DELETE", "/goal/objectives/:objective", route210],
  ["GET", "/governance/meetings", route220],
  ["POST", "/governance/meetings", route220],
  ["GET", "/governance/meetings/:meeting", route219],
  ["POST", "/governance/meetings/:meeting/minutes", route216],
  ["POST", "/governance/meetings/:meeting/resolutions", route217],
  ["POST", "/governance/meetings/:meeting/signatures", route218],
  ["GET", "/governance/regulations", route225],
  ["POST", "/governance/regulations", route225],
  ["GET", "/governance/regulations/effective", route224],
  ["GET", "/governance/regulations/:regulation/acknowledgments", route221],
  ["POST", "/governance/regulations/:regulation/acknowledgments", route221],
  ["GET", "/governance/regulations/:regulation/events", route222],
  ["POST", "/governance/regulations/:regulation/events", route222],
  [
    "GET",
    "/governance/regulations/:regulation/revisions/:revision/documents/:attachmentId",
    route223,
  ],
  ["GET", "/governance/resolution-articles", route226],
  ["POST", "/governance/resolution-articles", route226],
  ["GET", "/governance/resolution-inspections", route227],
  ["POST", "/governance/resolution-inspections", route227],
  ["GET", "/governance/shareholder-classes", route228],
  ["POST", "/governance/shareholder-classes", route228],
  ["GET", "/governance/shareholder-inspections", route229],
  ["POST", "/governance/shareholder-inspections", route229],
  ["GET", "/governance/shareholder-movements", route230],
  ["POST", "/governance/shareholder-movements", route230],
  ["GET", "/governance/shareholder-register", route231],
  ["GET", "/governance/shareholders", route234],
  ["POST", "/governance/shareholders", route234],
  ["GET", "/governance/shareholders/:shareholder", route233],
  ["POST", "/governance/shareholders/:shareholder/links", route232],
  ["GET", "/governance/written-resolutions", route237],
  ["POST", "/governance/written-resolutions", route237],
  ["GET", "/governance/written-resolutions/:writtenResolution", route236],
  ["POST", "/governance/written-resolutions/:writtenResolution/consents", route235],
  ["GET", "/knowledge/announcements", route241],
  ["POST", "/knowledge/announcements", route241],
  ["DELETE", "/knowledge/announcements/:announcement", route240],
  ["GET", "/knowledge/announcements/:announcement/acknowledgments", route238],
  ["POST", "/knowledge/announcements/:announcement/acknowledgments", route238],
  ["POST", "/knowledge/announcements/:announcement/reminders", route239],
  ["GET", "/knowledge/documents", route243],
  ["POST", "/knowledge/documents", route243],
  ["DELETE", "/knowledge/documents/:document", route242],
  ["GET", "/knowledge/files", route247],
  ["POST", "/knowledge/files", route247],
  ["DELETE", "/knowledge/files/:file", route246],
  ["PUT", "/knowledge/files/:file/links/:type/:record", route244],
  ["DELETE", "/knowledge/files/:file/links/:type/:record", route244],
  ["GET", "/knowledge/files/:file/revisions/:revision/attachments/:attachmentId", route245],
  ["GET", "/marketing/campaigns", route253],
  ["POST", "/marketing/campaigns", route253],
  ["GET", "/marketing/campaigns/members", route251],
  ["POST", "/marketing/campaigns/members", route251],
  ["POST", "/marketing/campaigns/members/additions", route250],
  ["GET", "/marketing/campaigns/summaries", route252],
  ["DELETE", "/marketing/campaigns/:campaign", route249],
  ["DELETE", "/marketing/campaigns/:campaign/members/:type/:record", route248],
  ["GET", "/marketing/leads", route256],
  ["POST", "/marketing/leads", route256],
  ["DELETE", "/marketing/leads/:lead", route255],
  ["POST", "/marketing/leads/:lead/conversion", route254],
  ["GET", "/safety/accidents", route258],
  ["POST", "/safety/accidents", route258],
  ["GET", "/safety/accidents/reports", route257],
  ["POST", "/safety/accidents/reports", route257],
  ["GET", "/safety/committees", route260],
  ["POST", "/safety/committees", route260],
  ["GET", "/safety/committees/meetings", route259],
  ["POST", "/safety/committees/meetings", route259],
  ["GET", "/safety/driving/alcohol-checks", route261],
  ["POST", "/safety/driving/alcohol-checks", route261],
  ["GET", "/safety/driving/detectors", route262],
  ["POST", "/safety/driving/detectors", route262],
  ["GET", "/safety/driving/logs", route263],
  ["POST", "/safety/driving/logs", route263],
  ["GET", "/safety/driving/maintenances", route264],
  ["POST", "/safety/driving/maintenances", route264],
  ["GET", "/safety/driving/managers", route265],
  ["POST", "/safety/driving/managers", route265],
  ["GET", "/safety/health/access-events", route266],
  ["GET", "/safety/health/designations", route267],
  ["POST", "/safety/health/designations", route267],
  ["GET", "/safety/health/records", route269],
  ["POST", "/safety/health/records", route269],
  ["GET", "/safety/health/records/:record", route268],
  ["GET", "/support/feedback", route275],
  ["POST", "/support/feedback", route275],
  ["GET", "/support/feedback/labels", route274],
  ["POST", "/support/feedback/labels", route274],
  ["DELETE", "/support/feedback/labels/:label", route273],
  ["DELETE", "/support/feedback/:feedback", route272],
  ["POST", "/support/feedback/:feedback/changes", route270],
  ["GET", "/support/feedback/:feedback/replies", route271],
  ["POST", "/support/feedback/:feedback/replies", route271],
  ["GET", "/support/inquiries", route281],
  ["POST", "/support/inquiries", route281],
  ["GET", "/support/inquiries/disclosure", route280],
  ["GET", "/support/inquiries/:inquiry/entries", route276],
  ["POST", "/support/inquiries/:inquiry/entries", route276],
  ["POST", "/support/inquiries/:inquiry/erasure", route277],
  ["GET", "/support/inquiries/:inquiry/harassment", route278],
  ["POST", "/support/inquiries/:inquiry/harassment", route278],
  ["GET", "/support/inquiries/:inquiry/links", route279],
  ["POST", "/support/inquiries/:inquiry/links", route279],
  ["GET", "/system/accounts", route289],
  ["POST", "/system/accounts", route289],
  ["GET", "/system/accounts/:accountId", route288],
  ["PATCH", "/system/accounts/:accountId", route288],
  ["GET", "/system/accounts/:accountId/identities", route283],
  ["POST", "/system/accounts/:accountId/identities", route283],
  ["GET", "/system/accounts/:accountId/identities/:identityId", route282],
  ["DELETE", "/system/accounts/:accountId/identities/:identityId", route282],
  ["POST", "/system/accounts/:accountId/passkey-enrollments", route284],
  ["PATCH", "/system/accounts/:accountId/password-credentials", route285],
  ["GET", "/system/accounts/:accountId/role-bindings", route287],
  ["POST", "/system/accounts/:accountId/role-bindings", route287],
  ["DELETE", "/system/accounts/:accountId/role-bindings/:bindingId", route286],
  ["GET", "/system/applications", route292],
  ["POST", "/system/applications", route292],
  ["PATCH", "/system/applications/:application", route291],
  ["GET", "/system/applications/:application/access", route290],
  ["POST", "/system/attachments", route297],
  ["POST", "/system/attachments/purge-unlinked", route296],
  ["GET", "/system/attachments/:attachmentId", route295],
  ["GET", "/system/attachments/:attachmentId/preservations", route294],
  ["POST", "/system/attachments/:attachmentId/preservations", route294],
  ["POST", "/system/attachments/:attachmentId/preservations/:preservationId/release", route293],
  ["GET", "/system/audit-disclosure-policies", route298],
  ["POST", "/system/audit-disclosure-policies", route298],
  ["GET", "/system/audit-events", route300],
  ["GET", "/system/audit-events/:eventId", route299],
  ["POST", "/system/auth/password/reset", route301],
  ["PATCH", "/system/auth/password/reset", route301],
  ["GET", "/system/batch-jobs", route302],
  ["POST", "/system/bootstrap", route303],
  ["GET", "/system/connectors", route305],
  ["POST", "/system/connectors", route305],
  ["PATCH", "/system/connectors/:connectorId", route304],
  ["GET", "/system/health", route306],
  ["POST", "/system/machine-sessions", route307],
  ["GET", "/system/notifications", route310],
  ["POST", "/system/notifications", route310],
  ["PATCH", "/system/notifications", route310],
  ["GET", "/system/notifications/messages", route309],
  ["POST", "/system/notifications/messages", route309],
  ["GET", "/system/notifications/unread-count", route311],
  ["GET", "/system/notifications/:notification", route308],
  ["PATCH", "/system/notifications/:notification", route308],
  ["DELETE", "/system/notifications/:notification", route308],
  ["POST", "/system/passkey-recoveries", route312],
  ["GET", "/system/permission-definitions", route313],
  ["GET", "/system/principals", route317],
  ["POST", "/system/principals", route317],
  ["GET", "/system/principals/:principalId", route316],
  ["PATCH", "/system/principals/:principalId", route316],
  ["GET", "/system/principals/:principalId/machine-credentials", route315],
  ["POST", "/system/principals/:principalId/machine-credentials", route315],
  ["DELETE", "/system/principals/:principalId/machine-credentials/:credentialId", route314],
  ["GET", "/system/roles", route319],
  ["POST", "/system/roles", route319],
  ["GET", "/system/roles/:roleId", route318],
  ["PATCH", "/system/roles/:roleId", route318],
  ["DELETE", "/system/roles/:roleId", route318],
  ["POST", "/system/step-up-grants", route320],
  ["GET", "/talent/development", route322],
  ["POST", "/talent/development", route322],
  ["DELETE", "/talent/development/:development", route321],
  ["GET", "/talent/meetings", route324],
  ["POST", "/talent/meetings", route324],
  ["DELETE", "/talent/meetings/:meeting", route323],
  ["GET", "/talent/recognition", route326],
  ["POST", "/talent/recognition", route326],
  ["DELETE", "/talent/recognition/:recognition", route325],
  ["GET", "/talent/recruitments/applications", route327],
  ["POST", "/talent/recruitments/applications", route327],
  ["GET", "/talent/recruitments/erasures", route328],
  ["POST", "/talent/recruitments/erasures", route328],
  ["GET", "/talent/recruitments/postings", route329],
  ["POST", "/talent/recruitments/postings", route329],
  ["GET", "/talent/responses", route331],
  ["POST", "/talent/responses", route331],
  ["DELETE", "/talent/responses/:response", route330],
  ["GET", "/talent/reviews/cycles", route333],
  ["POST", "/talent/reviews/cycles", route333],
  ["GET", "/talent/reviews/cycles/:cycle", route332],
  ["GET", "/talent/reviews/sheets", route337],
  ["POST", "/talent/reviews/sheets", route337],
  ["GET", "/talent/reviews/sheets/:sheet", route336],
  ["POST", "/talent/reviews/sheets/:sheet/commands", route334],
  ["GET", "/talent/reviews/sheets/:sheet/history", route335],
  ["GET", "/talent/surveys", route339],
  ["POST", "/talent/surveys", route339],
  ["DELETE", "/talent/surveys/:survey", route338],
  ["GET", "/work/plans/phases", route342],
  ["POST", "/work/plans/phases", route342],
  ["DELETE", "/work/plans/phases/:phase", route341],
  ["GET", "/work/plans/phases/:phase/impact", route340],
  ["GET", "/work/plans/reports", route344],
  ["POST", "/work/plans/reports", route344],
  ["DELETE", "/work/plans/reports/:report", route343],
  ["GET", "/work/projects", route346],
  ["POST", "/work/projects", route346],
  ["DELETE", "/work/projects/:record", route345],
  ["GET", "/work/routines/definitions", route349],
  ["POST", "/work/routines/definitions", route349],
  ["DELETE", "/work/routines/definitions/:slug", route348],
  ["POST", "/work/routines/definitions/:slug/replacement", route347],
  ["GET", "/work/routines/runs", route351],
  ["POST", "/work/routines/runs", route351],
  ["DELETE", "/work/routines/runs/:run", route350],
  ["GET", "/work/tasks", route363],
  ["POST", "/work/tasks", route363],
  ["GET", "/work/tasks/:task", route362],
  ["DELETE", "/work/tasks/:task", route362],
  ["POST", "/work/tasks/:task/accept", route352],
  ["POST", "/work/tasks/:task/approve", route353],
  ["POST", "/work/tasks/:task/cancel", route354],
  ["GET", "/work/tasks/:task/evidence/:attachmentId", route355],
  ["POST", "/work/tasks/:task/handovers", route358],
  ["POST", "/work/tasks/:task/handovers/accept", route356],
  ["POST", "/work/tasks/:task/handovers/decline", route357],
  ["GET", "/work/tasks/:task/history", route359],
  ["POST", "/work/tasks/:task/results", route360],
  ["POST", "/work/tasks/:task/return", route361],
]

export function createRuntimeApp() {
  const app = createAppBase()
  for (const [method, path, load] of ROUTES) {
    app.on(method, path, lazyRouteHandlers(load, method, path))
  }
  return app
}
