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
const route12: RouteModuleLoader = () => import("@/routes/accounting.invoices")
const route10: RouteModuleLoader = () => import("@/routes/accounting.invoices.payments")
const route11: RouteModuleLoader = () => import("@/routes/accounting.invoices.receivables")
const route13: RouteModuleLoader = () => import("@/routes/accounting.journals.accounts")
const route15: RouteModuleLoader = () => import("@/routes/accounting.journals.entries")
const route14: RouteModuleLoader = () =>
  import("@/routes/accounting.journals.entries.$entry.revisions.$revision.evidence.$attachmentId")
const route16: RouteModuleLoader = () => import("@/routes/accounting.journals.ledgers")
const route17: RouteModuleLoader = () => import("@/routes/accounting.journals.periods")
const route18: RouteModuleLoader = () => import("@/routes/accounting.journals.trial-balances")
const route20: RouteModuleLoader = () => import("@/routes/accounting.payment-requests")
const route19: RouteModuleLoader = () =>
  import("@/routes/accounting.payment-requests.$paymentRequest.revisions.$revision.evidence.$attachmentId")
const route22: RouteModuleLoader = () => import("@/routes/accounting.revenue-schedules")
const route21: RouteModuleLoader = () => import("@/routes/accounting.revenue-schedules.totals")
const route23: RouteModuleLoader = () => import("@/routes/accounting.taxes.calculations")
const route24: RouteModuleLoader = () => import("@/routes/accounting.taxes.deductions")
const route25: RouteModuleLoader = () => import("@/routes/accounting.taxes.profiles")
const route26: RouteModuleLoader = () => import("@/routes/accounting.taxes.rules")
const route31: RouteModuleLoader = () => import("@/routes/app.collections")
const route27: RouteModuleLoader = () => import("@/routes/app.collections.exceptions")
const route28: RouteModuleLoader = () => import("@/routes/app.collections.grants")
const route29: RouteModuleLoader = () => import("@/routes/app.collections.inspect")
const route30: RouteModuleLoader = () => import("@/routes/app.collections.search")
const route33: RouteModuleLoader = () => import("@/routes/asset.bookings")
const route32: RouteModuleLoader = () => import("@/routes/asset.bookings.$booking")
const route35: RouteModuleLoader = () => import("@/routes/asset.equipment")
const route34: RouteModuleLoader = () => import("@/routes/asset.equipment.$equipment")
const route39: RouteModuleLoader = () => import("@/routes/asset.licenses")
const route36: RouteModuleLoader = () => import("@/routes/asset.licenses.$license")
const route38: RouteModuleLoader = () => import("@/routes/asset.licenses.assignments")
const route37: RouteModuleLoader = () => import("@/routes/asset.licenses.assignments.$assignment")
const route41: RouteModuleLoader = () => import("@/routes/asset.vehicles")
const route40: RouteModuleLoader = () => import("@/routes/asset.vehicles.$vehicle")
const route42: RouteModuleLoader = () => import("@/routes/attendance.leave")
const route43: RouteModuleLoader = () => import("@/routes/attendance.schedules")
const route44: RouteModuleLoader = () => import("@/routes/attendance.shifts")
const route46: RouteModuleLoader = () => import("@/routes/catalog.offerings")
const route45: RouteModuleLoader = () => import("@/routes/catalog.offerings.$offering")
const route48: RouteModuleLoader = () => import("@/routes/catalog.price-lists")
const route47: RouteModuleLoader = () => import("@/routes/catalog.price-lists.$priceList")
const route52: RouteModuleLoader = () => import("@/routes/commerce.activities")
const route49: RouteModuleLoader = () => import("@/routes/commerce.activities.$activity")
const route50: RouteModuleLoader = () => import("@/routes/commerce.activities.counts")
const route51: RouteModuleLoader = () => import("@/routes/commerce.activities.summaries")
const route54: RouteModuleLoader = () => import("@/routes/commerce.contracts")
const route53: RouteModuleLoader = () =>
  import("@/routes/commerce.contracts.$contract.revisions.$revision.documents.$attachmentId")
const route56: RouteModuleLoader = () => import("@/routes/commerce.inventory.items")
const route55: RouteModuleLoader = () => import("@/routes/commerce.inventory.items.$item")
const route58: RouteModuleLoader = () => import("@/routes/commerce.inventory.locations")
const route57: RouteModuleLoader = () => import("@/routes/commerce.inventory.locations.$location")
const route59: RouteModuleLoader = () => import("@/routes/commerce.inventory.movements")
const route60: RouteModuleLoader = () => import("@/routes/commerce.inventory.on-hand")
const route61: RouteModuleLoader = () => import("@/routes/commerce.inventory.stocktakes")
const route62: RouteModuleLoader = () => import("@/routes/commerce.inventory.valuation")
const route66: RouteModuleLoader = () => import("@/routes/commerce.opportunities")
const route63: RouteModuleLoader = () => import("@/routes/commerce.opportunities.$opportunity")
const route65: RouteModuleLoader = () => import("@/routes/commerce.opportunities.stages")
const route64: RouteModuleLoader = () => import("@/routes/commerce.opportunities.stages.$stage")
const route67: RouteModuleLoader = () => import("@/routes/commerce.orders")
const route68: RouteModuleLoader = () => import("@/routes/commerce.purchases")
const route69: RouteModuleLoader = () => import("@/routes/commerce.quotations")
const route71: RouteModuleLoader = () => import("@/routes/commerce.signatures")
const route70: RouteModuleLoader = () =>
  import("@/routes/commerce.signatures.$signature.revisions.$revision.documents.$attachmentId")
const route76: RouteModuleLoader = () => import("@/routes/commerce.targets")
const route73: RouteModuleLoader = () => import("@/routes/commerce.targets.$target")
const route72: RouteModuleLoader = () => import("@/routes/commerce.targets.$target.outlook")
const route75: RouteModuleLoader = () => import("@/routes/commerce.targets.snapshots")
const route74: RouteModuleLoader = () => import("@/routes/commerce.targets.snapshots.$snapshot")
const route77: RouteModuleLoader = () => import("@/routes/company.account-directory")
const route78: RouteModuleLoader = () => import("@/routes/company.account-employee-links")
const route87: RouteModuleLoader = () => import("@/routes/company.application-requests")
const route83: RouteModuleLoader = () =>
  import("@/routes/company.application-requests.$applicationRequest")
const route79: RouteModuleLoader = () =>
  import("@/routes/company.application-requests.$applicationRequest.approve")
const route80: RouteModuleLoader = () =>
  import("@/routes/company.application-requests.$applicationRequest.reassign-workflow-step")
const route81: RouteModuleLoader = () =>
  import("@/routes/company.application-requests.$applicationRequest.reject")
const route82: RouteModuleLoader = () =>
  import("@/routes/company.application-requests.$applicationRequest.resubmit")
const route84: RouteModuleLoader = () => import("@/routes/company.application-requests.admin")
const route85: RouteModuleLoader = () => import("@/routes/company.application-requests.inbox")
const route86: RouteModuleLoader = () => import("@/routes/company.application-requests.me")
const route88: RouteModuleLoader = () =>
  import("@/routes/company.application-requests.workflow-repairs")
const route91: RouteModuleLoader = () => import("@/routes/company.application-templates")
const route89: RouteModuleLoader = () => import("@/routes/company.application-templates.$code")
const route90: RouteModuleLoader = () =>
  import("@/routes/company.application-templates.$code.workflow")
const route93: RouteModuleLoader = () => import("@/routes/company.approval-delegations")
const route92: RouteModuleLoader = () =>
  import("@/routes/company.approval-delegations.$approvalDelegation")
const route94: RouteModuleLoader = () => import("@/routes/company.audit-event-exports")
const route96: RouteModuleLoader = () => import("@/routes/company.audit-events")
const route95: RouteModuleLoader = () => import("@/routes/company.audit-events.$eventId")
const route97: RouteModuleLoader = () => import("@/routes/company.authority-resolutions")
const route98: RouteModuleLoader = () => import("@/routes/company.bootstrap")
const route101: RouteModuleLoader = () => import("@/routes/company.calendars")
const route99: RouteModuleLoader = () => import("@/routes/company.calendars.$calendar")
const route100: RouteModuleLoader = () => import("@/routes/company.calendars.business-days")
const route102: RouteModuleLoader = () => import("@/routes/company.capabilities")
const route103: RouteModuleLoader = () => import("@/routes/company.changes")
const route104: RouteModuleLoader = () => import("@/routes/company.current-profile")
const route106: RouteModuleLoader = () => import("@/routes/company.dashboard")
const route105: RouteModuleLoader = () => import("@/routes/company.dashboard.management")
const route107: RouteModuleLoader = () => import("@/routes/company.definitions")
const route109: RouteModuleLoader = () => import("@/routes/company.employee-directory")
const route108: RouteModuleLoader = () => import("@/routes/company.employee-directory.$code")
const route110: RouteModuleLoader = () => import("@/routes/company.employee-lifecycle.$code.events")
const route111: RouteModuleLoader = () => import("@/routes/company.employee-lifecycle.$code.state")
const route112: RouteModuleLoader = () => import("@/routes/company.employee-registrations")
const route113: RouteModuleLoader = () => import("@/routes/company.employees")
const route114: RouteModuleLoader = () => import("@/routes/company.employment-start-corrections")
const route115: RouteModuleLoader = () => import("@/routes/company.employments")
const route116: RouteModuleLoader = () => import("@/routes/company.external-identity-imports")
const route117: RouteModuleLoader = () => import("@/routes/company.features")
const route118: RouteModuleLoader = () => import("@/routes/company.grade-assignment-history")
const route119: RouteModuleLoader = () => import("@/routes/company.inbox.counts")
const route120: RouteModuleLoader = () => import("@/routes/company.my-direct-reports")
const route121: RouteModuleLoader = () => import("@/routes/company.my-organization-units")
const route122: RouteModuleLoader = () => import("@/routes/company.my-profile")
const route123: RouteModuleLoader = () => import("@/routes/company.my-unit-access")
const route124: RouteModuleLoader = () => import("@/routes/company.notifications")
const route125: RouteModuleLoader = () => import("@/routes/company.officers")
const route126: RouteModuleLoader = () => import("@/routes/company.organization-changes")
const route127: RouteModuleLoader = () => import("@/routes/company.organization-profile")
const route128: RouteModuleLoader = () => import("@/routes/company.organization-snapshots")
const route129: RouteModuleLoader = () => import("@/routes/company.organization-tree")
const route132: RouteModuleLoader = () => import("@/routes/company.organization-units")
const route131: RouteModuleLoader = () => import("@/routes/company.organization-units.$code")
const route130: RouteModuleLoader = () =>
  import("@/routes/company.organization-units.$code.members")
const route133: RouteModuleLoader = () => import("@/routes/company.people")
const route134: RouteModuleLoader = () => import("@/routes/company.person-external-accounts")
const route136: RouteModuleLoader = () => import("@/routes/company.personal-data-erasure-requests")
const route135: RouteModuleLoader = () =>
  import("@/routes/company.personal-data-erasure-requests.$personalDataErasureRequest.execute")
const route137: RouteModuleLoader = () => import("@/routes/company.personnel-action-events")
const route138: RouteModuleLoader = () => import("@/routes/company.personnel-action-executions")
const route139: RouteModuleLoader = () => import("@/routes/company.personnel-action-requests")
const route140: RouteModuleLoader = () => import("@/routes/company.personnel-actions")
const route141: RouteModuleLoader = () => import("@/routes/company.personnel-annotations")
const route142: RouteModuleLoader = () => import("@/routes/company.profile")
const route143: RouteModuleLoader = () => import("@/routes/company.reporting-lines.$employeeCode")
const route144: RouteModuleLoader = () =>
  import("@/routes/company.resource-history.$type.$resource")
const route145: RouteModuleLoader = () => import("@/routes/company.unit-roles")
const route150: RouteModuleLoader = () => import("@/routes/company.units")
const route149: RouteModuleLoader = () => import("@/routes/company.units.$unit")
const route146: RouteModuleLoader = () => import("@/routes/company.units.$unit.members.$account")
const route147: RouteModuleLoader = () => import("@/routes/company.units.$unit.privacy")
const route148: RouteModuleLoader = () => import("@/routes/company.units.$unit.roles.$role")
const route151: RouteModuleLoader = () => import("@/routes/compliance.incident-deadlines")
const route157: RouteModuleLoader = () => import("@/routes/compliance.incidents")
const route156: RouteModuleLoader = () => import("@/routes/compliance.incidents.$incident")
const route152: RouteModuleLoader = () => import("@/routes/compliance.incidents.$incident.entries")
const route153: RouteModuleLoader = () =>
  import("@/routes/compliance.incidents.$incident.judgments")
const route154: RouteModuleLoader = () =>
  import("@/routes/compliance.incidents.$incident.reminders")
const route155: RouteModuleLoader = () => import("@/routes/compliance.incidents.$incident.reports")
const route158: RouteModuleLoader = () => import("@/routes/compliance.privacy-notices")
const route159: RouteModuleLoader = () => import("@/routes/compliance.privacy-provisions")
const route164: RouteModuleLoader = () => import("@/routes/compliance.privacy-requests")
const route160: RouteModuleLoader = () =>
  import("@/routes/compliance.privacy-requests.$privacyRequest.actions")
const route161: RouteModuleLoader = () =>
  import("@/routes/compliance.privacy-requests.$privacyRequest.disclosures")
const route162: RouteModuleLoader = () =>
  import("@/routes/compliance.privacy-requests.$privacyRequest.erasures")
const route163: RouteModuleLoader = () =>
  import("@/routes/compliance.privacy-requests.$privacyRequest.verifications")
const route165: RouteModuleLoader = () => import("@/routes/compliance.whistleblowing-access-events")
const route166: RouteModuleLoader = () => import("@/routes/compliance.whistleblowing-designations")
const route167: RouteModuleLoader = () => import("@/routes/compliance.whistleblowing-entries")
const route168: RouteModuleLoader = () => import("@/routes/compliance.whistleblowing-exclusions")
const route169: RouteModuleLoader = () => import("@/routes/compliance.whistleblowing-follow-ups")
const route170: RouteModuleLoader = () => import("@/routes/compliance.whistleblowing-handlers")
const route171: RouteModuleLoader = () => import("@/routes/compliance.whistleblowing-notices")
const route172: RouteModuleLoader = () =>
  import("@/routes/compliance.whistleblowing-report-contents")
const route173: RouteModuleLoader = () =>
  import("@/routes/compliance.whistleblowing-report-revisions")
const route174: RouteModuleLoader = () => import("@/routes/compliance.whistleblowing-reports")
const route175: RouteModuleLoader = () => import("@/routes/compliance.whistleblowing-submissions")
const route176: RouteModuleLoader = () => import("@/routes/compliance.whistleblowing-summaries")
const route182: RouteModuleLoader = () => import("@/routes/external.affiliations")
const route181: RouteModuleLoader = () => import("@/routes/external.affiliations.$affiliation")
const route178: RouteModuleLoader = () =>
  import("@/routes/external.affiliations.$affiliation.notes")
const route177: RouteModuleLoader = () =>
  import("@/routes/external.affiliations.$affiliation.notes.$note")
const route180: RouteModuleLoader = () =>
  import("@/routes/external.affiliations.$affiliation.roles")
const route179: RouteModuleLoader = () =>
  import("@/routes/external.affiliations.$affiliation.roles.$role")
const route184: RouteModuleLoader = () => import("@/routes/external.bank-accounts")
const route183: RouteModuleLoader = () => import("@/routes/external.bank-accounts.$bankAccount")
const route186: RouteModuleLoader = () => import("@/routes/external.contacts")
const route185: RouteModuleLoader = () => import("@/routes/external.contacts.$contact")
const route188: RouteModuleLoader = () => import("@/routes/external.counterparties")
const route187: RouteModuleLoader = () => import("@/routes/external.counterparties.$counterparty")
const route190: RouteModuleLoader = () => import("@/routes/external.credit-limits")
const route189: RouteModuleLoader = () => import("@/routes/external.credit-limits.effective")
const route200: RouteModuleLoader = () => import("@/routes/external.organizations")
const route196: RouteModuleLoader = () => import("@/routes/external.organizations.$organization")
const route191: RouteModuleLoader = () =>
  import("@/routes/external.organizations.$organization.chart")
const route193: RouteModuleLoader = () =>
  import("@/routes/external.organizations.$organization.departments")
const route192: RouteModuleLoader = () =>
  import("@/routes/external.organizations.$organization.departments.$department")
const route195: RouteModuleLoader = () =>
  import("@/routes/external.organizations.$organization.notes")
const route194: RouteModuleLoader = () =>
  import("@/routes/external.organizations.$organization.notes.$note")
const route197: RouteModuleLoader = () => import("@/routes/external.organizations.registrations")
const route199: RouteModuleLoader = () => import("@/routes/external.organizations.relations")
const route198: RouteModuleLoader = () =>
  import("@/routes/external.organizations.relations.$relation")
const route205: RouteModuleLoader = () => import("@/routes/external.people")
const route203: RouteModuleLoader = () => import("@/routes/external.people.$person")
const route202: RouteModuleLoader = () => import("@/routes/external.people.$person.notes")
const route201: RouteModuleLoader = () => import("@/routes/external.people.$person.notes.$note")
const route204: RouteModuleLoader = () => import("@/routes/external.people.registrations")
const route207: RouteModuleLoader = () => import("@/routes/external.screenings")
const route206: RouteModuleLoader = () => import("@/routes/external.screenings.$screening")
const route213: RouteModuleLoader = () => import("@/routes/goal.objectives")
const route208: RouteModuleLoader = () => import("@/routes/goal.objectives.$objective")
const route210: RouteModuleLoader = () => import("@/routes/goal.objectives.indicators")
const route209: RouteModuleLoader = () => import("@/routes/goal.objectives.indicators.$indicator")
const route212: RouteModuleLoader = () => import("@/routes/goal.objectives.measurements")
const route211: RouteModuleLoader = () =>
  import("@/routes/goal.objectives.measurements.$measurement")
const route218: RouteModuleLoader = () => import("@/routes/governance.meetings")
const route217: RouteModuleLoader = () => import("@/routes/governance.meetings.$meeting")
const route214: RouteModuleLoader = () => import("@/routes/governance.meetings.$meeting.minutes")
const route215: RouteModuleLoader = () =>
  import("@/routes/governance.meetings.$meeting.resolutions")
const route216: RouteModuleLoader = () => import("@/routes/governance.meetings.$meeting.signatures")
const route223: RouteModuleLoader = () => import("@/routes/governance.regulations")
const route219: RouteModuleLoader = () =>
  import("@/routes/governance.regulations.$regulation.acknowledgments")
const route220: RouteModuleLoader = () =>
  import("@/routes/governance.regulations.$regulation.events")
const route221: RouteModuleLoader = () =>
  import("@/routes/governance.regulations.$regulation.revisions.$revision.documents.$attachmentId")
const route222: RouteModuleLoader = () => import("@/routes/governance.regulations.effective")
const route224: RouteModuleLoader = () => import("@/routes/governance.resolution-articles")
const route225: RouteModuleLoader = () => import("@/routes/governance.resolution-inspections")
const route226: RouteModuleLoader = () => import("@/routes/governance.shareholder-classes")
const route227: RouteModuleLoader = () => import("@/routes/governance.shareholder-inspections")
const route228: RouteModuleLoader = () => import("@/routes/governance.shareholder-movements")
const route229: RouteModuleLoader = () => import("@/routes/governance.shareholder-register")
const route232: RouteModuleLoader = () => import("@/routes/governance.shareholders")
const route231: RouteModuleLoader = () => import("@/routes/governance.shareholders.$shareholder")
const route230: RouteModuleLoader = () =>
  import("@/routes/governance.shareholders.$shareholder.links")
const route235: RouteModuleLoader = () => import("@/routes/governance.written-resolutions")
const route234: RouteModuleLoader = () =>
  import("@/routes/governance.written-resolutions.$writtenResolution")
const route233: RouteModuleLoader = () =>
  import("@/routes/governance.written-resolutions.$writtenResolution.consents")
const route239: RouteModuleLoader = () => import("@/routes/knowledge.announcements")
const route238: RouteModuleLoader = () => import("@/routes/knowledge.announcements.$announcement")
const route236: RouteModuleLoader = () =>
  import("@/routes/knowledge.announcements.$announcement.acknowledgments")
const route237: RouteModuleLoader = () =>
  import("@/routes/knowledge.announcements.$announcement.reminders")
const route241: RouteModuleLoader = () => import("@/routes/knowledge.documents")
const route240: RouteModuleLoader = () => import("@/routes/knowledge.documents.$document")
const route245: RouteModuleLoader = () => import("@/routes/knowledge.files")
const route244: RouteModuleLoader = () => import("@/routes/knowledge.files.$file")
const route242: RouteModuleLoader = () =>
  import("@/routes/knowledge.files.$file.links.$type.$record")
const route243: RouteModuleLoader = () =>
  import("@/routes/knowledge.files.$file.revisions.$revision.attachments.$attachmentId")
const route251: RouteModuleLoader = () => import("@/routes/marketing.campaigns")
const route247: RouteModuleLoader = () => import("@/routes/marketing.campaigns.$campaign")
const route246: RouteModuleLoader = () =>
  import("@/routes/marketing.campaigns.$campaign.members.$type.$record")
const route249: RouteModuleLoader = () => import("@/routes/marketing.campaigns.members")
const route248: RouteModuleLoader = () => import("@/routes/marketing.campaigns.members.additions")
const route250: RouteModuleLoader = () => import("@/routes/marketing.campaigns.summaries")
const route254: RouteModuleLoader = () => import("@/routes/marketing.leads")
const route253: RouteModuleLoader = () => import("@/routes/marketing.leads.$lead")
const route252: RouteModuleLoader = () => import("@/routes/marketing.leads.$lead.conversion")
const route256: RouteModuleLoader = () => import("@/routes/safety.accidents")
const route255: RouteModuleLoader = () => import("@/routes/safety.accidents.reports")
const route258: RouteModuleLoader = () => import("@/routes/safety.committees")
const route257: RouteModuleLoader = () => import("@/routes/safety.committees.meetings")
const route259: RouteModuleLoader = () => import("@/routes/safety.driving.alcohol-checks")
const route260: RouteModuleLoader = () => import("@/routes/safety.driving.detectors")
const route261: RouteModuleLoader = () => import("@/routes/safety.driving.logs")
const route262: RouteModuleLoader = () => import("@/routes/safety.driving.maintenances")
const route263: RouteModuleLoader = () => import("@/routes/safety.driving.managers")
const route264: RouteModuleLoader = () => import("@/routes/safety.health.access-events")
const route265: RouteModuleLoader = () => import("@/routes/safety.health.designations")
const route267: RouteModuleLoader = () => import("@/routes/safety.health.records")
const route266: RouteModuleLoader = () => import("@/routes/safety.health.records.$record")
const route273: RouteModuleLoader = () => import("@/routes/support.feedback")
const route270: RouteModuleLoader = () => import("@/routes/support.feedback.$feedback")
const route268: RouteModuleLoader = () => import("@/routes/support.feedback.$feedback.changes")
const route269: RouteModuleLoader = () => import("@/routes/support.feedback.$feedback.replies")
const route272: RouteModuleLoader = () => import("@/routes/support.feedback.labels")
const route271: RouteModuleLoader = () => import("@/routes/support.feedback.labels.$label")
const route279: RouteModuleLoader = () => import("@/routes/support.inquiries")
const route274: RouteModuleLoader = () => import("@/routes/support.inquiries.$inquiry.entries")
const route275: RouteModuleLoader = () => import("@/routes/support.inquiries.$inquiry.erasure")
const route276: RouteModuleLoader = () => import("@/routes/support.inquiries.$inquiry.harassment")
const route277: RouteModuleLoader = () => import("@/routes/support.inquiries.$inquiry.links")
const route278: RouteModuleLoader = () => import("@/routes/support.inquiries.disclosure")
const route287: RouteModuleLoader = () => import("@/routes/system.accounts")
const route286: RouteModuleLoader = () => import("@/routes/system.accounts.$accountId")
const route281: RouteModuleLoader = () => import("@/routes/system.accounts.$accountId.identities")
const route280: RouteModuleLoader = () =>
  import("@/routes/system.accounts.$accountId.identities.$identityId")
const route282: RouteModuleLoader = () =>
  import("@/routes/system.accounts.$accountId.passkey-enrollments")
const route283: RouteModuleLoader = () =>
  import("@/routes/system.accounts.$accountId.password-credentials")
const route285: RouteModuleLoader = () =>
  import("@/routes/system.accounts.$accountId.role-bindings")
const route284: RouteModuleLoader = () =>
  import("@/routes/system.accounts.$accountId.role-bindings.$bindingId")
const route289: RouteModuleLoader = () => import("@/routes/system.applications")
const route288: RouteModuleLoader = () => import("@/routes/system.applications.$application")
const route294: RouteModuleLoader = () => import("@/routes/system.attachments")
const route292: RouteModuleLoader = () => import("@/routes/system.attachments.$attachmentId")
const route291: RouteModuleLoader = () =>
  import("@/routes/system.attachments.$attachmentId.preservations")
const route290: RouteModuleLoader = () =>
  import("@/routes/system.attachments.$attachmentId.preservations.$preservationId.release")
const route293: RouteModuleLoader = () => import("@/routes/system.attachments.purge-unlinked")
const route295: RouteModuleLoader = () => import("@/routes/system.audit-disclosure-policies")
const route297: RouteModuleLoader = () => import("@/routes/system.audit-events")
const route296: RouteModuleLoader = () => import("@/routes/system.audit-events.$eventId")
const route298: RouteModuleLoader = () => import("@/routes/system.auth.password.reset")
const route299: RouteModuleLoader = () => import("@/routes/system.batch-jobs")
const route300: RouteModuleLoader = () => import("@/routes/system.bootstrap")
const route302: RouteModuleLoader = () => import("@/routes/system.connectors")
const route301: RouteModuleLoader = () => import("@/routes/system.connectors.$connectorId")
const route303: RouteModuleLoader = () => import("@/routes/system.health")
const route304: RouteModuleLoader = () => import("@/routes/system.machine-sessions")
const route307: RouteModuleLoader = () => import("@/routes/system.notifications")
const route305: RouteModuleLoader = () => import("@/routes/system.notifications.$notification")
const route306: RouteModuleLoader = () => import("@/routes/system.notifications.messages")
const route308: RouteModuleLoader = () => import("@/routes/system.notifications.unread-count")
const route309: RouteModuleLoader = () => import("@/routes/system.passkey-recoveries")
const route310: RouteModuleLoader = () => import("@/routes/system.permission-definitions")
const route314: RouteModuleLoader = () => import("@/routes/system.principals")
const route313: RouteModuleLoader = () => import("@/routes/system.principals.$principalId")
const route312: RouteModuleLoader = () =>
  import("@/routes/system.principals.$principalId.machine-credentials")
const route311: RouteModuleLoader = () =>
  import("@/routes/system.principals.$principalId.machine-credentials.$credentialId")
const route316: RouteModuleLoader = () => import("@/routes/system.roles")
const route315: RouteModuleLoader = () => import("@/routes/system.roles.$roleId")
const route317: RouteModuleLoader = () => import("@/routes/system.step-up-grants")
const route319: RouteModuleLoader = () => import("@/routes/talent.development")
const route318: RouteModuleLoader = () => import("@/routes/talent.development.$development")
const route321: RouteModuleLoader = () => import("@/routes/talent.meetings")
const route320: RouteModuleLoader = () => import("@/routes/talent.meetings.$meeting")
const route323: RouteModuleLoader = () => import("@/routes/talent.recognition")
const route322: RouteModuleLoader = () => import("@/routes/talent.recognition.$recognition")
const route324: RouteModuleLoader = () => import("@/routes/talent.recruitments.applications")
const route325: RouteModuleLoader = () => import("@/routes/talent.recruitments.erasures")
const route326: RouteModuleLoader = () => import("@/routes/talent.recruitments.postings")
const route328: RouteModuleLoader = () => import("@/routes/talent.responses")
const route327: RouteModuleLoader = () => import("@/routes/talent.responses.$response")
const route330: RouteModuleLoader = () => import("@/routes/talent.reviews.cycles")
const route329: RouteModuleLoader = () => import("@/routes/talent.reviews.cycles.$cycle")
const route334: RouteModuleLoader = () => import("@/routes/talent.reviews.sheets")
const route333: RouteModuleLoader = () => import("@/routes/talent.reviews.sheets.$sheet")
const route331: RouteModuleLoader = () => import("@/routes/talent.reviews.sheets.$sheet.commands")
const route332: RouteModuleLoader = () => import("@/routes/talent.reviews.sheets.$sheet.history")
const route336: RouteModuleLoader = () => import("@/routes/talent.surveys")
const route335: RouteModuleLoader = () => import("@/routes/talent.surveys.$survey")
const route339: RouteModuleLoader = () => import("@/routes/work.plans.phases")
const route338: RouteModuleLoader = () => import("@/routes/work.plans.phases.$phase")
const route337: RouteModuleLoader = () => import("@/routes/work.plans.phases.$phase.impact")
const route341: RouteModuleLoader = () => import("@/routes/work.plans.reports")
const route340: RouteModuleLoader = () => import("@/routes/work.plans.reports.$report")
const route343: RouteModuleLoader = () => import("@/routes/work.projects")
const route342: RouteModuleLoader = () => import("@/routes/work.projects.$record")
const route346: RouteModuleLoader = () => import("@/routes/work.routines.definitions")
const route345: RouteModuleLoader = () => import("@/routes/work.routines.definitions.$slug")
const route344: RouteModuleLoader = () =>
  import("@/routes/work.routines.definitions.$slug.replacement")
const route348: RouteModuleLoader = () => import("@/routes/work.routines.runs")
const route347: RouteModuleLoader = () => import("@/routes/work.routines.runs.$run")
const route360: RouteModuleLoader = () => import("@/routes/work.tasks")
const route359: RouteModuleLoader = () => import("@/routes/work.tasks.$task")
const route349: RouteModuleLoader = () => import("@/routes/work.tasks.$task.accept")
const route350: RouteModuleLoader = () => import("@/routes/work.tasks.$task.approve")
const route351: RouteModuleLoader = () => import("@/routes/work.tasks.$task.cancel")
const route352: RouteModuleLoader = () => import("@/routes/work.tasks.$task.evidence.$attachmentId")
const route355: RouteModuleLoader = () => import("@/routes/work.tasks.$task.handovers")
const route353: RouteModuleLoader = () => import("@/routes/work.tasks.$task.handovers.accept")
const route354: RouteModuleLoader = () => import("@/routes/work.tasks.$task.handovers.decline")
const route356: RouteModuleLoader = () => import("@/routes/work.tasks.$task.history")
const route357: RouteModuleLoader = () => import("@/routes/work.tasks.$task.results")
const route358: RouteModuleLoader = () => import("@/routes/work.tasks.$task.return")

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
  ["GET", "/accounting/invoices", route12],
  ["POST", "/accounting/invoices", route12],
  ["GET", "/accounting/invoices/payments", route10],
  ["POST", "/accounting/invoices/payments", route10],
  ["GET", "/accounting/invoices/receivables", route11],
  ["GET", "/accounting/journals/accounts", route13],
  ["POST", "/accounting/journals/accounts", route13],
  ["GET", "/accounting/journals/entries", route15],
  ["POST", "/accounting/journals/entries", route15],
  [
    "GET",
    "/accounting/journals/entries/:entry/revisions/:revision/evidence/:attachmentId",
    route14,
  ],
  ["GET", "/accounting/journals/ledgers", route16],
  ["GET", "/accounting/journals/periods", route17],
  ["POST", "/accounting/journals/periods", route17],
  ["GET", "/accounting/journals/trial-balances", route18],
  ["GET", "/accounting/payment-requests", route20],
  ["POST", "/accounting/payment-requests", route20],
  [
    "GET",
    "/accounting/payment-requests/:paymentRequest/revisions/:revision/evidence/:attachmentId",
    route19,
  ],
  ["GET", "/accounting/revenue-schedules", route22],
  ["POST", "/accounting/revenue-schedules", route22],
  ["GET", "/accounting/revenue-schedules/totals", route21],
  ["POST", "/accounting/taxes/calculations", route23],
  ["POST", "/accounting/taxes/deductions", route24],
  ["GET", "/accounting/taxes/profiles", route25],
  ["POST", "/accounting/taxes/profiles", route25],
  ["GET", "/accounting/taxes/rules", route26],
  ["POST", "/app/collections", route31],
  ["POST", "/app/collections/exceptions", route27],
  ["POST", "/app/collections/grants", route28],
  ["POST", "/app/collections/inspect", route29],
  ["POST", "/app/collections/search", route30],
  ["GET", "/asset/bookings", route33],
  ["POST", "/asset/bookings", route33],
  ["DELETE", "/asset/bookings/:booking", route32],
  ["GET", "/asset/equipment", route35],
  ["POST", "/asset/equipment", route35],
  ["DELETE", "/asset/equipment/:equipment", route34],
  ["GET", "/asset/licenses", route39],
  ["POST", "/asset/licenses", route39],
  ["GET", "/asset/licenses/assignments", route38],
  ["POST", "/asset/licenses/assignments", route38],
  ["DELETE", "/asset/licenses/assignments/:assignment", route37],
  ["DELETE", "/asset/licenses/:license", route36],
  ["GET", "/asset/vehicles", route41],
  ["POST", "/asset/vehicles", route41],
  ["DELETE", "/asset/vehicles/:vehicle", route40],
  ["GET", "/attendance/leave", route42],
  ["POST", "/attendance/leave", route42],
  ["GET", "/attendance/schedules", route43],
  ["POST", "/attendance/schedules", route43],
  ["GET", "/attendance/shifts", route44],
  ["POST", "/attendance/shifts", route44],
  ["GET", "/catalog/offerings", route46],
  ["POST", "/catalog/offerings", route46],
  ["DELETE", "/catalog/offerings/:offering", route45],
  ["GET", "/catalog/price-lists", route48],
  ["POST", "/catalog/price-lists", route48],
  ["DELETE", "/catalog/price-lists/:priceList", route47],
  ["GET", "/commerce/activities", route52],
  ["POST", "/commerce/activities", route52],
  ["GET", "/commerce/activities/counts", route50],
  ["GET", "/commerce/activities/summaries", route51],
  ["DELETE", "/commerce/activities/:activity", route49],
  ["GET", "/commerce/contracts", route54],
  ["POST", "/commerce/contracts", route54],
  ["GET", "/commerce/contracts/:contract/revisions/:revision/documents/:attachmentId", route53],
  ["GET", "/commerce/inventory/items", route56],
  ["POST", "/commerce/inventory/items", route56],
  ["DELETE", "/commerce/inventory/items/:item", route55],
  ["GET", "/commerce/inventory/locations", route58],
  ["POST", "/commerce/inventory/locations", route58],
  ["DELETE", "/commerce/inventory/locations/:location", route57],
  ["GET", "/commerce/inventory/movements", route59],
  ["POST", "/commerce/inventory/movements", route59],
  ["GET", "/commerce/inventory/on-hand", route60],
  ["GET", "/commerce/inventory/stocktakes", route61],
  ["POST", "/commerce/inventory/stocktakes", route61],
  ["GET", "/commerce/inventory/valuation", route62],
  ["GET", "/commerce/opportunities", route66],
  ["POST", "/commerce/opportunities", route66],
  ["GET", "/commerce/opportunities/stages", route65],
  ["POST", "/commerce/opportunities/stages", route65],
  ["DELETE", "/commerce/opportunities/stages/:stage", route64],
  ["DELETE", "/commerce/opportunities/:opportunity", route63],
  ["GET", "/commerce/orders", route67],
  ["POST", "/commerce/orders", route67],
  ["GET", "/commerce/purchases", route68],
  ["POST", "/commerce/purchases", route68],
  ["GET", "/commerce/quotations", route69],
  ["POST", "/commerce/quotations", route69],
  ["GET", "/commerce/signatures", route71],
  ["POST", "/commerce/signatures", route71],
  ["GET", "/commerce/signatures/:signature/revisions/:revision/documents/:attachmentId", route70],
  ["GET", "/commerce/targets", route76],
  ["POST", "/commerce/targets", route76],
  ["GET", "/commerce/targets/snapshots", route75],
  ["POST", "/commerce/targets/snapshots", route75],
  ["DELETE", "/commerce/targets/snapshots/:snapshot", route74],
  ["DELETE", "/commerce/targets/:target", route73],
  ["GET", "/commerce/targets/:target/outlook", route72],
  ["GET", "/company/account-directory", route77],
  ["GET", "/company/account-employee-links", route78],
  ["POST", "/company/account-employee-links", route78],
  ["GET", "/company/application-requests", route87],
  ["POST", "/company/application-requests", route87],
  ["GET", "/company/application-requests/admin", route84],
  ["GET", "/company/application-requests/inbox", route85],
  ["GET", "/company/application-requests/me", route86],
  ["GET", "/company/application-requests/workflow-repairs", route88],
  ["GET", "/company/application-requests/:applicationRequest", route83],
  ["DELETE", "/company/application-requests/:applicationRequest", route83],
  ["POST", "/company/application-requests/:applicationRequest/approve", route79],
  ["POST", "/company/application-requests/:applicationRequest/reassign-workflow-step", route80],
  ["POST", "/company/application-requests/:applicationRequest/reject", route81],
  ["POST", "/company/application-requests/:applicationRequest/resubmit", route82],
  ["GET", "/company/application-templates", route91],
  ["POST", "/company/application-templates", route91],
  ["GET", "/company/application-templates/:code", route89],
  ["PUT", "/company/application-templates/:code", route89],
  ["DELETE", "/company/application-templates/:code", route89],
  ["GET", "/company/application-templates/:code/workflow", route90],
  ["PUT", "/company/application-templates/:code/workflow", route90],
  ["GET", "/company/approval-delegations", route93],
  ["POST", "/company/approval-delegations", route93],
  ["DELETE", "/company/approval-delegations/:approvalDelegation", route92],
  ["POST", "/company/audit-event-exports", route94],
  ["GET", "/company/audit-events", route96],
  ["GET", "/company/audit-events/:eventId", route95],
  ["POST", "/company/authority-resolutions", route97],
  ["POST", "/company/bootstrap", route98],
  ["GET", "/company/calendars", route101],
  ["POST", "/company/calendars", route101],
  ["GET", "/company/calendars/business-days", route100],
  ["DELETE", "/company/calendars/:calendar", route99],
  ["GET", "/company/capabilities", route102],
  ["GET", "/company/changes", route103],
  ["GET", "/company/current-profile", route104],
  ["GET", "/company/dashboard", route106],
  ["GET", "/company/dashboard/management", route105],
  ["GET", "/company/definitions", route107],
  ["POST", "/company/definitions", route107],
  ["GET", "/company/employee-directory", route109],
  ["GET", "/company/employee-directory/:code", route108],
  ["PUT", "/company/employee-directory/:code", route108],
  ["GET", "/company/employee-lifecycle/:code/events", route110],
  ["GET", "/company/employee-lifecycle/:code/state", route111],
  ["POST", "/company/employee-registrations", route112],
  ["GET", "/company/employees", route113],
  ["POST", "/company/employees", route113],
  ["GET", "/company/employment-start-corrections", route114],
  ["POST", "/company/employment-start-corrections", route114],
  ["GET", "/company/employments", route115],
  ["POST", "/company/employments", route115],
  ["POST", "/company/external-identity-imports", route116],
  ["GET", "/company/features", route117],
  ["GET", "/company/grade-assignment-history", route118],
  ["GET", "/company/inbox/counts", route119],
  ["GET", "/company/my-direct-reports", route120],
  ["GET", "/company/my-organization-units", route121],
  ["GET", "/company/my-profile", route122],
  ["PUT", "/company/my-profile", route122],
  ["GET", "/company/my-unit-access", route123],
  ["POST", "/company/notifications", route124],
  ["GET", "/company/officers", route125],
  ["POST", "/company/officers", route125],
  ["POST", "/company/organization-changes", route126],
  ["GET", "/company/organization-profile", route127],
  ["PUT", "/company/organization-profile", route127],
  ["GET", "/company/organization-snapshots", route128],
  ["GET", "/company/organization-tree", route129],
  ["GET", "/company/organization-units", route132],
  ["POST", "/company/organization-units", route132],
  ["GET", "/company/organization-units/:code", route131],
  ["PUT", "/company/organization-units/:code", route131],
  ["DELETE", "/company/organization-units/:code", route131],
  ["GET", "/company/organization-units/:code/members", route130],
  ["GET", "/company/people", route133],
  ["POST", "/company/people", route133],
  ["GET", "/company/person-external-accounts", route134],
  ["POST", "/company/person-external-accounts", route134],
  ["POST", "/company/personal-data-erasure-requests", route136],
  ["POST", "/company/personal-data-erasure-requests/:personalDataErasureRequest/execute", route135],
  ["GET", "/company/personnel-action-events", route137],
  ["POST", "/company/personnel-action-executions", route138],
  ["GET", "/company/personnel-action-requests", route139],
  ["POST", "/company/personnel-action-requests", route139],
  ["GET", "/company/personnel-actions", route140],
  ["GET", "/company/personnel-annotations", route141],
  ["GET", "/company/profile", route142],
  ["POST", "/company/profile", route142],
  ["GET", "/company/reporting-lines/:employeeCode", route143],
  ["GET", "/company/resource-history/:type/:resource", route144],
  ["GET", "/company/unit-roles", route145],
  ["GET", "/company/units", route150],
  ["POST", "/company/units", route150],
  ["GET", "/company/units/:unit", route149],
  ["PUT", "/company/units/:unit", route149],
  ["PUT", "/company/units/:unit/members/:account", route146],
  ["DELETE", "/company/units/:unit/members/:account", route146],
  ["PUT", "/company/units/:unit/privacy", route147],
  ["PUT", "/company/units/:unit/roles/:role", route148],
  ["DELETE", "/company/units/:unit/roles/:role", route148],
  ["GET", "/compliance/incident-deadlines", route151],
  ["GET", "/compliance/incidents", route157],
  ["POST", "/compliance/incidents", route157],
  ["GET", "/compliance/incidents/:incident", route156],
  ["GET", "/compliance/incidents/:incident/entries", route152],
  ["POST", "/compliance/incidents/:incident/entries", route152],
  ["POST", "/compliance/incidents/:incident/judgments", route153],
  ["POST", "/compliance/incidents/:incident/reminders", route154],
  ["POST", "/compliance/incidents/:incident/reports", route155],
  ["GET", "/compliance/privacy-notices", route158],
  ["POST", "/compliance/privacy-notices", route158],
  ["GET", "/compliance/privacy-provisions", route159],
  ["POST", "/compliance/privacy-provisions", route159],
  ["GET", "/compliance/privacy-requests", route164],
  ["POST", "/compliance/privacy-requests", route164],
  ["GET", "/compliance/privacy-requests/:privacyRequest/actions", route160],
  ["POST", "/compliance/privacy-requests/:privacyRequest/actions", route160],
  ["POST", "/compliance/privacy-requests/:privacyRequest/disclosures", route161],
  ["POST", "/compliance/privacy-requests/:privacyRequest/erasures", route162],
  ["GET", "/compliance/privacy-requests/:privacyRequest/verifications", route163],
  ["POST", "/compliance/privacy-requests/:privacyRequest/verifications", route163],
  ["GET", "/compliance/whistleblowing-access-events", route165],
  ["GET", "/compliance/whistleblowing-designations", route166],
  ["POST", "/compliance/whistleblowing-designations", route166],
  ["POST", "/compliance/whistleblowing-entries", route167],
  ["GET", "/compliance/whistleblowing-exclusions", route168],
  ["POST", "/compliance/whistleblowing-exclusions", route168],
  ["POST", "/compliance/whistleblowing-follow-ups", route169],
  ["GET", "/compliance/whistleblowing-handlers", route170],
  ["GET", "/compliance/whistleblowing-notices", route171],
  ["POST", "/compliance/whistleblowing-notices", route171],
  ["GET", "/compliance/whistleblowing-report-contents", route172],
  ["POST", "/compliance/whistleblowing-report-revisions", route173],
  ["GET", "/compliance/whistleblowing-reports", route174],
  ["POST", "/compliance/whistleblowing-submissions", route175],
  ["GET", "/compliance/whistleblowing-summaries", route176],
  ["GET", "/external/affiliations", route182],
  ["POST", "/external/affiliations", route182],
  ["DELETE", "/external/affiliations/:affiliation", route181],
  ["GET", "/external/affiliations/:affiliation/notes", route178],
  ["POST", "/external/affiliations/:affiliation/notes", route178],
  ["DELETE", "/external/affiliations/:affiliation/notes/:note", route177],
  ["GET", "/external/affiliations/:affiliation/roles", route180],
  ["POST", "/external/affiliations/:affiliation/roles", route180],
  ["DELETE", "/external/affiliations/:affiliation/roles/:role", route179],
  ["GET", "/external/bank-accounts", route184],
  ["POST", "/external/bank-accounts", route184],
  ["DELETE", "/external/bank-accounts/:bankAccount", route183],
  ["GET", "/external/contacts", route186],
  ["POST", "/external/contacts", route186],
  ["DELETE", "/external/contacts/:contact", route185],
  ["GET", "/external/counterparties", route188],
  ["POST", "/external/counterparties", route188],
  ["DELETE", "/external/counterparties/:counterparty", route187],
  ["GET", "/external/credit-limits", route190],
  ["POST", "/external/credit-limits", route190],
  ["GET", "/external/credit-limits/effective", route189],
  ["GET", "/external/organizations", route200],
  ["POST", "/external/organizations", route200],
  ["POST", "/external/organizations/registrations", route197],
  ["GET", "/external/organizations/relations", route199],
  ["POST", "/external/organizations/relations", route199],
  ["DELETE", "/external/organizations/relations/:relation", route198],
  ["DELETE", "/external/organizations/:organization", route196],
  ["GET", "/external/organizations/:organization/chart", route191],
  ["GET", "/external/organizations/:organization/departments", route193],
  ["POST", "/external/organizations/:organization/departments", route193],
  ["DELETE", "/external/organizations/:organization/departments/:department", route192],
  ["GET", "/external/organizations/:organization/notes", route195],
  ["POST", "/external/organizations/:organization/notes", route195],
  ["DELETE", "/external/organizations/:organization/notes/:note", route194],
  ["GET", "/external/people", route205],
  ["POST", "/external/people", route205],
  ["POST", "/external/people/registrations", route204],
  ["DELETE", "/external/people/:person", route203],
  ["GET", "/external/people/:person/notes", route202],
  ["POST", "/external/people/:person/notes", route202],
  ["DELETE", "/external/people/:person/notes/:note", route201],
  ["GET", "/external/screenings", route207],
  ["POST", "/external/screenings", route207],
  ["DELETE", "/external/screenings/:screening", route206],
  ["GET", "/goal/objectives", route213],
  ["POST", "/goal/objectives", route213],
  ["GET", "/goal/objectives/indicators", route210],
  ["POST", "/goal/objectives/indicators", route210],
  ["DELETE", "/goal/objectives/indicators/:indicator", route209],
  ["GET", "/goal/objectives/measurements", route212],
  ["POST", "/goal/objectives/measurements", route212],
  ["DELETE", "/goal/objectives/measurements/:measurement", route211],
  ["DELETE", "/goal/objectives/:objective", route208],
  ["GET", "/governance/meetings", route218],
  ["POST", "/governance/meetings", route218],
  ["GET", "/governance/meetings/:meeting", route217],
  ["POST", "/governance/meetings/:meeting/minutes", route214],
  ["POST", "/governance/meetings/:meeting/resolutions", route215],
  ["POST", "/governance/meetings/:meeting/signatures", route216],
  ["GET", "/governance/regulations", route223],
  ["POST", "/governance/regulations", route223],
  ["GET", "/governance/regulations/effective", route222],
  ["GET", "/governance/regulations/:regulation/acknowledgments", route219],
  ["POST", "/governance/regulations/:regulation/acknowledgments", route219],
  ["GET", "/governance/regulations/:regulation/events", route220],
  ["POST", "/governance/regulations/:regulation/events", route220],
  [
    "GET",
    "/governance/regulations/:regulation/revisions/:revision/documents/:attachmentId",
    route221,
  ],
  ["GET", "/governance/resolution-articles", route224],
  ["POST", "/governance/resolution-articles", route224],
  ["GET", "/governance/resolution-inspections", route225],
  ["POST", "/governance/resolution-inspections", route225],
  ["GET", "/governance/shareholder-classes", route226],
  ["POST", "/governance/shareholder-classes", route226],
  ["GET", "/governance/shareholder-inspections", route227],
  ["POST", "/governance/shareholder-inspections", route227],
  ["GET", "/governance/shareholder-movements", route228],
  ["POST", "/governance/shareholder-movements", route228],
  ["GET", "/governance/shareholder-register", route229],
  ["GET", "/governance/shareholders", route232],
  ["POST", "/governance/shareholders", route232],
  ["GET", "/governance/shareholders/:shareholder", route231],
  ["POST", "/governance/shareholders/:shareholder/links", route230],
  ["GET", "/governance/written-resolutions", route235],
  ["POST", "/governance/written-resolutions", route235],
  ["GET", "/governance/written-resolutions/:writtenResolution", route234],
  ["POST", "/governance/written-resolutions/:writtenResolution/consents", route233],
  ["GET", "/knowledge/announcements", route239],
  ["POST", "/knowledge/announcements", route239],
  ["DELETE", "/knowledge/announcements/:announcement", route238],
  ["GET", "/knowledge/announcements/:announcement/acknowledgments", route236],
  ["POST", "/knowledge/announcements/:announcement/acknowledgments", route236],
  ["POST", "/knowledge/announcements/:announcement/reminders", route237],
  ["GET", "/knowledge/documents", route241],
  ["POST", "/knowledge/documents", route241],
  ["DELETE", "/knowledge/documents/:document", route240],
  ["GET", "/knowledge/files", route245],
  ["POST", "/knowledge/files", route245],
  ["DELETE", "/knowledge/files/:file", route244],
  ["PUT", "/knowledge/files/:file/links/:type/:record", route242],
  ["DELETE", "/knowledge/files/:file/links/:type/:record", route242],
  ["GET", "/knowledge/files/:file/revisions/:revision/attachments/:attachmentId", route243],
  ["GET", "/marketing/campaigns", route251],
  ["POST", "/marketing/campaigns", route251],
  ["GET", "/marketing/campaigns/members", route249],
  ["POST", "/marketing/campaigns/members", route249],
  ["POST", "/marketing/campaigns/members/additions", route248],
  ["GET", "/marketing/campaigns/summaries", route250],
  ["DELETE", "/marketing/campaigns/:campaign", route247],
  ["DELETE", "/marketing/campaigns/:campaign/members/:type/:record", route246],
  ["GET", "/marketing/leads", route254],
  ["POST", "/marketing/leads", route254],
  ["DELETE", "/marketing/leads/:lead", route253],
  ["POST", "/marketing/leads/:lead/conversion", route252],
  ["GET", "/safety/accidents", route256],
  ["POST", "/safety/accidents", route256],
  ["GET", "/safety/accidents/reports", route255],
  ["POST", "/safety/accidents/reports", route255],
  ["GET", "/safety/committees", route258],
  ["POST", "/safety/committees", route258],
  ["GET", "/safety/committees/meetings", route257],
  ["POST", "/safety/committees/meetings", route257],
  ["GET", "/safety/driving/alcohol-checks", route259],
  ["POST", "/safety/driving/alcohol-checks", route259],
  ["GET", "/safety/driving/detectors", route260],
  ["POST", "/safety/driving/detectors", route260],
  ["GET", "/safety/driving/logs", route261],
  ["POST", "/safety/driving/logs", route261],
  ["GET", "/safety/driving/maintenances", route262],
  ["POST", "/safety/driving/maintenances", route262],
  ["GET", "/safety/driving/managers", route263],
  ["POST", "/safety/driving/managers", route263],
  ["GET", "/safety/health/access-events", route264],
  ["GET", "/safety/health/designations", route265],
  ["POST", "/safety/health/designations", route265],
  ["GET", "/safety/health/records", route267],
  ["POST", "/safety/health/records", route267],
  ["GET", "/safety/health/records/:record", route266],
  ["GET", "/support/feedback", route273],
  ["POST", "/support/feedback", route273],
  ["GET", "/support/feedback/labels", route272],
  ["POST", "/support/feedback/labels", route272],
  ["DELETE", "/support/feedback/labels/:label", route271],
  ["DELETE", "/support/feedback/:feedback", route270],
  ["POST", "/support/feedback/:feedback/changes", route268],
  ["GET", "/support/feedback/:feedback/replies", route269],
  ["POST", "/support/feedback/:feedback/replies", route269],
  ["GET", "/support/inquiries", route279],
  ["POST", "/support/inquiries", route279],
  ["GET", "/support/inquiries/disclosure", route278],
  ["GET", "/support/inquiries/:inquiry/entries", route274],
  ["POST", "/support/inquiries/:inquiry/entries", route274],
  ["POST", "/support/inquiries/:inquiry/erasure", route275],
  ["GET", "/support/inquiries/:inquiry/harassment", route276],
  ["POST", "/support/inquiries/:inquiry/harassment", route276],
  ["GET", "/support/inquiries/:inquiry/links", route277],
  ["POST", "/support/inquiries/:inquiry/links", route277],
  ["GET", "/system/accounts", route287],
  ["POST", "/system/accounts", route287],
  ["GET", "/system/accounts/:accountId", route286],
  ["PATCH", "/system/accounts/:accountId", route286],
  ["GET", "/system/accounts/:accountId/identities", route281],
  ["POST", "/system/accounts/:accountId/identities", route281],
  ["GET", "/system/accounts/:accountId/identities/:identityId", route280],
  ["DELETE", "/system/accounts/:accountId/identities/:identityId", route280],
  ["POST", "/system/accounts/:accountId/passkey-enrollments", route282],
  ["PATCH", "/system/accounts/:accountId/password-credentials", route283],
  ["GET", "/system/accounts/:accountId/role-bindings", route285],
  ["POST", "/system/accounts/:accountId/role-bindings", route285],
  ["DELETE", "/system/accounts/:accountId/role-bindings/:bindingId", route284],
  ["GET", "/system/applications", route289],
  ["POST", "/system/applications", route289],
  ["PATCH", "/system/applications/:application", route288],
  ["POST", "/system/attachments", route294],
  ["POST", "/system/attachments/purge-unlinked", route293],
  ["GET", "/system/attachments/:attachmentId", route292],
  ["GET", "/system/attachments/:attachmentId/preservations", route291],
  ["POST", "/system/attachments/:attachmentId/preservations", route291],
  ["POST", "/system/attachments/:attachmentId/preservations/:preservationId/release", route290],
  ["GET", "/system/audit-disclosure-policies", route295],
  ["POST", "/system/audit-disclosure-policies", route295],
  ["GET", "/system/audit-events", route297],
  ["GET", "/system/audit-events/:eventId", route296],
  ["POST", "/system/auth/password/reset", route298],
  ["PATCH", "/system/auth/password/reset", route298],
  ["GET", "/system/batch-jobs", route299],
  ["POST", "/system/bootstrap", route300],
  ["GET", "/system/connectors", route302],
  ["POST", "/system/connectors", route302],
  ["PATCH", "/system/connectors/:connectorId", route301],
  ["GET", "/system/health", route303],
  ["POST", "/system/machine-sessions", route304],
  ["GET", "/system/notifications", route307],
  ["POST", "/system/notifications", route307],
  ["PATCH", "/system/notifications", route307],
  ["GET", "/system/notifications/messages", route306],
  ["POST", "/system/notifications/messages", route306],
  ["GET", "/system/notifications/unread-count", route308],
  ["GET", "/system/notifications/:notification", route305],
  ["PATCH", "/system/notifications/:notification", route305],
  ["DELETE", "/system/notifications/:notification", route305],
  ["POST", "/system/passkey-recoveries", route309],
  ["GET", "/system/permission-definitions", route310],
  ["GET", "/system/principals", route314],
  ["POST", "/system/principals", route314],
  ["GET", "/system/principals/:principalId", route313],
  ["PATCH", "/system/principals/:principalId", route313],
  ["GET", "/system/principals/:principalId/machine-credentials", route312],
  ["POST", "/system/principals/:principalId/machine-credentials", route312],
  ["DELETE", "/system/principals/:principalId/machine-credentials/:credentialId", route311],
  ["GET", "/system/roles", route316],
  ["POST", "/system/roles", route316],
  ["GET", "/system/roles/:roleId", route315],
  ["PATCH", "/system/roles/:roleId", route315],
  ["DELETE", "/system/roles/:roleId", route315],
  ["POST", "/system/step-up-grants", route317],
  ["GET", "/talent/development", route319],
  ["POST", "/talent/development", route319],
  ["DELETE", "/talent/development/:development", route318],
  ["GET", "/talent/meetings", route321],
  ["POST", "/talent/meetings", route321],
  ["DELETE", "/talent/meetings/:meeting", route320],
  ["GET", "/talent/recognition", route323],
  ["POST", "/talent/recognition", route323],
  ["DELETE", "/talent/recognition/:recognition", route322],
  ["GET", "/talent/recruitments/applications", route324],
  ["POST", "/talent/recruitments/applications", route324],
  ["GET", "/talent/recruitments/erasures", route325],
  ["POST", "/talent/recruitments/erasures", route325],
  ["GET", "/talent/recruitments/postings", route326],
  ["POST", "/talent/recruitments/postings", route326],
  ["GET", "/talent/responses", route328],
  ["POST", "/talent/responses", route328],
  ["DELETE", "/talent/responses/:response", route327],
  ["GET", "/talent/reviews/cycles", route330],
  ["POST", "/talent/reviews/cycles", route330],
  ["GET", "/talent/reviews/cycles/:cycle", route329],
  ["GET", "/talent/reviews/sheets", route334],
  ["POST", "/talent/reviews/sheets", route334],
  ["GET", "/talent/reviews/sheets/:sheet", route333],
  ["POST", "/talent/reviews/sheets/:sheet/commands", route331],
  ["GET", "/talent/reviews/sheets/:sheet/history", route332],
  ["GET", "/talent/surveys", route336],
  ["POST", "/talent/surveys", route336],
  ["DELETE", "/talent/surveys/:survey", route335],
  ["GET", "/work/plans/phases", route339],
  ["POST", "/work/plans/phases", route339],
  ["DELETE", "/work/plans/phases/:phase", route338],
  ["GET", "/work/plans/phases/:phase/impact", route337],
  ["GET", "/work/plans/reports", route341],
  ["POST", "/work/plans/reports", route341],
  ["DELETE", "/work/plans/reports/:report", route340],
  ["GET", "/work/projects", route343],
  ["POST", "/work/projects", route343],
  ["DELETE", "/work/projects/:record", route342],
  ["GET", "/work/routines/definitions", route346],
  ["POST", "/work/routines/definitions", route346],
  ["DELETE", "/work/routines/definitions/:slug", route345],
  ["POST", "/work/routines/definitions/:slug/replacement", route344],
  ["GET", "/work/routines/runs", route348],
  ["POST", "/work/routines/runs", route348],
  ["DELETE", "/work/routines/runs/:run", route347],
  ["GET", "/work/tasks", route360],
  ["POST", "/work/tasks", route360],
  ["GET", "/work/tasks/:task", route359],
  ["DELETE", "/work/tasks/:task", route359],
  ["POST", "/work/tasks/:task/accept", route349],
  ["POST", "/work/tasks/:task/approve", route350],
  ["POST", "/work/tasks/:task/cancel", route351],
  ["GET", "/work/tasks/:task/evidence/:attachmentId", route352],
  ["POST", "/work/tasks/:task/handovers", route355],
  ["POST", "/work/tasks/:task/handovers/accept", route353],
  ["POST", "/work/tasks/:task/handovers/decline", route354],
  ["GET", "/work/tasks/:task/history", route356],
  ["POST", "/work/tasks/:task/results", route357],
  ["POST", "/work/tasks/:task/return", route358],
]

export function createRuntimeApp() {
  const app = createAppBase()
  for (const [method, path, load] of ROUTES) {
    app.on(method, path, lazyRouteHandlers(load, method, path))
  }
  return app
}
