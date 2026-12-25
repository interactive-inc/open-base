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
const route99: RouteModuleLoader = () => import("@/routes/company.capabilities")
const route100: RouteModuleLoader = () => import("@/routes/company.changes")
const route101: RouteModuleLoader = () => import("@/routes/company.current-profile")
const route103: RouteModuleLoader = () => import("@/routes/company.dashboard")
const route102: RouteModuleLoader = () => import("@/routes/company.dashboard.management")
const route104: RouteModuleLoader = () => import("@/routes/company.definitions")
const route106: RouteModuleLoader = () => import("@/routes/company.employee-directory")
const route105: RouteModuleLoader = () => import("@/routes/company.employee-directory.$code")
const route107: RouteModuleLoader = () => import("@/routes/company.employee-lifecycle.$code.events")
const route108: RouteModuleLoader = () => import("@/routes/company.employee-lifecycle.$code.state")
const route109: RouteModuleLoader = () => import("@/routes/company.employee-registrations")
const route110: RouteModuleLoader = () => import("@/routes/company.employees")
const route111: RouteModuleLoader = () => import("@/routes/company.employment-start-corrections")
const route112: RouteModuleLoader = () => import("@/routes/company.employments")
const route113: RouteModuleLoader = () => import("@/routes/company.external-identity-imports")
const route114: RouteModuleLoader = () => import("@/routes/company.features")
const route115: RouteModuleLoader = () => import("@/routes/company.grade-assignment-history")
const route116: RouteModuleLoader = () => import("@/routes/company.inbox.counts")
const route117: RouteModuleLoader = () => import("@/routes/company.my-direct-reports")
const route118: RouteModuleLoader = () => import("@/routes/company.my-organization-units")
const route119: RouteModuleLoader = () => import("@/routes/company.my-profile")
const route120: RouteModuleLoader = () => import("@/routes/company.my-unit-access")
const route121: RouteModuleLoader = () => import("@/routes/company.notifications")
const route122: RouteModuleLoader = () => import("@/routes/company.officers")
const route123: RouteModuleLoader = () => import("@/routes/company.organization-changes")
const route124: RouteModuleLoader = () => import("@/routes/company.organization-profile")
const route125: RouteModuleLoader = () => import("@/routes/company.organization-snapshots")
const route126: RouteModuleLoader = () => import("@/routes/company.organization-tree")
const route129: RouteModuleLoader = () => import("@/routes/company.organization-units")
const route128: RouteModuleLoader = () => import("@/routes/company.organization-units.$code")
const route127: RouteModuleLoader = () =>
  import("@/routes/company.organization-units.$code.members")
const route130: RouteModuleLoader = () => import("@/routes/company.people")
const route131: RouteModuleLoader = () => import("@/routes/company.person-external-accounts")
const route133: RouteModuleLoader = () => import("@/routes/company.personal-data-erasure-requests")
const route132: RouteModuleLoader = () =>
  import("@/routes/company.personal-data-erasure-requests.$personalDataErasureRequest.execute")
const route134: RouteModuleLoader = () => import("@/routes/company.personnel-action-events")
const route135: RouteModuleLoader = () => import("@/routes/company.personnel-action-executions")
const route136: RouteModuleLoader = () => import("@/routes/company.personnel-action-requests")
const route137: RouteModuleLoader = () => import("@/routes/company.personnel-actions")
const route138: RouteModuleLoader = () => import("@/routes/company.personnel-annotations")
const route139: RouteModuleLoader = () => import("@/routes/company.profile")
const route140: RouteModuleLoader = () => import("@/routes/company.reporting-lines.$employeeCode")
const route141: RouteModuleLoader = () =>
  import("@/routes/company.resource-history.$type.$resource")
const route142: RouteModuleLoader = () => import("@/routes/company.unit-roles")
const route147: RouteModuleLoader = () => import("@/routes/company.units")
const route146: RouteModuleLoader = () => import("@/routes/company.units.$unit")
const route143: RouteModuleLoader = () => import("@/routes/company.units.$unit.members.$account")
const route144: RouteModuleLoader = () => import("@/routes/company.units.$unit.privacy")
const route145: RouteModuleLoader = () => import("@/routes/company.units.$unit.roles.$role")
const route148: RouteModuleLoader = () => import("@/routes/compliance.incident-deadlines")
const route154: RouteModuleLoader = () => import("@/routes/compliance.incidents")
const route153: RouteModuleLoader = () => import("@/routes/compliance.incidents.$incident")
const route149: RouteModuleLoader = () => import("@/routes/compliance.incidents.$incident.entries")
const route150: RouteModuleLoader = () =>
  import("@/routes/compliance.incidents.$incident.judgments")
const route151: RouteModuleLoader = () =>
  import("@/routes/compliance.incidents.$incident.reminders")
const route152: RouteModuleLoader = () => import("@/routes/compliance.incidents.$incident.reports")
const route155: RouteModuleLoader = () => import("@/routes/compliance.privacy-notices")
const route156: RouteModuleLoader = () => import("@/routes/compliance.privacy-provisions")
const route161: RouteModuleLoader = () => import("@/routes/compliance.privacy-requests")
const route157: RouteModuleLoader = () =>
  import("@/routes/compliance.privacy-requests.$privacyRequest.actions")
const route158: RouteModuleLoader = () =>
  import("@/routes/compliance.privacy-requests.$privacyRequest.disclosures")
const route159: RouteModuleLoader = () =>
  import("@/routes/compliance.privacy-requests.$privacyRequest.erasures")
const route160: RouteModuleLoader = () =>
  import("@/routes/compliance.privacy-requests.$privacyRequest.verifications")
const route162: RouteModuleLoader = () => import("@/routes/compliance.whistleblowing-access-events")
const route163: RouteModuleLoader = () => import("@/routes/compliance.whistleblowing-designations")
const route164: RouteModuleLoader = () => import("@/routes/compliance.whistleblowing-entries")
const route165: RouteModuleLoader = () => import("@/routes/compliance.whistleblowing-exclusions")
const route166: RouteModuleLoader = () => import("@/routes/compliance.whistleblowing-follow-ups")
const route167: RouteModuleLoader = () => import("@/routes/compliance.whistleblowing-handlers")
const route168: RouteModuleLoader = () => import("@/routes/compliance.whistleblowing-notices")
const route169: RouteModuleLoader = () =>
  import("@/routes/compliance.whistleblowing-report-contents")
const route170: RouteModuleLoader = () =>
  import("@/routes/compliance.whistleblowing-report-revisions")
const route171: RouteModuleLoader = () => import("@/routes/compliance.whistleblowing-reports")
const route172: RouteModuleLoader = () => import("@/routes/compliance.whistleblowing-submissions")
const route173: RouteModuleLoader = () => import("@/routes/compliance.whistleblowing-summaries")
const route179: RouteModuleLoader = () => import("@/routes/external.affiliations")
const route178: RouteModuleLoader = () => import("@/routes/external.affiliations.$affiliation")
const route175: RouteModuleLoader = () =>
  import("@/routes/external.affiliations.$affiliation.notes")
const route174: RouteModuleLoader = () =>
  import("@/routes/external.affiliations.$affiliation.notes.$note")
const route177: RouteModuleLoader = () =>
  import("@/routes/external.affiliations.$affiliation.roles")
const route176: RouteModuleLoader = () =>
  import("@/routes/external.affiliations.$affiliation.roles.$role")
const route181: RouteModuleLoader = () => import("@/routes/external.bank-accounts")
const route180: RouteModuleLoader = () => import("@/routes/external.bank-accounts.$bankAccount")
const route183: RouteModuleLoader = () => import("@/routes/external.contacts")
const route182: RouteModuleLoader = () => import("@/routes/external.contacts.$contact")
const route185: RouteModuleLoader = () => import("@/routes/external.counterparties")
const route184: RouteModuleLoader = () => import("@/routes/external.counterparties.$counterparty")
const route187: RouteModuleLoader = () => import("@/routes/external.credit-limits")
const route186: RouteModuleLoader = () => import("@/routes/external.credit-limits.effective")
const route197: RouteModuleLoader = () => import("@/routes/external.organizations")
const route193: RouteModuleLoader = () => import("@/routes/external.organizations.$organization")
const route188: RouteModuleLoader = () =>
  import("@/routes/external.organizations.$organization.chart")
const route190: RouteModuleLoader = () =>
  import("@/routes/external.organizations.$organization.departments")
const route189: RouteModuleLoader = () =>
  import("@/routes/external.organizations.$organization.departments.$department")
const route192: RouteModuleLoader = () =>
  import("@/routes/external.organizations.$organization.notes")
const route191: RouteModuleLoader = () =>
  import("@/routes/external.organizations.$organization.notes.$note")
const route194: RouteModuleLoader = () => import("@/routes/external.organizations.registrations")
const route196: RouteModuleLoader = () => import("@/routes/external.organizations.relations")
const route195: RouteModuleLoader = () =>
  import("@/routes/external.organizations.relations.$relation")
const route202: RouteModuleLoader = () => import("@/routes/external.people")
const route200: RouteModuleLoader = () => import("@/routes/external.people.$person")
const route199: RouteModuleLoader = () => import("@/routes/external.people.$person.notes")
const route198: RouteModuleLoader = () => import("@/routes/external.people.$person.notes.$note")
const route201: RouteModuleLoader = () => import("@/routes/external.people.registrations")
const route204: RouteModuleLoader = () => import("@/routes/external.screenings")
const route203: RouteModuleLoader = () => import("@/routes/external.screenings.$screening")
const route210: RouteModuleLoader = () => import("@/routes/goal.objectives")
const route205: RouteModuleLoader = () => import("@/routes/goal.objectives.$objective")
const route207: RouteModuleLoader = () => import("@/routes/goal.objectives.indicators")
const route206: RouteModuleLoader = () => import("@/routes/goal.objectives.indicators.$indicator")
const route209: RouteModuleLoader = () => import("@/routes/goal.objectives.measurements")
const route208: RouteModuleLoader = () =>
  import("@/routes/goal.objectives.measurements.$measurement")
const route215: RouteModuleLoader = () => import("@/routes/governance.meetings")
const route214: RouteModuleLoader = () => import("@/routes/governance.meetings.$meeting")
const route211: RouteModuleLoader = () => import("@/routes/governance.meetings.$meeting.minutes")
const route212: RouteModuleLoader = () =>
  import("@/routes/governance.meetings.$meeting.resolutions")
const route213: RouteModuleLoader = () => import("@/routes/governance.meetings.$meeting.signatures")
const route220: RouteModuleLoader = () => import("@/routes/governance.regulations")
const route216: RouteModuleLoader = () =>
  import("@/routes/governance.regulations.$regulation.acknowledgments")
const route217: RouteModuleLoader = () =>
  import("@/routes/governance.regulations.$regulation.events")
const route218: RouteModuleLoader = () =>
  import("@/routes/governance.regulations.$regulation.revisions.$revision.documents.$attachmentId")
const route219: RouteModuleLoader = () => import("@/routes/governance.regulations.effective")
const route221: RouteModuleLoader = () => import("@/routes/governance.resolution-articles")
const route222: RouteModuleLoader = () => import("@/routes/governance.resolution-inspections")
const route223: RouteModuleLoader = () => import("@/routes/governance.shareholder-classes")
const route224: RouteModuleLoader = () => import("@/routes/governance.shareholder-inspections")
const route225: RouteModuleLoader = () => import("@/routes/governance.shareholder-movements")
const route226: RouteModuleLoader = () => import("@/routes/governance.shareholder-register")
const route229: RouteModuleLoader = () => import("@/routes/governance.shareholders")
const route228: RouteModuleLoader = () => import("@/routes/governance.shareholders.$shareholder")
const route227: RouteModuleLoader = () =>
  import("@/routes/governance.shareholders.$shareholder.links")
const route232: RouteModuleLoader = () => import("@/routes/governance.written-resolutions")
const route231: RouteModuleLoader = () =>
  import("@/routes/governance.written-resolutions.$writtenResolution")
const route230: RouteModuleLoader = () =>
  import("@/routes/governance.written-resolutions.$writtenResolution.consents")
const route236: RouteModuleLoader = () => import("@/routes/knowledge.announcements")
const route235: RouteModuleLoader = () => import("@/routes/knowledge.announcements.$announcement")
const route233: RouteModuleLoader = () =>
  import("@/routes/knowledge.announcements.$announcement.acknowledgments")
const route234: RouteModuleLoader = () =>
  import("@/routes/knowledge.announcements.$announcement.reminders")
const route238: RouteModuleLoader = () => import("@/routes/knowledge.documents")
const route237: RouteModuleLoader = () => import("@/routes/knowledge.documents.$document")
const route244: RouteModuleLoader = () => import("@/routes/marketing.campaigns")
const route240: RouteModuleLoader = () => import("@/routes/marketing.campaigns.$campaign")
const route239: RouteModuleLoader = () =>
  import("@/routes/marketing.campaigns.$campaign.members.$type.$record")
const route242: RouteModuleLoader = () => import("@/routes/marketing.campaigns.members")
const route241: RouteModuleLoader = () => import("@/routes/marketing.campaigns.members.additions")
const route243: RouteModuleLoader = () => import("@/routes/marketing.campaigns.summaries")
const route247: RouteModuleLoader = () => import("@/routes/marketing.leads")
const route246: RouteModuleLoader = () => import("@/routes/marketing.leads.$lead")
const route245: RouteModuleLoader = () => import("@/routes/marketing.leads.$lead.conversion")
const route249: RouteModuleLoader = () => import("@/routes/safety.accidents")
const route248: RouteModuleLoader = () => import("@/routes/safety.accidents.reports")
const route251: RouteModuleLoader = () => import("@/routes/safety.committees")
const route250: RouteModuleLoader = () => import("@/routes/safety.committees.meetings")
const route252: RouteModuleLoader = () => import("@/routes/safety.driving.alcohol-checks")
const route253: RouteModuleLoader = () => import("@/routes/safety.driving.detectors")
const route254: RouteModuleLoader = () => import("@/routes/safety.driving.logs")
const route255: RouteModuleLoader = () => import("@/routes/safety.driving.maintenances")
const route256: RouteModuleLoader = () => import("@/routes/safety.driving.managers")
const route257: RouteModuleLoader = () => import("@/routes/safety.health.access-events")
const route258: RouteModuleLoader = () => import("@/routes/safety.health.designations")
const route260: RouteModuleLoader = () => import("@/routes/safety.health.records")
const route259: RouteModuleLoader = () => import("@/routes/safety.health.records.$record")
const route266: RouteModuleLoader = () => import("@/routes/support.inquiries")
const route261: RouteModuleLoader = () => import("@/routes/support.inquiries.$inquiry.entries")
const route262: RouteModuleLoader = () => import("@/routes/support.inquiries.$inquiry.erasure")
const route263: RouteModuleLoader = () => import("@/routes/support.inquiries.$inquiry.harassment")
const route264: RouteModuleLoader = () => import("@/routes/support.inquiries.$inquiry.links")
const route265: RouteModuleLoader = () => import("@/routes/support.inquiries.disclosure")
const route274: RouteModuleLoader = () => import("@/routes/system.accounts")
const route273: RouteModuleLoader = () => import("@/routes/system.accounts.$accountId")
const route268: RouteModuleLoader = () => import("@/routes/system.accounts.$accountId.identities")
const route267: RouteModuleLoader = () =>
  import("@/routes/system.accounts.$accountId.identities.$identityId")
const route269: RouteModuleLoader = () =>
  import("@/routes/system.accounts.$accountId.passkey-enrollments")
const route270: RouteModuleLoader = () =>
  import("@/routes/system.accounts.$accountId.password-credentials")
const route272: RouteModuleLoader = () =>
  import("@/routes/system.accounts.$accountId.role-bindings")
const route271: RouteModuleLoader = () =>
  import("@/routes/system.accounts.$accountId.role-bindings.$bindingId")
const route279: RouteModuleLoader = () => import("@/routes/system.attachments")
const route277: RouteModuleLoader = () => import("@/routes/system.attachments.$attachmentId")
const route276: RouteModuleLoader = () =>
  import("@/routes/system.attachments.$attachmentId.preservations")
const route275: RouteModuleLoader = () =>
  import("@/routes/system.attachments.$attachmentId.preservations.$preservationId.release")
const route278: RouteModuleLoader = () => import("@/routes/system.attachments.purge-unlinked")
const route280: RouteModuleLoader = () => import("@/routes/system.audit-disclosure-policies")
const route282: RouteModuleLoader = () => import("@/routes/system.audit-events")
const route281: RouteModuleLoader = () => import("@/routes/system.audit-events.$eventId")
const route283: RouteModuleLoader = () => import("@/routes/system.auth.password.reset")
const route284: RouteModuleLoader = () => import("@/routes/system.batch-jobs")
const route285: RouteModuleLoader = () => import("@/routes/system.bootstrap")
const route287: RouteModuleLoader = () => import("@/routes/system.connectors")
const route286: RouteModuleLoader = () => import("@/routes/system.connectors.$connectorId")
const route288: RouteModuleLoader = () => import("@/routes/system.health")
const route289: RouteModuleLoader = () => import("@/routes/system.machine-sessions")
const route291: RouteModuleLoader = () => import("@/routes/system.notifications")
const route290: RouteModuleLoader = () => import("@/routes/system.notifications.$notification")
const route292: RouteModuleLoader = () => import("@/routes/system.notifications.unread-count")
const route293: RouteModuleLoader = () => import("@/routes/system.passkey-recoveries")
const route294: RouteModuleLoader = () => import("@/routes/system.permission-definitions")
const route298: RouteModuleLoader = () => import("@/routes/system.principals")
const route297: RouteModuleLoader = () => import("@/routes/system.principals.$principalId")
const route296: RouteModuleLoader = () =>
  import("@/routes/system.principals.$principalId.machine-credentials")
const route295: RouteModuleLoader = () =>
  import("@/routes/system.principals.$principalId.machine-credentials.$credentialId")
const route299: RouteModuleLoader = () =>
  import("@/routes/system.proposals.$number.versions.$version")
const route301: RouteModuleLoader = () => import("@/routes/system.roles")
const route300: RouteModuleLoader = () => import("@/routes/system.roles.$roleId")
const route302: RouteModuleLoader = () => import("@/routes/system.step-up-grants")
const route304: RouteModuleLoader = () => import("@/routes/talent.development")
const route303: RouteModuleLoader = () => import("@/routes/talent.development.$development")
const route306: RouteModuleLoader = () => import("@/routes/talent.meetings")
const route305: RouteModuleLoader = () => import("@/routes/talent.meetings.$meeting")
const route308: RouteModuleLoader = () => import("@/routes/talent.recognition")
const route307: RouteModuleLoader = () => import("@/routes/talent.recognition.$recognition")
const route309: RouteModuleLoader = () => import("@/routes/talent.recruitments.applications")
const route310: RouteModuleLoader = () => import("@/routes/talent.recruitments.erasures")
const route311: RouteModuleLoader = () => import("@/routes/talent.recruitments.postings")
const route313: RouteModuleLoader = () => import("@/routes/talent.responses")
const route312: RouteModuleLoader = () => import("@/routes/talent.responses.$response")
const route315: RouteModuleLoader = () => import("@/routes/talent.reviews.cycles")
const route314: RouteModuleLoader = () => import("@/routes/talent.reviews.cycles.$cycle")
const route319: RouteModuleLoader = () => import("@/routes/talent.reviews.sheets")
const route318: RouteModuleLoader = () => import("@/routes/talent.reviews.sheets.$sheet")
const route316: RouteModuleLoader = () => import("@/routes/talent.reviews.sheets.$sheet.commands")
const route317: RouteModuleLoader = () => import("@/routes/talent.reviews.sheets.$sheet.history")
const route321: RouteModuleLoader = () => import("@/routes/talent.surveys")
const route320: RouteModuleLoader = () => import("@/routes/talent.surveys.$survey")
const route324: RouteModuleLoader = () => import("@/routes/work.plans.phases")
const route323: RouteModuleLoader = () => import("@/routes/work.plans.phases.$phase")
const route322: RouteModuleLoader = () => import("@/routes/work.plans.phases.$phase.impact")
const route326: RouteModuleLoader = () => import("@/routes/work.plans.reports")
const route325: RouteModuleLoader = () => import("@/routes/work.plans.reports.$report")
const route328: RouteModuleLoader = () => import("@/routes/work.projects")
const route327: RouteModuleLoader = () => import("@/routes/work.projects.$record")
const route331: RouteModuleLoader = () => import("@/routes/work.routines.definitions")
const route330: RouteModuleLoader = () => import("@/routes/work.routines.definitions.$slug")
const route329: RouteModuleLoader = () =>
  import("@/routes/work.routines.definitions.$slug.replacement")
const route333: RouteModuleLoader = () => import("@/routes/work.routines.runs")
const route332: RouteModuleLoader = () => import("@/routes/work.routines.runs.$run")
const route345: RouteModuleLoader = () => import("@/routes/work.tasks")
const route344: RouteModuleLoader = () => import("@/routes/work.tasks.$task")
const route334: RouteModuleLoader = () => import("@/routes/work.tasks.$task.accept")
const route335: RouteModuleLoader = () => import("@/routes/work.tasks.$task.approve")
const route336: RouteModuleLoader = () => import("@/routes/work.tasks.$task.cancel")
const route337: RouteModuleLoader = () => import("@/routes/work.tasks.$task.evidence.$attachmentId")
const route340: RouteModuleLoader = () => import("@/routes/work.tasks.$task.handovers")
const route338: RouteModuleLoader = () => import("@/routes/work.tasks.$task.handovers.accept")
const route339: RouteModuleLoader = () => import("@/routes/work.tasks.$task.handovers.decline")
const route341: RouteModuleLoader = () => import("@/routes/work.tasks.$task.history")
const route342: RouteModuleLoader = () => import("@/routes/work.tasks.$task.results")
const route343: RouteModuleLoader = () => import("@/routes/work.tasks.$task.return")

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
  ["PUT", "/company/application-requests/:applicationRequest", route83],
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
  ["GET", "/company/capabilities", route99],
  ["GET", "/company/changes", route100],
  ["GET", "/company/current-profile", route101],
  ["GET", "/company/dashboard", route103],
  ["GET", "/company/dashboard/management", route102],
  ["GET", "/company/definitions", route104],
  ["POST", "/company/definitions", route104],
  ["GET", "/company/employee-directory", route106],
  ["GET", "/company/employee-directory/:code", route105],
  ["PUT", "/company/employee-directory/:code", route105],
  ["GET", "/company/employee-lifecycle/:code/events", route107],
  ["GET", "/company/employee-lifecycle/:code/state", route108],
  ["POST", "/company/employee-registrations", route109],
  ["GET", "/company/employees", route110],
  ["POST", "/company/employees", route110],
  ["GET", "/company/employment-start-corrections", route111],
  ["POST", "/company/employment-start-corrections", route111],
  ["GET", "/company/employments", route112],
  ["POST", "/company/employments", route112],
  ["POST", "/company/external-identity-imports", route113],
  ["GET", "/company/features", route114],
  ["GET", "/company/grade-assignment-history", route115],
  ["GET", "/company/inbox/counts", route116],
  ["GET", "/company/my-direct-reports", route117],
  ["GET", "/company/my-organization-units", route118],
  ["GET", "/company/my-profile", route119],
  ["PUT", "/company/my-profile", route119],
  ["GET", "/company/my-unit-access", route120],
  ["POST", "/company/notifications", route121],
  ["GET", "/company/officers", route122],
  ["POST", "/company/officers", route122],
  ["POST", "/company/organization-changes", route123],
  ["GET", "/company/organization-profile", route124],
  ["PUT", "/company/organization-profile", route124],
  ["GET", "/company/organization-snapshots", route125],
  ["GET", "/company/organization-tree", route126],
  ["GET", "/company/organization-units", route129],
  ["POST", "/company/organization-units", route129],
  ["GET", "/company/organization-units/:code", route128],
  ["PUT", "/company/organization-units/:code", route128],
  ["DELETE", "/company/organization-units/:code", route128],
  ["GET", "/company/organization-units/:code/members", route127],
  ["GET", "/company/people", route130],
  ["POST", "/company/people", route130],
  ["GET", "/company/person-external-accounts", route131],
  ["POST", "/company/person-external-accounts", route131],
  ["POST", "/company/personal-data-erasure-requests", route133],
  ["POST", "/company/personal-data-erasure-requests/:personalDataErasureRequest/execute", route132],
  ["GET", "/company/personnel-action-events", route134],
  ["POST", "/company/personnel-action-executions", route135],
  ["GET", "/company/personnel-action-requests", route136],
  ["POST", "/company/personnel-action-requests", route136],
  ["GET", "/company/personnel-actions", route137],
  ["GET", "/company/personnel-annotations", route138],
  ["GET", "/company/profile", route139],
  ["POST", "/company/profile", route139],
  ["GET", "/company/reporting-lines/:employeeCode", route140],
  ["GET", "/company/resource-history/:type/:resource", route141],
  ["GET", "/company/unit-roles", route142],
  ["GET", "/company/units", route147],
  ["POST", "/company/units", route147],
  ["GET", "/company/units/:unit", route146],
  ["PUT", "/company/units/:unit", route146],
  ["PUT", "/company/units/:unit/members/:account", route143],
  ["DELETE", "/company/units/:unit/members/:account", route143],
  ["PUT", "/company/units/:unit/privacy", route144],
  ["PUT", "/company/units/:unit/roles/:role", route145],
  ["DELETE", "/company/units/:unit/roles/:role", route145],
  ["GET", "/compliance/incident-deadlines", route148],
  ["GET", "/compliance/incidents", route154],
  ["POST", "/compliance/incidents", route154],
  ["GET", "/compliance/incidents/:incident", route153],
  ["GET", "/compliance/incidents/:incident/entries", route149],
  ["POST", "/compliance/incidents/:incident/entries", route149],
  ["POST", "/compliance/incidents/:incident/judgments", route150],
  ["POST", "/compliance/incidents/:incident/reminders", route151],
  ["POST", "/compliance/incidents/:incident/reports", route152],
  ["GET", "/compliance/privacy-notices", route155],
  ["POST", "/compliance/privacy-notices", route155],
  ["GET", "/compliance/privacy-provisions", route156],
  ["POST", "/compliance/privacy-provisions", route156],
  ["GET", "/compliance/privacy-requests", route161],
  ["POST", "/compliance/privacy-requests", route161],
  ["GET", "/compliance/privacy-requests/:privacyRequest/actions", route157],
  ["POST", "/compliance/privacy-requests/:privacyRequest/actions", route157],
  ["POST", "/compliance/privacy-requests/:privacyRequest/disclosures", route158],
  ["POST", "/compliance/privacy-requests/:privacyRequest/erasures", route159],
  ["GET", "/compliance/privacy-requests/:privacyRequest/verifications", route160],
  ["POST", "/compliance/privacy-requests/:privacyRequest/verifications", route160],
  ["GET", "/compliance/whistleblowing-access-events", route162],
  ["GET", "/compliance/whistleblowing-designations", route163],
  ["POST", "/compliance/whistleblowing-designations", route163],
  ["POST", "/compliance/whistleblowing-entries", route164],
  ["GET", "/compliance/whistleblowing-exclusions", route165],
  ["POST", "/compliance/whistleblowing-exclusions", route165],
  ["POST", "/compliance/whistleblowing-follow-ups", route166],
  ["GET", "/compliance/whistleblowing-handlers", route167],
  ["GET", "/compliance/whistleblowing-notices", route168],
  ["POST", "/compliance/whistleblowing-notices", route168],
  ["GET", "/compliance/whistleblowing-report-contents", route169],
  ["POST", "/compliance/whistleblowing-report-revisions", route170],
  ["GET", "/compliance/whistleblowing-reports", route171],
  ["POST", "/compliance/whistleblowing-submissions", route172],
  ["GET", "/compliance/whistleblowing-summaries", route173],
  ["GET", "/external/affiliations", route179],
  ["POST", "/external/affiliations", route179],
  ["DELETE", "/external/affiliations/:affiliation", route178],
  ["GET", "/external/affiliations/:affiliation/notes", route175],
  ["POST", "/external/affiliations/:affiliation/notes", route175],
  ["DELETE", "/external/affiliations/:affiliation/notes/:note", route174],
  ["GET", "/external/affiliations/:affiliation/roles", route177],
  ["POST", "/external/affiliations/:affiliation/roles", route177],
  ["DELETE", "/external/affiliations/:affiliation/roles/:role", route176],
  ["GET", "/external/bank-accounts", route181],
  ["POST", "/external/bank-accounts", route181],
  ["DELETE", "/external/bank-accounts/:bankAccount", route180],
  ["GET", "/external/contacts", route183],
  ["POST", "/external/contacts", route183],
  ["DELETE", "/external/contacts/:contact", route182],
  ["GET", "/external/counterparties", route185],
  ["POST", "/external/counterparties", route185],
  ["DELETE", "/external/counterparties/:counterparty", route184],
  ["GET", "/external/credit-limits", route187],
  ["POST", "/external/credit-limits", route187],
  ["GET", "/external/credit-limits/effective", route186],
  ["GET", "/external/organizations", route197],
  ["POST", "/external/organizations", route197],
  ["POST", "/external/organizations/registrations", route194],
  ["GET", "/external/organizations/relations", route196],
  ["POST", "/external/organizations/relations", route196],
  ["DELETE", "/external/organizations/relations/:relation", route195],
  ["DELETE", "/external/organizations/:organization", route193],
  ["GET", "/external/organizations/:organization/chart", route188],
  ["GET", "/external/organizations/:organization/departments", route190],
  ["POST", "/external/organizations/:organization/departments", route190],
  ["DELETE", "/external/organizations/:organization/departments/:department", route189],
  ["GET", "/external/organizations/:organization/notes", route192],
  ["POST", "/external/organizations/:organization/notes", route192],
  ["DELETE", "/external/organizations/:organization/notes/:note", route191],
  ["GET", "/external/people", route202],
  ["POST", "/external/people", route202],
  ["POST", "/external/people/registrations", route201],
  ["DELETE", "/external/people/:person", route200],
  ["GET", "/external/people/:person/notes", route199],
  ["POST", "/external/people/:person/notes", route199],
  ["DELETE", "/external/people/:person/notes/:note", route198],
  ["GET", "/external/screenings", route204],
  ["POST", "/external/screenings", route204],
  ["DELETE", "/external/screenings/:screening", route203],
  ["GET", "/goal/objectives", route210],
  ["POST", "/goal/objectives", route210],
  ["GET", "/goal/objectives/indicators", route207],
  ["POST", "/goal/objectives/indicators", route207],
  ["DELETE", "/goal/objectives/indicators/:indicator", route206],
  ["GET", "/goal/objectives/measurements", route209],
  ["POST", "/goal/objectives/measurements", route209],
  ["DELETE", "/goal/objectives/measurements/:measurement", route208],
  ["DELETE", "/goal/objectives/:objective", route205],
  ["GET", "/governance/meetings", route215],
  ["POST", "/governance/meetings", route215],
  ["GET", "/governance/meetings/:meeting", route214],
  ["POST", "/governance/meetings/:meeting/minutes", route211],
  ["POST", "/governance/meetings/:meeting/resolutions", route212],
  ["POST", "/governance/meetings/:meeting/signatures", route213],
  ["GET", "/governance/regulations", route220],
  ["POST", "/governance/regulations", route220],
  ["GET", "/governance/regulations/effective", route219],
  ["GET", "/governance/regulations/:regulation/acknowledgments", route216],
  ["POST", "/governance/regulations/:regulation/acknowledgments", route216],
  ["GET", "/governance/regulations/:regulation/events", route217],
  ["POST", "/governance/regulations/:regulation/events", route217],
  [
    "GET",
    "/governance/regulations/:regulation/revisions/:revision/documents/:attachmentId",
    route218,
  ],
  ["GET", "/governance/resolution-articles", route221],
  ["POST", "/governance/resolution-articles", route221],
  ["GET", "/governance/resolution-inspections", route222],
  ["POST", "/governance/resolution-inspections", route222],
  ["GET", "/governance/shareholder-classes", route223],
  ["POST", "/governance/shareholder-classes", route223],
  ["GET", "/governance/shareholder-inspections", route224],
  ["POST", "/governance/shareholder-inspections", route224],
  ["GET", "/governance/shareholder-movements", route225],
  ["POST", "/governance/shareholder-movements", route225],
  ["GET", "/governance/shareholder-register", route226],
  ["GET", "/governance/shareholders", route229],
  ["POST", "/governance/shareholders", route229],
  ["GET", "/governance/shareholders/:shareholder", route228],
  ["POST", "/governance/shareholders/:shareholder/links", route227],
  ["GET", "/governance/written-resolutions", route232],
  ["POST", "/governance/written-resolutions", route232],
  ["GET", "/governance/written-resolutions/:writtenResolution", route231],
  ["POST", "/governance/written-resolutions/:writtenResolution/consents", route230],
  ["GET", "/knowledge/announcements", route236],
  ["POST", "/knowledge/announcements", route236],
  ["DELETE", "/knowledge/announcements/:announcement", route235],
  ["GET", "/knowledge/announcements/:announcement/acknowledgments", route233],
  ["POST", "/knowledge/announcements/:announcement/acknowledgments", route233],
  ["POST", "/knowledge/announcements/:announcement/reminders", route234],
  ["GET", "/knowledge/documents", route238],
  ["POST", "/knowledge/documents", route238],
  ["DELETE", "/knowledge/documents/:document", route237],
  ["GET", "/marketing/campaigns", route244],
  ["POST", "/marketing/campaigns", route244],
  ["GET", "/marketing/campaigns/members", route242],
  ["POST", "/marketing/campaigns/members", route242],
  ["POST", "/marketing/campaigns/members/additions", route241],
  ["GET", "/marketing/campaigns/summaries", route243],
  ["DELETE", "/marketing/campaigns/:campaign", route240],
  ["DELETE", "/marketing/campaigns/:campaign/members/:type/:record", route239],
  ["GET", "/marketing/leads", route247],
  ["POST", "/marketing/leads", route247],
  ["DELETE", "/marketing/leads/:lead", route246],
  ["POST", "/marketing/leads/:lead/conversion", route245],
  ["GET", "/safety/accidents", route249],
  ["POST", "/safety/accidents", route249],
  ["GET", "/safety/accidents/reports", route248],
  ["POST", "/safety/accidents/reports", route248],
  ["GET", "/safety/committees", route251],
  ["POST", "/safety/committees", route251],
  ["GET", "/safety/committees/meetings", route250],
  ["POST", "/safety/committees/meetings", route250],
  ["GET", "/safety/driving/alcohol-checks", route252],
  ["POST", "/safety/driving/alcohol-checks", route252],
  ["GET", "/safety/driving/detectors", route253],
  ["POST", "/safety/driving/detectors", route253],
  ["GET", "/safety/driving/logs", route254],
  ["POST", "/safety/driving/logs", route254],
  ["GET", "/safety/driving/maintenances", route255],
  ["POST", "/safety/driving/maintenances", route255],
  ["GET", "/safety/driving/managers", route256],
  ["POST", "/safety/driving/managers", route256],
  ["GET", "/safety/health/access-events", route257],
  ["GET", "/safety/health/designations", route258],
  ["POST", "/safety/health/designations", route258],
  ["GET", "/safety/health/records", route260],
  ["POST", "/safety/health/records", route260],
  ["GET", "/safety/health/records/:record", route259],
  ["GET", "/support/inquiries", route266],
  ["POST", "/support/inquiries", route266],
  ["GET", "/support/inquiries/disclosure", route265],
  ["GET", "/support/inquiries/:inquiry/entries", route261],
  ["POST", "/support/inquiries/:inquiry/entries", route261],
  ["POST", "/support/inquiries/:inquiry/erasure", route262],
  ["GET", "/support/inquiries/:inquiry/harassment", route263],
  ["POST", "/support/inquiries/:inquiry/harassment", route263],
  ["GET", "/support/inquiries/:inquiry/links", route264],
  ["POST", "/support/inquiries/:inquiry/links", route264],
  ["GET", "/system/accounts", route274],
  ["POST", "/system/accounts", route274],
  ["GET", "/system/accounts/:accountId", route273],
  ["PATCH", "/system/accounts/:accountId", route273],
  ["GET", "/system/accounts/:accountId/identities", route268],
  ["POST", "/system/accounts/:accountId/identities", route268],
  ["GET", "/system/accounts/:accountId/identities/:identityId", route267],
  ["DELETE", "/system/accounts/:accountId/identities/:identityId", route267],
  ["POST", "/system/accounts/:accountId/passkey-enrollments", route269],
  ["PATCH", "/system/accounts/:accountId/password-credentials", route270],
  ["GET", "/system/accounts/:accountId/role-bindings", route272],
  ["POST", "/system/accounts/:accountId/role-bindings", route272],
  ["DELETE", "/system/accounts/:accountId/role-bindings/:bindingId", route271],
  ["POST", "/system/attachments", route279],
  ["POST", "/system/attachments/purge-unlinked", route278],
  ["GET", "/system/attachments/:attachmentId", route277],
  ["GET", "/system/attachments/:attachmentId/preservations", route276],
  ["POST", "/system/attachments/:attachmentId/preservations", route276],
  ["POST", "/system/attachments/:attachmentId/preservations/:preservationId/release", route275],
  ["GET", "/system/audit-disclosure-policies", route280],
  ["POST", "/system/audit-disclosure-policies", route280],
  ["GET", "/system/audit-events", route282],
  ["GET", "/system/audit-events/:eventId", route281],
  ["POST", "/system/auth/password/reset", route283],
  ["PATCH", "/system/auth/password/reset", route283],
  ["GET", "/system/batch-jobs", route284],
  ["POST", "/system/bootstrap", route285],
  ["GET", "/system/connectors", route287],
  ["POST", "/system/connectors", route287],
  ["PATCH", "/system/connectors/:connectorId", route286],
  ["GET", "/system/health", route288],
  ["POST", "/system/machine-sessions", route289],
  ["GET", "/system/notifications", route291],
  ["POST", "/system/notifications", route291],
  ["PATCH", "/system/notifications", route291],
  ["GET", "/system/notifications/unread-count", route292],
  ["GET", "/system/notifications/:notification", route290],
  ["PATCH", "/system/notifications/:notification", route290],
  ["DELETE", "/system/notifications/:notification", route290],
  ["POST", "/system/passkey-recoveries", route293],
  ["GET", "/system/permission-definitions", route294],
  ["GET", "/system/principals", route298],
  ["POST", "/system/principals", route298],
  ["GET", "/system/principals/:principalId", route297],
  ["PATCH", "/system/principals/:principalId", route297],
  ["GET", "/system/principals/:principalId/machine-credentials", route296],
  ["POST", "/system/principals/:principalId/machine-credentials", route296],
  ["DELETE", "/system/principals/:principalId/machine-credentials/:credentialId", route295],
  ["GET", "/system/proposals/:number/versions/:version", route299],
  ["GET", "/system/roles", route301],
  ["POST", "/system/roles", route301],
  ["GET", "/system/roles/:roleId", route300],
  ["PATCH", "/system/roles/:roleId", route300],
  ["DELETE", "/system/roles/:roleId", route300],
  ["POST", "/system/step-up-grants", route302],
  ["GET", "/talent/development", route304],
  ["POST", "/talent/development", route304],
  ["DELETE", "/talent/development/:development", route303],
  ["GET", "/talent/meetings", route306],
  ["POST", "/talent/meetings", route306],
  ["DELETE", "/talent/meetings/:meeting", route305],
  ["GET", "/talent/recognition", route308],
  ["POST", "/talent/recognition", route308],
  ["DELETE", "/talent/recognition/:recognition", route307],
  ["GET", "/talent/recruitments/applications", route309],
  ["POST", "/talent/recruitments/applications", route309],
  ["GET", "/talent/recruitments/erasures", route310],
  ["POST", "/talent/recruitments/erasures", route310],
  ["GET", "/talent/recruitments/postings", route311],
  ["POST", "/talent/recruitments/postings", route311],
  ["GET", "/talent/responses", route313],
  ["POST", "/talent/responses", route313],
  ["DELETE", "/talent/responses/:response", route312],
  ["GET", "/talent/reviews/cycles", route315],
  ["POST", "/talent/reviews/cycles", route315],
  ["GET", "/talent/reviews/cycles/:cycle", route314],
  ["GET", "/talent/reviews/sheets", route319],
  ["POST", "/talent/reviews/sheets", route319],
  ["GET", "/talent/reviews/sheets/:sheet", route318],
  ["POST", "/talent/reviews/sheets/:sheet/commands", route316],
  ["GET", "/talent/reviews/sheets/:sheet/history", route317],
  ["GET", "/talent/surveys", route321],
  ["POST", "/talent/surveys", route321],
  ["DELETE", "/talent/surveys/:survey", route320],
  ["GET", "/work/plans/phases", route324],
  ["POST", "/work/plans/phases", route324],
  ["DELETE", "/work/plans/phases/:phase", route323],
  ["GET", "/work/plans/phases/:phase/impact", route322],
  ["GET", "/work/plans/reports", route326],
  ["POST", "/work/plans/reports", route326],
  ["DELETE", "/work/plans/reports/:report", route325],
  ["GET", "/work/projects", route328],
  ["POST", "/work/projects", route328],
  ["DELETE", "/work/projects/:record", route327],
  ["GET", "/work/routines/definitions", route331],
  ["POST", "/work/routines/definitions", route331],
  ["DELETE", "/work/routines/definitions/:slug", route330],
  ["POST", "/work/routines/definitions/:slug/replacement", route329],
  ["GET", "/work/routines/runs", route333],
  ["POST", "/work/routines/runs", route333],
  ["DELETE", "/work/routines/runs/:run", route332],
  ["GET", "/work/tasks", route345],
  ["POST", "/work/tasks", route345],
  ["GET", "/work/tasks/:task", route344],
  ["DELETE", "/work/tasks/:task", route344],
  ["POST", "/work/tasks/:task/accept", route334],
  ["POST", "/work/tasks/:task/approve", route335],
  ["POST", "/work/tasks/:task/cancel", route336],
  ["GET", "/work/tasks/:task/evidence/:attachmentId", route337],
  ["POST", "/work/tasks/:task/handovers", route340],
  ["POST", "/work/tasks/:task/handovers/accept", route338],
  ["POST", "/work/tasks/:task/handovers/decline", route339],
  ["GET", "/work/tasks/:task/history", route341],
  ["POST", "/work/tasks/:task/results", route342],
  ["POST", "/work/tasks/:task/return", route343],
]

export function createRuntimeApp() {
  const app = createAppBase()
  for (const [method, path, load] of ROUTES) {
    app.on(method, path, lazyRouteHandlers(load, method, path))
  }
  return app
}
