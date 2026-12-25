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
const route20: RouteModuleLoader = () => import("@/routes/accounting.revenue-schedules")
const route19: RouteModuleLoader = () => import("@/routes/accounting.revenue-schedules.totals")
const route21: RouteModuleLoader = () => import("@/routes/accounting.taxes.calculations")
const route22: RouteModuleLoader = () => import("@/routes/accounting.taxes.deductions")
const route23: RouteModuleLoader = () => import("@/routes/accounting.taxes.profiles")
const route24: RouteModuleLoader = () => import("@/routes/accounting.taxes.rules")
const route29: RouteModuleLoader = () => import("@/routes/app.collections")
const route25: RouteModuleLoader = () => import("@/routes/app.collections.exceptions")
const route26: RouteModuleLoader = () => import("@/routes/app.collections.grants")
const route27: RouteModuleLoader = () => import("@/routes/app.collections.inspect")
const route28: RouteModuleLoader = () => import("@/routes/app.collections.search")
const route31: RouteModuleLoader = () => import("@/routes/asset.bookings")
const route30: RouteModuleLoader = () => import("@/routes/asset.bookings.$booking")
const route33: RouteModuleLoader = () => import("@/routes/asset.equipment")
const route32: RouteModuleLoader = () => import("@/routes/asset.equipment.$equipment")
const route37: RouteModuleLoader = () => import("@/routes/asset.licenses")
const route34: RouteModuleLoader = () => import("@/routes/asset.licenses.$license")
const route36: RouteModuleLoader = () => import("@/routes/asset.licenses.assignments")
const route35: RouteModuleLoader = () => import("@/routes/asset.licenses.assignments.$assignment")
const route39: RouteModuleLoader = () => import("@/routes/asset.vehicles")
const route38: RouteModuleLoader = () => import("@/routes/asset.vehicles.$vehicle")
const route40: RouteModuleLoader = () => import("@/routes/attendance.leave")
const route41: RouteModuleLoader = () => import("@/routes/attendance.schedules")
const route42: RouteModuleLoader = () => import("@/routes/attendance.shifts")
const route44: RouteModuleLoader = () => import("@/routes/catalog.offerings")
const route43: RouteModuleLoader = () => import("@/routes/catalog.offerings.$offering")
const route46: RouteModuleLoader = () => import("@/routes/catalog.price-lists")
const route45: RouteModuleLoader = () => import("@/routes/catalog.price-lists.$priceList")
const route50: RouteModuleLoader = () => import("@/routes/commerce.activities")
const route47: RouteModuleLoader = () => import("@/routes/commerce.activities.$activity")
const route48: RouteModuleLoader = () => import("@/routes/commerce.activities.counts")
const route49: RouteModuleLoader = () => import("@/routes/commerce.activities.summaries")
const route52: RouteModuleLoader = () => import("@/routes/commerce.contracts")
const route51: RouteModuleLoader = () =>
  import("@/routes/commerce.contracts.$contract.revisions.$revision.documents.$attachmentId")
const route54: RouteModuleLoader = () => import("@/routes/commerce.inventory.items")
const route53: RouteModuleLoader = () => import("@/routes/commerce.inventory.items.$item")
const route56: RouteModuleLoader = () => import("@/routes/commerce.inventory.locations")
const route55: RouteModuleLoader = () => import("@/routes/commerce.inventory.locations.$location")
const route57: RouteModuleLoader = () => import("@/routes/commerce.inventory.movements")
const route58: RouteModuleLoader = () => import("@/routes/commerce.inventory.on-hand")
const route59: RouteModuleLoader = () => import("@/routes/commerce.inventory.stocktakes")
const route60: RouteModuleLoader = () => import("@/routes/commerce.inventory.valuation")
const route64: RouteModuleLoader = () => import("@/routes/commerce.opportunities")
const route61: RouteModuleLoader = () => import("@/routes/commerce.opportunities.$opportunity")
const route63: RouteModuleLoader = () => import("@/routes/commerce.opportunities.stages")
const route62: RouteModuleLoader = () => import("@/routes/commerce.opportunities.stages.$stage")
const route65: RouteModuleLoader = () => import("@/routes/commerce.orders")
const route66: RouteModuleLoader = () => import("@/routes/commerce.purchases")
const route67: RouteModuleLoader = () => import("@/routes/commerce.quotations")
const route69: RouteModuleLoader = () => import("@/routes/commerce.signatures")
const route68: RouteModuleLoader = () =>
  import("@/routes/commerce.signatures.$signature.revisions.$revision.documents.$attachmentId")
const route74: RouteModuleLoader = () => import("@/routes/commerce.targets")
const route71: RouteModuleLoader = () => import("@/routes/commerce.targets.$target")
const route70: RouteModuleLoader = () => import("@/routes/commerce.targets.$target.outlook")
const route73: RouteModuleLoader = () => import("@/routes/commerce.targets.snapshots")
const route72: RouteModuleLoader = () => import("@/routes/commerce.targets.snapshots.$snapshot")
const route75: RouteModuleLoader = () => import("@/routes/company.account-directory")
const route76: RouteModuleLoader = () => import("@/routes/company.account-employee-links")
const route85: RouteModuleLoader = () => import("@/routes/company.application-requests")
const route81: RouteModuleLoader = () =>
  import("@/routes/company.application-requests.$applicationRequest")
const route77: RouteModuleLoader = () =>
  import("@/routes/company.application-requests.$applicationRequest.approve")
const route78: RouteModuleLoader = () =>
  import("@/routes/company.application-requests.$applicationRequest.reassign-workflow-step")
const route79: RouteModuleLoader = () =>
  import("@/routes/company.application-requests.$applicationRequest.reject")
const route80: RouteModuleLoader = () =>
  import("@/routes/company.application-requests.$applicationRequest.resubmit")
const route82: RouteModuleLoader = () => import("@/routes/company.application-requests.admin")
const route83: RouteModuleLoader = () => import("@/routes/company.application-requests.inbox")
const route84: RouteModuleLoader = () => import("@/routes/company.application-requests.me")
const route86: RouteModuleLoader = () =>
  import("@/routes/company.application-requests.workflow-repairs")
const route89: RouteModuleLoader = () => import("@/routes/company.application-templates")
const route87: RouteModuleLoader = () => import("@/routes/company.application-templates.$code")
const route88: RouteModuleLoader = () =>
  import("@/routes/company.application-templates.$code.workflow")
const route91: RouteModuleLoader = () => import("@/routes/company.approval-delegations")
const route90: RouteModuleLoader = () =>
  import("@/routes/company.approval-delegations.$approvalDelegation")
const route92: RouteModuleLoader = () => import("@/routes/company.audit-event-exports")
const route94: RouteModuleLoader = () => import("@/routes/company.audit-events")
const route93: RouteModuleLoader = () => import("@/routes/company.audit-events.$eventId")
const route95: RouteModuleLoader = () => import("@/routes/company.authority-resolutions")
const route96: RouteModuleLoader = () => import("@/routes/company.bootstrap")
const route97: RouteModuleLoader = () => import("@/routes/company.capabilities")
const route98: RouteModuleLoader = () => import("@/routes/company.changes")
const route99: RouteModuleLoader = () => import("@/routes/company.current-profile")
const route101: RouteModuleLoader = () => import("@/routes/company.dashboard")
const route100: RouteModuleLoader = () => import("@/routes/company.dashboard.management")
const route102: RouteModuleLoader = () => import("@/routes/company.definitions")
const route104: RouteModuleLoader = () => import("@/routes/company.employee-directory")
const route103: RouteModuleLoader = () => import("@/routes/company.employee-directory.$code")
const route105: RouteModuleLoader = () => import("@/routes/company.employee-lifecycle.$code.events")
const route106: RouteModuleLoader = () => import("@/routes/company.employee-lifecycle.$code.state")
const route107: RouteModuleLoader = () => import("@/routes/company.employee-registrations")
const route108: RouteModuleLoader = () => import("@/routes/company.employees")
const route109: RouteModuleLoader = () => import("@/routes/company.employment-start-corrections")
const route110: RouteModuleLoader = () => import("@/routes/company.employments")
const route111: RouteModuleLoader = () => import("@/routes/company.external-identity-imports")
const route112: RouteModuleLoader = () => import("@/routes/company.features")
const route113: RouteModuleLoader = () => import("@/routes/company.grade-assignment-history")
const route114: RouteModuleLoader = () => import("@/routes/company.inbox.counts")
const route115: RouteModuleLoader = () => import("@/routes/company.my-direct-reports")
const route116: RouteModuleLoader = () => import("@/routes/company.my-organization-units")
const route117: RouteModuleLoader = () => import("@/routes/company.my-profile")
const route118: RouteModuleLoader = () => import("@/routes/company.my-unit-access")
const route119: RouteModuleLoader = () => import("@/routes/company.notifications")
const route120: RouteModuleLoader = () => import("@/routes/company.officers")
const route121: RouteModuleLoader = () => import("@/routes/company.organization-changes")
const route122: RouteModuleLoader = () => import("@/routes/company.organization-profile")
const route123: RouteModuleLoader = () => import("@/routes/company.organization-snapshots")
const route124: RouteModuleLoader = () => import("@/routes/company.organization-tree")
const route127: RouteModuleLoader = () => import("@/routes/company.organization-units")
const route126: RouteModuleLoader = () => import("@/routes/company.organization-units.$code")
const route125: RouteModuleLoader = () =>
  import("@/routes/company.organization-units.$code.members")
const route128: RouteModuleLoader = () => import("@/routes/company.people")
const route129: RouteModuleLoader = () => import("@/routes/company.person-external-accounts")
const route131: RouteModuleLoader = () => import("@/routes/company.personal-data-erasure-requests")
const route130: RouteModuleLoader = () =>
  import("@/routes/company.personal-data-erasure-requests.$personalDataErasureRequest.execute")
const route132: RouteModuleLoader = () => import("@/routes/company.personnel-action-events")
const route133: RouteModuleLoader = () => import("@/routes/company.personnel-action-executions")
const route134: RouteModuleLoader = () => import("@/routes/company.personnel-action-requests")
const route135: RouteModuleLoader = () => import("@/routes/company.personnel-actions")
const route136: RouteModuleLoader = () => import("@/routes/company.personnel-annotations")
const route137: RouteModuleLoader = () => import("@/routes/company.profile")
const route138: RouteModuleLoader = () => import("@/routes/company.reporting-lines.$employeeCode")
const route139: RouteModuleLoader = () =>
  import("@/routes/company.resource-history.$type.$resource")
const route140: RouteModuleLoader = () => import("@/routes/company.unit-roles")
const route145: RouteModuleLoader = () => import("@/routes/company.units")
const route144: RouteModuleLoader = () => import("@/routes/company.units.$unit")
const route141: RouteModuleLoader = () => import("@/routes/company.units.$unit.members.$account")
const route142: RouteModuleLoader = () => import("@/routes/company.units.$unit.privacy")
const route143: RouteModuleLoader = () => import("@/routes/company.units.$unit.roles.$role")
const route146: RouteModuleLoader = () => import("@/routes/compliance.incident-deadlines")
const route152: RouteModuleLoader = () => import("@/routes/compliance.incidents")
const route151: RouteModuleLoader = () => import("@/routes/compliance.incidents.$incident")
const route147: RouteModuleLoader = () => import("@/routes/compliance.incidents.$incident.entries")
const route148: RouteModuleLoader = () =>
  import("@/routes/compliance.incidents.$incident.judgments")
const route149: RouteModuleLoader = () =>
  import("@/routes/compliance.incidents.$incident.reminders")
const route150: RouteModuleLoader = () => import("@/routes/compliance.incidents.$incident.reports")
const route153: RouteModuleLoader = () => import("@/routes/compliance.privacy-notices")
const route154: RouteModuleLoader = () => import("@/routes/compliance.privacy-provisions")
const route159: RouteModuleLoader = () => import("@/routes/compliance.privacy-requests")
const route155: RouteModuleLoader = () =>
  import("@/routes/compliance.privacy-requests.$privacyRequest.actions")
const route156: RouteModuleLoader = () =>
  import("@/routes/compliance.privacy-requests.$privacyRequest.disclosures")
const route157: RouteModuleLoader = () =>
  import("@/routes/compliance.privacy-requests.$privacyRequest.erasures")
const route158: RouteModuleLoader = () =>
  import("@/routes/compliance.privacy-requests.$privacyRequest.verifications")
const route160: RouteModuleLoader = () => import("@/routes/compliance.whistleblowing-access-events")
const route161: RouteModuleLoader = () => import("@/routes/compliance.whistleblowing-designations")
const route162: RouteModuleLoader = () => import("@/routes/compliance.whistleblowing-entries")
const route163: RouteModuleLoader = () => import("@/routes/compliance.whistleblowing-exclusions")
const route164: RouteModuleLoader = () => import("@/routes/compliance.whistleblowing-follow-ups")
const route165: RouteModuleLoader = () => import("@/routes/compliance.whistleblowing-handlers")
const route166: RouteModuleLoader = () => import("@/routes/compliance.whistleblowing-notices")
const route167: RouteModuleLoader = () =>
  import("@/routes/compliance.whistleblowing-report-contents")
const route168: RouteModuleLoader = () =>
  import("@/routes/compliance.whistleblowing-report-revisions")
const route169: RouteModuleLoader = () => import("@/routes/compliance.whistleblowing-reports")
const route170: RouteModuleLoader = () => import("@/routes/compliance.whistleblowing-submissions")
const route171: RouteModuleLoader = () => import("@/routes/compliance.whistleblowing-summaries")
const route177: RouteModuleLoader = () => import("@/routes/external.affiliations")
const route176: RouteModuleLoader = () => import("@/routes/external.affiliations.$affiliation")
const route173: RouteModuleLoader = () =>
  import("@/routes/external.affiliations.$affiliation.notes")
const route172: RouteModuleLoader = () =>
  import("@/routes/external.affiliations.$affiliation.notes.$note")
const route175: RouteModuleLoader = () =>
  import("@/routes/external.affiliations.$affiliation.roles")
const route174: RouteModuleLoader = () =>
  import("@/routes/external.affiliations.$affiliation.roles.$role")
const route179: RouteModuleLoader = () => import("@/routes/external.bank-accounts")
const route178: RouteModuleLoader = () => import("@/routes/external.bank-accounts.$bankAccount")
const route181: RouteModuleLoader = () => import("@/routes/external.contacts")
const route180: RouteModuleLoader = () => import("@/routes/external.contacts.$contact")
const route183: RouteModuleLoader = () => import("@/routes/external.counterparties")
const route182: RouteModuleLoader = () => import("@/routes/external.counterparties.$counterparty")
const route185: RouteModuleLoader = () => import("@/routes/external.credit-limits")
const route184: RouteModuleLoader = () => import("@/routes/external.credit-limits.effective")
const route193: RouteModuleLoader = () => import("@/routes/external.organizations")
const route191: RouteModuleLoader = () => import("@/routes/external.organizations.$organization")
const route186: RouteModuleLoader = () =>
  import("@/routes/external.organizations.$organization.chart")
const route188: RouteModuleLoader = () =>
  import("@/routes/external.organizations.$organization.departments")
const route187: RouteModuleLoader = () =>
  import("@/routes/external.organizations.$organization.departments.$department")
const route190: RouteModuleLoader = () =>
  import("@/routes/external.organizations.$organization.notes")
const route189: RouteModuleLoader = () =>
  import("@/routes/external.organizations.$organization.notes.$note")
const route192: RouteModuleLoader = () => import("@/routes/external.organizations.registrations")
const route198: RouteModuleLoader = () => import("@/routes/external.people")
const route196: RouteModuleLoader = () => import("@/routes/external.people.$person")
const route195: RouteModuleLoader = () => import("@/routes/external.people.$person.notes")
const route194: RouteModuleLoader = () => import("@/routes/external.people.$person.notes.$note")
const route197: RouteModuleLoader = () => import("@/routes/external.people.registrations")
const route200: RouteModuleLoader = () => import("@/routes/external.screenings")
const route199: RouteModuleLoader = () => import("@/routes/external.screenings.$screening")
const route206: RouteModuleLoader = () => import("@/routes/goal.objectives")
const route201: RouteModuleLoader = () => import("@/routes/goal.objectives.$objective")
const route203: RouteModuleLoader = () => import("@/routes/goal.objectives.indicators")
const route202: RouteModuleLoader = () => import("@/routes/goal.objectives.indicators.$indicator")
const route205: RouteModuleLoader = () => import("@/routes/goal.objectives.measurements")
const route204: RouteModuleLoader = () =>
  import("@/routes/goal.objectives.measurements.$measurement")
const route211: RouteModuleLoader = () => import("@/routes/governance.meetings")
const route210: RouteModuleLoader = () => import("@/routes/governance.meetings.$meeting")
const route207: RouteModuleLoader = () => import("@/routes/governance.meetings.$meeting.minutes")
const route208: RouteModuleLoader = () =>
  import("@/routes/governance.meetings.$meeting.resolutions")
const route209: RouteModuleLoader = () => import("@/routes/governance.meetings.$meeting.signatures")
const route216: RouteModuleLoader = () => import("@/routes/governance.regulations")
const route212: RouteModuleLoader = () =>
  import("@/routes/governance.regulations.$regulation.acknowledgments")
const route213: RouteModuleLoader = () =>
  import("@/routes/governance.regulations.$regulation.events")
const route214: RouteModuleLoader = () =>
  import("@/routes/governance.regulations.$regulation.revisions.$revision.documents.$attachmentId")
const route215: RouteModuleLoader = () => import("@/routes/governance.regulations.effective")
const route217: RouteModuleLoader = () => import("@/routes/governance.resolution-articles")
const route218: RouteModuleLoader = () => import("@/routes/governance.resolution-inspections")
const route219: RouteModuleLoader = () => import("@/routes/governance.shareholder-classes")
const route220: RouteModuleLoader = () => import("@/routes/governance.shareholder-inspections")
const route221: RouteModuleLoader = () => import("@/routes/governance.shareholder-movements")
const route222: RouteModuleLoader = () => import("@/routes/governance.shareholder-register")
const route225: RouteModuleLoader = () => import("@/routes/governance.shareholders")
const route224: RouteModuleLoader = () => import("@/routes/governance.shareholders.$shareholder")
const route223: RouteModuleLoader = () =>
  import("@/routes/governance.shareholders.$shareholder.links")
const route228: RouteModuleLoader = () => import("@/routes/governance.written-resolutions")
const route227: RouteModuleLoader = () =>
  import("@/routes/governance.written-resolutions.$writtenResolution")
const route226: RouteModuleLoader = () =>
  import("@/routes/governance.written-resolutions.$writtenResolution.consents")
const route232: RouteModuleLoader = () => import("@/routes/knowledge.announcements")
const route231: RouteModuleLoader = () => import("@/routes/knowledge.announcements.$announcement")
const route229: RouteModuleLoader = () =>
  import("@/routes/knowledge.announcements.$announcement.acknowledgments")
const route230: RouteModuleLoader = () =>
  import("@/routes/knowledge.announcements.$announcement.reminders")
const route234: RouteModuleLoader = () => import("@/routes/knowledge.documents")
const route233: RouteModuleLoader = () => import("@/routes/knowledge.documents.$document")
const route240: RouteModuleLoader = () => import("@/routes/marketing.campaigns")
const route236: RouteModuleLoader = () => import("@/routes/marketing.campaigns.$campaign")
const route235: RouteModuleLoader = () =>
  import("@/routes/marketing.campaigns.$campaign.members.$type.$record")
const route238: RouteModuleLoader = () => import("@/routes/marketing.campaigns.members")
const route237: RouteModuleLoader = () => import("@/routes/marketing.campaigns.members.additions")
const route239: RouteModuleLoader = () => import("@/routes/marketing.campaigns.summaries")
const route242: RouteModuleLoader = () => import("@/routes/marketing.leads")
const route241: RouteModuleLoader = () => import("@/routes/marketing.leads.$lead")
const route244: RouteModuleLoader = () => import("@/routes/safety.accidents")
const route243: RouteModuleLoader = () => import("@/routes/safety.accidents.reports")
const route246: RouteModuleLoader = () => import("@/routes/safety.committees")
const route245: RouteModuleLoader = () => import("@/routes/safety.committees.meetings")
const route247: RouteModuleLoader = () => import("@/routes/safety.driving.alcohol-checks")
const route248: RouteModuleLoader = () => import("@/routes/safety.driving.detectors")
const route249: RouteModuleLoader = () => import("@/routes/safety.driving.logs")
const route250: RouteModuleLoader = () => import("@/routes/safety.driving.maintenances")
const route251: RouteModuleLoader = () => import("@/routes/safety.driving.managers")
const route252: RouteModuleLoader = () => import("@/routes/safety.health.access-events")
const route253: RouteModuleLoader = () => import("@/routes/safety.health.designations")
const route255: RouteModuleLoader = () => import("@/routes/safety.health.records")
const route254: RouteModuleLoader = () => import("@/routes/safety.health.records.$record")
const route261: RouteModuleLoader = () => import("@/routes/support.inquiries")
const route256: RouteModuleLoader = () => import("@/routes/support.inquiries.$inquiry.entries")
const route257: RouteModuleLoader = () => import("@/routes/support.inquiries.$inquiry.erasure")
const route258: RouteModuleLoader = () => import("@/routes/support.inquiries.$inquiry.harassment")
const route259: RouteModuleLoader = () => import("@/routes/support.inquiries.$inquiry.links")
const route260: RouteModuleLoader = () => import("@/routes/support.inquiries.disclosure")
const route269: RouteModuleLoader = () => import("@/routes/system.accounts")
const route268: RouteModuleLoader = () => import("@/routes/system.accounts.$accountId")
const route263: RouteModuleLoader = () => import("@/routes/system.accounts.$accountId.identities")
const route262: RouteModuleLoader = () =>
  import("@/routes/system.accounts.$accountId.identities.$identityId")
const route264: RouteModuleLoader = () =>
  import("@/routes/system.accounts.$accountId.passkey-enrollments")
const route265: RouteModuleLoader = () =>
  import("@/routes/system.accounts.$accountId.password-credentials")
const route267: RouteModuleLoader = () =>
  import("@/routes/system.accounts.$accountId.role-bindings")
const route266: RouteModuleLoader = () =>
  import("@/routes/system.accounts.$accountId.role-bindings.$bindingId")
const route274: RouteModuleLoader = () => import("@/routes/system.attachments")
const route272: RouteModuleLoader = () => import("@/routes/system.attachments.$attachmentId")
const route271: RouteModuleLoader = () =>
  import("@/routes/system.attachments.$attachmentId.preservations")
const route270: RouteModuleLoader = () =>
  import("@/routes/system.attachments.$attachmentId.preservations.$preservationId.release")
const route273: RouteModuleLoader = () => import("@/routes/system.attachments.purge-unlinked")
const route275: RouteModuleLoader = () => import("@/routes/system.audit-disclosure-policies")
const route277: RouteModuleLoader = () => import("@/routes/system.audit-events")
const route276: RouteModuleLoader = () => import("@/routes/system.audit-events.$eventId")
const route278: RouteModuleLoader = () => import("@/routes/system.auth.password.reset")
const route279: RouteModuleLoader = () => import("@/routes/system.batch-jobs")
const route280: RouteModuleLoader = () => import("@/routes/system.bootstrap")
const route282: RouteModuleLoader = () => import("@/routes/system.connectors")
const route281: RouteModuleLoader = () => import("@/routes/system.connectors.$connectorId")
const route283: RouteModuleLoader = () => import("@/routes/system.health")
const route284: RouteModuleLoader = () => import("@/routes/system.machine-sessions")
const route286: RouteModuleLoader = () => import("@/routes/system.notifications")
const route285: RouteModuleLoader = () => import("@/routes/system.notifications.$notification")
const route287: RouteModuleLoader = () => import("@/routes/system.notifications.unread-count")
const route288: RouteModuleLoader = () => import("@/routes/system.passkey-recoveries")
const route289: RouteModuleLoader = () => import("@/routes/system.permission-definitions")
const route293: RouteModuleLoader = () => import("@/routes/system.principals")
const route292: RouteModuleLoader = () => import("@/routes/system.principals.$principalId")
const route291: RouteModuleLoader = () =>
  import("@/routes/system.principals.$principalId.machine-credentials")
const route290: RouteModuleLoader = () =>
  import("@/routes/system.principals.$principalId.machine-credentials.$credentialId")
const route294: RouteModuleLoader = () =>
  import("@/routes/system.proposals.$number.versions.$version")
const route296: RouteModuleLoader = () => import("@/routes/system.roles")
const route295: RouteModuleLoader = () => import("@/routes/system.roles.$roleId")
const route297: RouteModuleLoader = () => import("@/routes/system.step-up-grants")
const route299: RouteModuleLoader = () => import("@/routes/talent.development")
const route298: RouteModuleLoader = () => import("@/routes/talent.development.$development")
const route301: RouteModuleLoader = () => import("@/routes/talent.meetings")
const route300: RouteModuleLoader = () => import("@/routes/talent.meetings.$meeting")
const route303: RouteModuleLoader = () => import("@/routes/talent.recognition")
const route302: RouteModuleLoader = () => import("@/routes/talent.recognition.$recognition")
const route304: RouteModuleLoader = () => import("@/routes/talent.recruitments.applications")
const route305: RouteModuleLoader = () => import("@/routes/talent.recruitments.erasures")
const route306: RouteModuleLoader = () => import("@/routes/talent.recruitments.postings")
const route308: RouteModuleLoader = () => import("@/routes/talent.responses")
const route307: RouteModuleLoader = () => import("@/routes/talent.responses.$response")
const route310: RouteModuleLoader = () => import("@/routes/talent.reviews.cycles")
const route309: RouteModuleLoader = () => import("@/routes/talent.reviews.cycles.$cycle")
const route314: RouteModuleLoader = () => import("@/routes/talent.reviews.sheets")
const route313: RouteModuleLoader = () => import("@/routes/talent.reviews.sheets.$sheet")
const route311: RouteModuleLoader = () => import("@/routes/talent.reviews.sheets.$sheet.commands")
const route312: RouteModuleLoader = () => import("@/routes/talent.reviews.sheets.$sheet.history")
const route316: RouteModuleLoader = () => import("@/routes/talent.surveys")
const route315: RouteModuleLoader = () => import("@/routes/talent.surveys.$survey")
const route319: RouteModuleLoader = () => import("@/routes/work.plans.phases")
const route318: RouteModuleLoader = () => import("@/routes/work.plans.phases.$phase")
const route317: RouteModuleLoader = () => import("@/routes/work.plans.phases.$phase.impact")
const route321: RouteModuleLoader = () => import("@/routes/work.plans.reports")
const route320: RouteModuleLoader = () => import("@/routes/work.plans.reports.$report")
const route323: RouteModuleLoader = () => import("@/routes/work.projects")
const route322: RouteModuleLoader = () => import("@/routes/work.projects.$record")
const route326: RouteModuleLoader = () => import("@/routes/work.routines.definitions")
const route325: RouteModuleLoader = () => import("@/routes/work.routines.definitions.$slug")
const route324: RouteModuleLoader = () =>
  import("@/routes/work.routines.definitions.$slug.replacement")
const route328: RouteModuleLoader = () => import("@/routes/work.routines.runs")
const route327: RouteModuleLoader = () => import("@/routes/work.routines.runs.$run")
const route340: RouteModuleLoader = () => import("@/routes/work.tasks")
const route339: RouteModuleLoader = () => import("@/routes/work.tasks.$task")
const route329: RouteModuleLoader = () => import("@/routes/work.tasks.$task.accept")
const route330: RouteModuleLoader = () => import("@/routes/work.tasks.$task.approve")
const route331: RouteModuleLoader = () => import("@/routes/work.tasks.$task.cancel")
const route332: RouteModuleLoader = () => import("@/routes/work.tasks.$task.evidence.$attachmentId")
const route335: RouteModuleLoader = () => import("@/routes/work.tasks.$task.handovers")
const route333: RouteModuleLoader = () => import("@/routes/work.tasks.$task.handovers.accept")
const route334: RouteModuleLoader = () => import("@/routes/work.tasks.$task.handovers.decline")
const route336: RouteModuleLoader = () => import("@/routes/work.tasks.$task.history")
const route337: RouteModuleLoader = () => import("@/routes/work.tasks.$task.results")
const route338: RouteModuleLoader = () => import("@/routes/work.tasks.$task.return")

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
  ["GET", "/accounting/revenue-schedules", route20],
  ["POST", "/accounting/revenue-schedules", route20],
  ["GET", "/accounting/revenue-schedules/totals", route19],
  ["POST", "/accounting/taxes/calculations", route21],
  ["POST", "/accounting/taxes/deductions", route22],
  ["GET", "/accounting/taxes/profiles", route23],
  ["POST", "/accounting/taxes/profiles", route23],
  ["GET", "/accounting/taxes/rules", route24],
  ["POST", "/app/collections", route29],
  ["POST", "/app/collections/exceptions", route25],
  ["POST", "/app/collections/grants", route26],
  ["POST", "/app/collections/inspect", route27],
  ["POST", "/app/collections/search", route28],
  ["GET", "/asset/bookings", route31],
  ["POST", "/asset/bookings", route31],
  ["DELETE", "/asset/bookings/:booking", route30],
  ["GET", "/asset/equipment", route33],
  ["POST", "/asset/equipment", route33],
  ["DELETE", "/asset/equipment/:equipment", route32],
  ["GET", "/asset/licenses", route37],
  ["POST", "/asset/licenses", route37],
  ["GET", "/asset/licenses/assignments", route36],
  ["POST", "/asset/licenses/assignments", route36],
  ["DELETE", "/asset/licenses/assignments/:assignment", route35],
  ["DELETE", "/asset/licenses/:license", route34],
  ["GET", "/asset/vehicles", route39],
  ["POST", "/asset/vehicles", route39],
  ["DELETE", "/asset/vehicles/:vehicle", route38],
  ["GET", "/attendance/leave", route40],
  ["POST", "/attendance/leave", route40],
  ["GET", "/attendance/schedules", route41],
  ["POST", "/attendance/schedules", route41],
  ["GET", "/attendance/shifts", route42],
  ["POST", "/attendance/shifts", route42],
  ["GET", "/catalog/offerings", route44],
  ["POST", "/catalog/offerings", route44],
  ["DELETE", "/catalog/offerings/:offering", route43],
  ["GET", "/catalog/price-lists", route46],
  ["POST", "/catalog/price-lists", route46],
  ["DELETE", "/catalog/price-lists/:priceList", route45],
  ["GET", "/commerce/activities", route50],
  ["POST", "/commerce/activities", route50],
  ["GET", "/commerce/activities/counts", route48],
  ["GET", "/commerce/activities/summaries", route49],
  ["DELETE", "/commerce/activities/:activity", route47],
  ["GET", "/commerce/contracts", route52],
  ["POST", "/commerce/contracts", route52],
  ["GET", "/commerce/contracts/:contract/revisions/:revision/documents/:attachmentId", route51],
  ["GET", "/commerce/inventory/items", route54],
  ["POST", "/commerce/inventory/items", route54],
  ["DELETE", "/commerce/inventory/items/:item", route53],
  ["GET", "/commerce/inventory/locations", route56],
  ["POST", "/commerce/inventory/locations", route56],
  ["DELETE", "/commerce/inventory/locations/:location", route55],
  ["GET", "/commerce/inventory/movements", route57],
  ["POST", "/commerce/inventory/movements", route57],
  ["GET", "/commerce/inventory/on-hand", route58],
  ["GET", "/commerce/inventory/stocktakes", route59],
  ["POST", "/commerce/inventory/stocktakes", route59],
  ["GET", "/commerce/inventory/valuation", route60],
  ["GET", "/commerce/opportunities", route64],
  ["POST", "/commerce/opportunities", route64],
  ["GET", "/commerce/opportunities/stages", route63],
  ["POST", "/commerce/opportunities/stages", route63],
  ["DELETE", "/commerce/opportunities/stages/:stage", route62],
  ["DELETE", "/commerce/opportunities/:opportunity", route61],
  ["GET", "/commerce/orders", route65],
  ["POST", "/commerce/orders", route65],
  ["GET", "/commerce/purchases", route66],
  ["POST", "/commerce/purchases", route66],
  ["GET", "/commerce/quotations", route67],
  ["POST", "/commerce/quotations", route67],
  ["GET", "/commerce/signatures", route69],
  ["POST", "/commerce/signatures", route69],
  ["GET", "/commerce/signatures/:signature/revisions/:revision/documents/:attachmentId", route68],
  ["GET", "/commerce/targets", route74],
  ["POST", "/commerce/targets", route74],
  ["GET", "/commerce/targets/snapshots", route73],
  ["POST", "/commerce/targets/snapshots", route73],
  ["DELETE", "/commerce/targets/snapshots/:snapshot", route72],
  ["DELETE", "/commerce/targets/:target", route71],
  ["GET", "/commerce/targets/:target/outlook", route70],
  ["GET", "/company/account-directory", route75],
  ["GET", "/company/account-employee-links", route76],
  ["POST", "/company/account-employee-links", route76],
  ["GET", "/company/application-requests", route85],
  ["POST", "/company/application-requests", route85],
  ["GET", "/company/application-requests/admin", route82],
  ["GET", "/company/application-requests/inbox", route83],
  ["GET", "/company/application-requests/me", route84],
  ["GET", "/company/application-requests/workflow-repairs", route86],
  ["GET", "/company/application-requests/:applicationRequest", route81],
  ["PUT", "/company/application-requests/:applicationRequest", route81],
  ["DELETE", "/company/application-requests/:applicationRequest", route81],
  ["POST", "/company/application-requests/:applicationRequest/approve", route77],
  ["POST", "/company/application-requests/:applicationRequest/reassign-workflow-step", route78],
  ["POST", "/company/application-requests/:applicationRequest/reject", route79],
  ["POST", "/company/application-requests/:applicationRequest/resubmit", route80],
  ["GET", "/company/application-templates", route89],
  ["POST", "/company/application-templates", route89],
  ["GET", "/company/application-templates/:code", route87],
  ["PUT", "/company/application-templates/:code", route87],
  ["DELETE", "/company/application-templates/:code", route87],
  ["GET", "/company/application-templates/:code/workflow", route88],
  ["PUT", "/company/application-templates/:code/workflow", route88],
  ["GET", "/company/approval-delegations", route91],
  ["POST", "/company/approval-delegations", route91],
  ["DELETE", "/company/approval-delegations/:approvalDelegation", route90],
  ["POST", "/company/audit-event-exports", route92],
  ["GET", "/company/audit-events", route94],
  ["GET", "/company/audit-events/:eventId", route93],
  ["POST", "/company/authority-resolutions", route95],
  ["POST", "/company/bootstrap", route96],
  ["GET", "/company/capabilities", route97],
  ["GET", "/company/changes", route98],
  ["GET", "/company/current-profile", route99],
  ["GET", "/company/dashboard", route101],
  ["GET", "/company/dashboard/management", route100],
  ["GET", "/company/definitions", route102],
  ["POST", "/company/definitions", route102],
  ["GET", "/company/employee-directory", route104],
  ["GET", "/company/employee-directory/:code", route103],
  ["PUT", "/company/employee-directory/:code", route103],
  ["GET", "/company/employee-lifecycle/:code/events", route105],
  ["GET", "/company/employee-lifecycle/:code/state", route106],
  ["POST", "/company/employee-registrations", route107],
  ["GET", "/company/employees", route108],
  ["POST", "/company/employees", route108],
  ["GET", "/company/employment-start-corrections", route109],
  ["POST", "/company/employment-start-corrections", route109],
  ["GET", "/company/employments", route110],
  ["POST", "/company/employments", route110],
  ["POST", "/company/external-identity-imports", route111],
  ["GET", "/company/features", route112],
  ["GET", "/company/grade-assignment-history", route113],
  ["GET", "/company/inbox/counts", route114],
  ["GET", "/company/my-direct-reports", route115],
  ["GET", "/company/my-organization-units", route116],
  ["GET", "/company/my-profile", route117],
  ["PUT", "/company/my-profile", route117],
  ["GET", "/company/my-unit-access", route118],
  ["POST", "/company/notifications", route119],
  ["GET", "/company/officers", route120],
  ["POST", "/company/officers", route120],
  ["POST", "/company/organization-changes", route121],
  ["GET", "/company/organization-profile", route122],
  ["PUT", "/company/organization-profile", route122],
  ["GET", "/company/organization-snapshots", route123],
  ["GET", "/company/organization-tree", route124],
  ["GET", "/company/organization-units", route127],
  ["POST", "/company/organization-units", route127],
  ["GET", "/company/organization-units/:code", route126],
  ["PUT", "/company/organization-units/:code", route126],
  ["DELETE", "/company/organization-units/:code", route126],
  ["GET", "/company/organization-units/:code/members", route125],
  ["GET", "/company/people", route128],
  ["POST", "/company/people", route128],
  ["GET", "/company/person-external-accounts", route129],
  ["POST", "/company/person-external-accounts", route129],
  ["POST", "/company/personal-data-erasure-requests", route131],
  ["POST", "/company/personal-data-erasure-requests/:personalDataErasureRequest/execute", route130],
  ["GET", "/company/personnel-action-events", route132],
  ["POST", "/company/personnel-action-executions", route133],
  ["GET", "/company/personnel-action-requests", route134],
  ["POST", "/company/personnel-action-requests", route134],
  ["GET", "/company/personnel-actions", route135],
  ["GET", "/company/personnel-annotations", route136],
  ["GET", "/company/profile", route137],
  ["POST", "/company/profile", route137],
  ["GET", "/company/reporting-lines/:employeeCode", route138],
  ["GET", "/company/resource-history/:type/:resource", route139],
  ["GET", "/company/unit-roles", route140],
  ["GET", "/company/units", route145],
  ["POST", "/company/units", route145],
  ["GET", "/company/units/:unit", route144],
  ["PUT", "/company/units/:unit", route144],
  ["PUT", "/company/units/:unit/members/:account", route141],
  ["DELETE", "/company/units/:unit/members/:account", route141],
  ["PUT", "/company/units/:unit/privacy", route142],
  ["PUT", "/company/units/:unit/roles/:role", route143],
  ["DELETE", "/company/units/:unit/roles/:role", route143],
  ["GET", "/compliance/incident-deadlines", route146],
  ["GET", "/compliance/incidents", route152],
  ["POST", "/compliance/incidents", route152],
  ["GET", "/compliance/incidents/:incident", route151],
  ["GET", "/compliance/incidents/:incident/entries", route147],
  ["POST", "/compliance/incidents/:incident/entries", route147],
  ["POST", "/compliance/incidents/:incident/judgments", route148],
  ["POST", "/compliance/incidents/:incident/reminders", route149],
  ["POST", "/compliance/incidents/:incident/reports", route150],
  ["GET", "/compliance/privacy-notices", route153],
  ["POST", "/compliance/privacy-notices", route153],
  ["GET", "/compliance/privacy-provisions", route154],
  ["POST", "/compliance/privacy-provisions", route154],
  ["GET", "/compliance/privacy-requests", route159],
  ["POST", "/compliance/privacy-requests", route159],
  ["GET", "/compliance/privacy-requests/:privacyRequest/actions", route155],
  ["POST", "/compliance/privacy-requests/:privacyRequest/actions", route155],
  ["POST", "/compliance/privacy-requests/:privacyRequest/disclosures", route156],
  ["POST", "/compliance/privacy-requests/:privacyRequest/erasures", route157],
  ["GET", "/compliance/privacy-requests/:privacyRequest/verifications", route158],
  ["POST", "/compliance/privacy-requests/:privacyRequest/verifications", route158],
  ["GET", "/compliance/whistleblowing-access-events", route160],
  ["GET", "/compliance/whistleblowing-designations", route161],
  ["POST", "/compliance/whistleblowing-designations", route161],
  ["POST", "/compliance/whistleblowing-entries", route162],
  ["GET", "/compliance/whistleblowing-exclusions", route163],
  ["POST", "/compliance/whistleblowing-exclusions", route163],
  ["POST", "/compliance/whistleblowing-follow-ups", route164],
  ["GET", "/compliance/whistleblowing-handlers", route165],
  ["GET", "/compliance/whistleblowing-notices", route166],
  ["POST", "/compliance/whistleblowing-notices", route166],
  ["GET", "/compliance/whistleblowing-report-contents", route167],
  ["POST", "/compliance/whistleblowing-report-revisions", route168],
  ["GET", "/compliance/whistleblowing-reports", route169],
  ["POST", "/compliance/whistleblowing-submissions", route170],
  ["GET", "/compliance/whistleblowing-summaries", route171],
  ["GET", "/external/affiliations", route177],
  ["POST", "/external/affiliations", route177],
  ["DELETE", "/external/affiliations/:affiliation", route176],
  ["GET", "/external/affiliations/:affiliation/notes", route173],
  ["POST", "/external/affiliations/:affiliation/notes", route173],
  ["DELETE", "/external/affiliations/:affiliation/notes/:note", route172],
  ["GET", "/external/affiliations/:affiliation/roles", route175],
  ["POST", "/external/affiliations/:affiliation/roles", route175],
  ["DELETE", "/external/affiliations/:affiliation/roles/:role", route174],
  ["GET", "/external/bank-accounts", route179],
  ["POST", "/external/bank-accounts", route179],
  ["DELETE", "/external/bank-accounts/:bankAccount", route178],
  ["GET", "/external/contacts", route181],
  ["POST", "/external/contacts", route181],
  ["DELETE", "/external/contacts/:contact", route180],
  ["GET", "/external/counterparties", route183],
  ["POST", "/external/counterparties", route183],
  ["DELETE", "/external/counterparties/:counterparty", route182],
  ["GET", "/external/credit-limits", route185],
  ["POST", "/external/credit-limits", route185],
  ["GET", "/external/credit-limits/effective", route184],
  ["GET", "/external/organizations", route193],
  ["POST", "/external/organizations", route193],
  ["POST", "/external/organizations/registrations", route192],
  ["DELETE", "/external/organizations/:organization", route191],
  ["GET", "/external/organizations/:organization/chart", route186],
  ["GET", "/external/organizations/:organization/departments", route188],
  ["POST", "/external/organizations/:organization/departments", route188],
  ["DELETE", "/external/organizations/:organization/departments/:department", route187],
  ["GET", "/external/organizations/:organization/notes", route190],
  ["POST", "/external/organizations/:organization/notes", route190],
  ["DELETE", "/external/organizations/:organization/notes/:note", route189],
  ["GET", "/external/people", route198],
  ["POST", "/external/people", route198],
  ["POST", "/external/people/registrations", route197],
  ["DELETE", "/external/people/:person", route196],
  ["GET", "/external/people/:person/notes", route195],
  ["POST", "/external/people/:person/notes", route195],
  ["DELETE", "/external/people/:person/notes/:note", route194],
  ["GET", "/external/screenings", route200],
  ["POST", "/external/screenings", route200],
  ["DELETE", "/external/screenings/:screening", route199],
  ["GET", "/goal/objectives", route206],
  ["POST", "/goal/objectives", route206],
  ["GET", "/goal/objectives/indicators", route203],
  ["POST", "/goal/objectives/indicators", route203],
  ["DELETE", "/goal/objectives/indicators/:indicator", route202],
  ["GET", "/goal/objectives/measurements", route205],
  ["POST", "/goal/objectives/measurements", route205],
  ["DELETE", "/goal/objectives/measurements/:measurement", route204],
  ["DELETE", "/goal/objectives/:objective", route201],
  ["GET", "/governance/meetings", route211],
  ["POST", "/governance/meetings", route211],
  ["GET", "/governance/meetings/:meeting", route210],
  ["POST", "/governance/meetings/:meeting/minutes", route207],
  ["POST", "/governance/meetings/:meeting/resolutions", route208],
  ["POST", "/governance/meetings/:meeting/signatures", route209],
  ["GET", "/governance/regulations", route216],
  ["POST", "/governance/regulations", route216],
  ["GET", "/governance/regulations/effective", route215],
  ["GET", "/governance/regulations/:regulation/acknowledgments", route212],
  ["POST", "/governance/regulations/:regulation/acknowledgments", route212],
  ["GET", "/governance/regulations/:regulation/events", route213],
  ["POST", "/governance/regulations/:regulation/events", route213],
  [
    "GET",
    "/governance/regulations/:regulation/revisions/:revision/documents/:attachmentId",
    route214,
  ],
  ["GET", "/governance/resolution-articles", route217],
  ["POST", "/governance/resolution-articles", route217],
  ["GET", "/governance/resolution-inspections", route218],
  ["POST", "/governance/resolution-inspections", route218],
  ["GET", "/governance/shareholder-classes", route219],
  ["POST", "/governance/shareholder-classes", route219],
  ["GET", "/governance/shareholder-inspections", route220],
  ["POST", "/governance/shareholder-inspections", route220],
  ["GET", "/governance/shareholder-movements", route221],
  ["POST", "/governance/shareholder-movements", route221],
  ["GET", "/governance/shareholder-register", route222],
  ["GET", "/governance/shareholders", route225],
  ["POST", "/governance/shareholders", route225],
  ["GET", "/governance/shareholders/:shareholder", route224],
  ["POST", "/governance/shareholders/:shareholder/links", route223],
  ["GET", "/governance/written-resolutions", route228],
  ["POST", "/governance/written-resolutions", route228],
  ["GET", "/governance/written-resolutions/:writtenResolution", route227],
  ["POST", "/governance/written-resolutions/:writtenResolution/consents", route226],
  ["GET", "/knowledge/announcements", route232],
  ["POST", "/knowledge/announcements", route232],
  ["DELETE", "/knowledge/announcements/:announcement", route231],
  ["GET", "/knowledge/announcements/:announcement/acknowledgments", route229],
  ["POST", "/knowledge/announcements/:announcement/acknowledgments", route229],
  ["POST", "/knowledge/announcements/:announcement/reminders", route230],
  ["GET", "/knowledge/documents", route234],
  ["POST", "/knowledge/documents", route234],
  ["DELETE", "/knowledge/documents/:document", route233],
  ["GET", "/marketing/campaigns", route240],
  ["POST", "/marketing/campaigns", route240],
  ["GET", "/marketing/campaigns/members", route238],
  ["POST", "/marketing/campaigns/members", route238],
  ["POST", "/marketing/campaigns/members/additions", route237],
  ["GET", "/marketing/campaigns/summaries", route239],
  ["DELETE", "/marketing/campaigns/:campaign", route236],
  ["DELETE", "/marketing/campaigns/:campaign/members/:type/:record", route235],
  ["GET", "/marketing/leads", route242],
  ["POST", "/marketing/leads", route242],
  ["DELETE", "/marketing/leads/:lead", route241],
  ["GET", "/safety/accidents", route244],
  ["POST", "/safety/accidents", route244],
  ["GET", "/safety/accidents/reports", route243],
  ["POST", "/safety/accidents/reports", route243],
  ["GET", "/safety/committees", route246],
  ["POST", "/safety/committees", route246],
  ["GET", "/safety/committees/meetings", route245],
  ["POST", "/safety/committees/meetings", route245],
  ["GET", "/safety/driving/alcohol-checks", route247],
  ["POST", "/safety/driving/alcohol-checks", route247],
  ["GET", "/safety/driving/detectors", route248],
  ["POST", "/safety/driving/detectors", route248],
  ["GET", "/safety/driving/logs", route249],
  ["POST", "/safety/driving/logs", route249],
  ["GET", "/safety/driving/maintenances", route250],
  ["POST", "/safety/driving/maintenances", route250],
  ["GET", "/safety/driving/managers", route251],
  ["POST", "/safety/driving/managers", route251],
  ["GET", "/safety/health/access-events", route252],
  ["GET", "/safety/health/designations", route253],
  ["POST", "/safety/health/designations", route253],
  ["GET", "/safety/health/records", route255],
  ["POST", "/safety/health/records", route255],
  ["GET", "/safety/health/records/:record", route254],
  ["GET", "/support/inquiries", route261],
  ["POST", "/support/inquiries", route261],
  ["GET", "/support/inquiries/disclosure", route260],
  ["GET", "/support/inquiries/:inquiry/entries", route256],
  ["POST", "/support/inquiries/:inquiry/entries", route256],
  ["POST", "/support/inquiries/:inquiry/erasure", route257],
  ["GET", "/support/inquiries/:inquiry/harassment", route258],
  ["POST", "/support/inquiries/:inquiry/harassment", route258],
  ["GET", "/support/inquiries/:inquiry/links", route259],
  ["POST", "/support/inquiries/:inquiry/links", route259],
  ["GET", "/system/accounts", route269],
  ["POST", "/system/accounts", route269],
  ["GET", "/system/accounts/:accountId", route268],
  ["PATCH", "/system/accounts/:accountId", route268],
  ["GET", "/system/accounts/:accountId/identities", route263],
  ["POST", "/system/accounts/:accountId/identities", route263],
  ["GET", "/system/accounts/:accountId/identities/:identityId", route262],
  ["DELETE", "/system/accounts/:accountId/identities/:identityId", route262],
  ["POST", "/system/accounts/:accountId/passkey-enrollments", route264],
  ["PATCH", "/system/accounts/:accountId/password-credentials", route265],
  ["GET", "/system/accounts/:accountId/role-bindings", route267],
  ["POST", "/system/accounts/:accountId/role-bindings", route267],
  ["DELETE", "/system/accounts/:accountId/role-bindings/:bindingId", route266],
  ["POST", "/system/attachments", route274],
  ["POST", "/system/attachments/purge-unlinked", route273],
  ["GET", "/system/attachments/:attachmentId", route272],
  ["GET", "/system/attachments/:attachmentId/preservations", route271],
  ["POST", "/system/attachments/:attachmentId/preservations", route271],
  ["POST", "/system/attachments/:attachmentId/preservations/:preservationId/release", route270],
  ["GET", "/system/audit-disclosure-policies", route275],
  ["POST", "/system/audit-disclosure-policies", route275],
  ["GET", "/system/audit-events", route277],
  ["GET", "/system/audit-events/:eventId", route276],
  ["POST", "/system/auth/password/reset", route278],
  ["PATCH", "/system/auth/password/reset", route278],
  ["GET", "/system/batch-jobs", route279],
  ["POST", "/system/bootstrap", route280],
  ["GET", "/system/connectors", route282],
  ["POST", "/system/connectors", route282],
  ["PATCH", "/system/connectors/:connectorId", route281],
  ["GET", "/system/health", route283],
  ["POST", "/system/machine-sessions", route284],
  ["GET", "/system/notifications", route286],
  ["POST", "/system/notifications", route286],
  ["PATCH", "/system/notifications", route286],
  ["GET", "/system/notifications/unread-count", route287],
  ["GET", "/system/notifications/:notification", route285],
  ["PATCH", "/system/notifications/:notification", route285],
  ["DELETE", "/system/notifications/:notification", route285],
  ["POST", "/system/passkey-recoveries", route288],
  ["GET", "/system/permission-definitions", route289],
  ["GET", "/system/principals", route293],
  ["POST", "/system/principals", route293],
  ["GET", "/system/principals/:principalId", route292],
  ["PATCH", "/system/principals/:principalId", route292],
  ["GET", "/system/principals/:principalId/machine-credentials", route291],
  ["POST", "/system/principals/:principalId/machine-credentials", route291],
  ["DELETE", "/system/principals/:principalId/machine-credentials/:credentialId", route290],
  ["GET", "/system/proposals/:number/versions/:version", route294],
  ["GET", "/system/roles", route296],
  ["POST", "/system/roles", route296],
  ["GET", "/system/roles/:roleId", route295],
  ["PATCH", "/system/roles/:roleId", route295],
  ["DELETE", "/system/roles/:roleId", route295],
  ["POST", "/system/step-up-grants", route297],
  ["GET", "/talent/development", route299],
  ["POST", "/talent/development", route299],
  ["DELETE", "/talent/development/:development", route298],
  ["GET", "/talent/meetings", route301],
  ["POST", "/talent/meetings", route301],
  ["DELETE", "/talent/meetings/:meeting", route300],
  ["GET", "/talent/recognition", route303],
  ["POST", "/talent/recognition", route303],
  ["DELETE", "/talent/recognition/:recognition", route302],
  ["GET", "/talent/recruitments/applications", route304],
  ["POST", "/talent/recruitments/applications", route304],
  ["GET", "/talent/recruitments/erasures", route305],
  ["POST", "/talent/recruitments/erasures", route305],
  ["GET", "/talent/recruitments/postings", route306],
  ["POST", "/talent/recruitments/postings", route306],
  ["GET", "/talent/responses", route308],
  ["POST", "/talent/responses", route308],
  ["DELETE", "/talent/responses/:response", route307],
  ["GET", "/talent/reviews/cycles", route310],
  ["POST", "/talent/reviews/cycles", route310],
  ["GET", "/talent/reviews/cycles/:cycle", route309],
  ["GET", "/talent/reviews/sheets", route314],
  ["POST", "/talent/reviews/sheets", route314],
  ["GET", "/talent/reviews/sheets/:sheet", route313],
  ["POST", "/talent/reviews/sheets/:sheet/commands", route311],
  ["GET", "/talent/reviews/sheets/:sheet/history", route312],
  ["GET", "/talent/surveys", route316],
  ["POST", "/talent/surveys", route316],
  ["DELETE", "/talent/surveys/:survey", route315],
  ["GET", "/work/plans/phases", route319],
  ["POST", "/work/plans/phases", route319],
  ["DELETE", "/work/plans/phases/:phase", route318],
  ["GET", "/work/plans/phases/:phase/impact", route317],
  ["GET", "/work/plans/reports", route321],
  ["POST", "/work/plans/reports", route321],
  ["DELETE", "/work/plans/reports/:report", route320],
  ["GET", "/work/projects", route323],
  ["POST", "/work/projects", route323],
  ["DELETE", "/work/projects/:record", route322],
  ["GET", "/work/routines/definitions", route326],
  ["POST", "/work/routines/definitions", route326],
  ["DELETE", "/work/routines/definitions/:slug", route325],
  ["POST", "/work/routines/definitions/:slug/replacement", route324],
  ["GET", "/work/routines/runs", route328],
  ["POST", "/work/routines/runs", route328],
  ["DELETE", "/work/routines/runs/:run", route327],
  ["GET", "/work/tasks", route340],
  ["POST", "/work/tasks", route340],
  ["GET", "/work/tasks/:task", route339],
  ["DELETE", "/work/tasks/:task", route339],
  ["POST", "/work/tasks/:task/accept", route329],
  ["POST", "/work/tasks/:task/approve", route330],
  ["POST", "/work/tasks/:task/cancel", route331],
  ["GET", "/work/tasks/:task/evidence/:attachmentId", route332],
  ["POST", "/work/tasks/:task/handovers", route335],
  ["POST", "/work/tasks/:task/handovers/accept", route333],
  ["POST", "/work/tasks/:task/handovers/decline", route334],
  ["GET", "/work/tasks/:task/history", route336],
  ["POST", "/work/tasks/:task/results", route337],
  ["POST", "/work/tasks/:task/return", route338],
]

export function createRuntimeApp() {
  const app = createAppBase()
  for (const [method, path, load] of ROUTES) {
    app.on(method, path, lazyRouteHandlers(load, method, path))
  }
  return app
}
