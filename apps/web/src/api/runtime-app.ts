// このファイルは `pnpm run gen:app` が生成する。手で編集しない。
// app.ts と同じ経路を同じ順序で登録し、route module は要求された経路の分だけ読み込む。
// Worker の入口（src/index.ts）が使う。型と全route の静的検証は app.ts が担う。

import { createAppBase } from "@/api/app-base"
import { lazyRouteHandlers } from "@/api/http/lazy-route-handlers"

type RouteModuleLoader = Parameters<typeof lazyRouteHandlers>[0]
type RouteMethod = Parameters<typeof lazyRouteHandlers>[1]

const route2: RouteModuleLoader = () => import("@/routes/accounting.budgets")
const route0: RouteModuleLoader = () => import("@/routes/accounting.budgets.$budget")
const route1: RouteModuleLoader = () => import("@/routes/accounting.budgets.$budget.variance")
const route4: RouteModuleLoader = () => import("@/routes/accounting.expenses")
const route3: RouteModuleLoader = () =>
  import("@/routes/accounting.expenses.$expense.revisions.$revision.evidence.$attachmentId")
const route8: RouteModuleLoader = () => import("@/routes/accounting.fixed-assets")
const route5: RouteModuleLoader = () => import("@/routes/accounting.fixed-assets.$asset.schedule")
const route6: RouteModuleLoader = () => import("@/routes/accounting.fixed-assets.property-tax")
const route7: RouteModuleLoader = () => import("@/routes/accounting.fixed-assets.runs")
const route11: RouteModuleLoader = () => import("@/routes/accounting.invoices")
const route9: RouteModuleLoader = () => import("@/routes/accounting.invoices.payments")
const route10: RouteModuleLoader = () => import("@/routes/accounting.invoices.receivables")
const route12: RouteModuleLoader = () => import("@/routes/accounting.journals.accounts")
const route14: RouteModuleLoader = () => import("@/routes/accounting.journals.entries")
const route13: RouteModuleLoader = () =>
  import("@/routes/accounting.journals.entries.$entry.revisions.$revision.evidence.$attachmentId")
const route15: RouteModuleLoader = () => import("@/routes/accounting.journals.ledgers")
const route16: RouteModuleLoader = () => import("@/routes/accounting.journals.periods")
const route17: RouteModuleLoader = () => import("@/routes/accounting.journals.trial-balances")
const route18: RouteModuleLoader = () => import("@/routes/accounting.taxes.calculations")
const route19: RouteModuleLoader = () => import("@/routes/accounting.taxes.deductions")
const route20: RouteModuleLoader = () => import("@/routes/accounting.taxes.profiles")
const route21: RouteModuleLoader = () => import("@/routes/accounting.taxes.rules")
const route26: RouteModuleLoader = () => import("@/routes/app.collections")
const route22: RouteModuleLoader = () => import("@/routes/app.collections.exceptions")
const route23: RouteModuleLoader = () => import("@/routes/app.collections.grants")
const route24: RouteModuleLoader = () => import("@/routes/app.collections.inspect")
const route25: RouteModuleLoader = () => import("@/routes/app.collections.search")
const route28: RouteModuleLoader = () => import("@/routes/asset.bookings")
const route27: RouteModuleLoader = () => import("@/routes/asset.bookings.$booking")
const route30: RouteModuleLoader = () => import("@/routes/asset.equipment")
const route29: RouteModuleLoader = () => import("@/routes/asset.equipment.$equipment")
const route34: RouteModuleLoader = () => import("@/routes/asset.licenses")
const route31: RouteModuleLoader = () => import("@/routes/asset.licenses.$license")
const route33: RouteModuleLoader = () => import("@/routes/asset.licenses.assignments")
const route32: RouteModuleLoader = () => import("@/routes/asset.licenses.assignments.$assignment")
const route36: RouteModuleLoader = () => import("@/routes/asset.vehicles")
const route35: RouteModuleLoader = () => import("@/routes/asset.vehicles.$vehicle")
const route37: RouteModuleLoader = () => import("@/routes/attendance.leave")
const route38: RouteModuleLoader = () => import("@/routes/attendance.schedules")
const route39: RouteModuleLoader = () => import("@/routes/attendance.shifts")
const route41: RouteModuleLoader = () => import("@/routes/catalog.offerings")
const route40: RouteModuleLoader = () => import("@/routes/catalog.offerings.$offering")
const route43: RouteModuleLoader = () => import("@/routes/catalog.price-lists")
const route42: RouteModuleLoader = () => import("@/routes/catalog.price-lists.$priceList")
const route47: RouteModuleLoader = () => import("@/routes/commerce.activities")
const route44: RouteModuleLoader = () => import("@/routes/commerce.activities.$activity")
const route45: RouteModuleLoader = () => import("@/routes/commerce.activities.counts")
const route46: RouteModuleLoader = () => import("@/routes/commerce.activities.summaries")
const route49: RouteModuleLoader = () => import("@/routes/commerce.contracts")
const route48: RouteModuleLoader = () =>
  import("@/routes/commerce.contracts.$contract.revisions.$revision.documents.$attachmentId")
const route51: RouteModuleLoader = () => import("@/routes/commerce.inventory.items")
const route50: RouteModuleLoader = () => import("@/routes/commerce.inventory.items.$item")
const route53: RouteModuleLoader = () => import("@/routes/commerce.inventory.locations")
const route52: RouteModuleLoader = () => import("@/routes/commerce.inventory.locations.$location")
const route54: RouteModuleLoader = () => import("@/routes/commerce.inventory.movements")
const route55: RouteModuleLoader = () => import("@/routes/commerce.inventory.on-hand")
const route56: RouteModuleLoader = () => import("@/routes/commerce.inventory.stocktakes")
const route57: RouteModuleLoader = () => import("@/routes/commerce.inventory.valuation")
const route61: RouteModuleLoader = () => import("@/routes/commerce.opportunities")
const route58: RouteModuleLoader = () => import("@/routes/commerce.opportunities.$opportunity")
const route60: RouteModuleLoader = () => import("@/routes/commerce.opportunities.stages")
const route59: RouteModuleLoader = () => import("@/routes/commerce.opportunities.stages.$stage")
const route62: RouteModuleLoader = () => import("@/routes/commerce.orders")
const route63: RouteModuleLoader = () => import("@/routes/commerce.purchases")
const route64: RouteModuleLoader = () => import("@/routes/commerce.quotations")
const route66: RouteModuleLoader = () => import("@/routes/commerce.signatures")
const route65: RouteModuleLoader = () =>
  import("@/routes/commerce.signatures.$signature.revisions.$revision.documents.$attachmentId")
const route71: RouteModuleLoader = () => import("@/routes/commerce.targets")
const route68: RouteModuleLoader = () => import("@/routes/commerce.targets.$target")
const route67: RouteModuleLoader = () => import("@/routes/commerce.targets.$target.outlook")
const route70: RouteModuleLoader = () => import("@/routes/commerce.targets.snapshots")
const route69: RouteModuleLoader = () => import("@/routes/commerce.targets.snapshots.$snapshot")
const route72: RouteModuleLoader = () => import("@/routes/company.account-directory")
const route73: RouteModuleLoader = () => import("@/routes/company.account-employee-links")
const route82: RouteModuleLoader = () => import("@/routes/company.application-requests")
const route78: RouteModuleLoader = () =>
  import("@/routes/company.application-requests.$applicationRequest")
const route74: RouteModuleLoader = () =>
  import("@/routes/company.application-requests.$applicationRequest.approve")
const route75: RouteModuleLoader = () =>
  import("@/routes/company.application-requests.$applicationRequest.reassign-workflow-step")
const route76: RouteModuleLoader = () =>
  import("@/routes/company.application-requests.$applicationRequest.reject")
const route77: RouteModuleLoader = () =>
  import("@/routes/company.application-requests.$applicationRequest.resubmit")
const route79: RouteModuleLoader = () => import("@/routes/company.application-requests.admin")
const route80: RouteModuleLoader = () => import("@/routes/company.application-requests.inbox")
const route81: RouteModuleLoader = () => import("@/routes/company.application-requests.me")
const route83: RouteModuleLoader = () =>
  import("@/routes/company.application-requests.workflow-repairs")
const route86: RouteModuleLoader = () => import("@/routes/company.application-templates")
const route84: RouteModuleLoader = () => import("@/routes/company.application-templates.$code")
const route85: RouteModuleLoader = () =>
  import("@/routes/company.application-templates.$code.workflow")
const route88: RouteModuleLoader = () => import("@/routes/company.approval-delegations")
const route87: RouteModuleLoader = () =>
  import("@/routes/company.approval-delegations.$approvalDelegation")
const route89: RouteModuleLoader = () => import("@/routes/company.audit-event-exports")
const route91: RouteModuleLoader = () => import("@/routes/company.audit-events")
const route90: RouteModuleLoader = () => import("@/routes/company.audit-events.$eventId")
const route92: RouteModuleLoader = () => import("@/routes/company.authority-resolutions")
const route93: RouteModuleLoader = () => import("@/routes/company.bootstrap")
const route94: RouteModuleLoader = () => import("@/routes/company.capabilities")
const route95: RouteModuleLoader = () => import("@/routes/company.changes")
const route96: RouteModuleLoader = () => import("@/routes/company.current-profile")
const route98: RouteModuleLoader = () => import("@/routes/company.dashboard")
const route97: RouteModuleLoader = () => import("@/routes/company.dashboard.management")
const route99: RouteModuleLoader = () => import("@/routes/company.definitions")
const route101: RouteModuleLoader = () => import("@/routes/company.employee-directory")
const route100: RouteModuleLoader = () => import("@/routes/company.employee-directory.$code")
const route102: RouteModuleLoader = () => import("@/routes/company.employee-lifecycle.$code.events")
const route103: RouteModuleLoader = () => import("@/routes/company.employee-lifecycle.$code.state")
const route104: RouteModuleLoader = () => import("@/routes/company.employee-registrations")
const route105: RouteModuleLoader = () => import("@/routes/company.employees")
const route106: RouteModuleLoader = () => import("@/routes/company.employment-start-corrections")
const route107: RouteModuleLoader = () => import("@/routes/company.employments")
const route108: RouteModuleLoader = () => import("@/routes/company.external-identity-imports")
const route109: RouteModuleLoader = () => import("@/routes/company.features")
const route110: RouteModuleLoader = () => import("@/routes/company.grade-assignment-history")
const route111: RouteModuleLoader = () => import("@/routes/company.inbox.counts")
const route112: RouteModuleLoader = () => import("@/routes/company.my-direct-reports")
const route113: RouteModuleLoader = () => import("@/routes/company.my-organization-units")
const route114: RouteModuleLoader = () => import("@/routes/company.my-profile")
const route115: RouteModuleLoader = () => import("@/routes/company.my-unit-access")
const route116: RouteModuleLoader = () => import("@/routes/company.notifications")
const route117: RouteModuleLoader = () => import("@/routes/company.officers")
const route118: RouteModuleLoader = () => import("@/routes/company.organization-changes")
const route119: RouteModuleLoader = () => import("@/routes/company.organization-profile")
const route120: RouteModuleLoader = () => import("@/routes/company.organization-snapshots")
const route121: RouteModuleLoader = () => import("@/routes/company.organization-tree")
const route124: RouteModuleLoader = () => import("@/routes/company.organization-units")
const route123: RouteModuleLoader = () => import("@/routes/company.organization-units.$code")
const route122: RouteModuleLoader = () =>
  import("@/routes/company.organization-units.$code.members")
const route125: RouteModuleLoader = () => import("@/routes/company.people")
const route126: RouteModuleLoader = () => import("@/routes/company.person-external-accounts")
const route128: RouteModuleLoader = () => import("@/routes/company.personal-data-erasure-requests")
const route127: RouteModuleLoader = () =>
  import("@/routes/company.personal-data-erasure-requests.$personalDataErasureRequest.execute")
const route129: RouteModuleLoader = () => import("@/routes/company.personnel-action-events")
const route130: RouteModuleLoader = () => import("@/routes/company.personnel-action-executions")
const route131: RouteModuleLoader = () => import("@/routes/company.personnel-action-requests")
const route132: RouteModuleLoader = () => import("@/routes/company.personnel-actions")
const route133: RouteModuleLoader = () => import("@/routes/company.personnel-annotations")
const route134: RouteModuleLoader = () => import("@/routes/company.profile")
const route135: RouteModuleLoader = () => import("@/routes/company.reporting-lines.$employeeCode")
const route136: RouteModuleLoader = () =>
  import("@/routes/company.resource-history.$type.$resource")
const route137: RouteModuleLoader = () => import("@/routes/company.unit-roles")
const route142: RouteModuleLoader = () => import("@/routes/company.units")
const route141: RouteModuleLoader = () => import("@/routes/company.units.$unit")
const route138: RouteModuleLoader = () => import("@/routes/company.units.$unit.members.$account")
const route139: RouteModuleLoader = () => import("@/routes/company.units.$unit.privacy")
const route140: RouteModuleLoader = () => import("@/routes/company.units.$unit.roles.$role")
const route143: RouteModuleLoader = () => import("@/routes/compliance.incident-deadlines")
const route149: RouteModuleLoader = () => import("@/routes/compliance.incidents")
const route148: RouteModuleLoader = () => import("@/routes/compliance.incidents.$incident")
const route144: RouteModuleLoader = () => import("@/routes/compliance.incidents.$incident.entries")
const route145: RouteModuleLoader = () =>
  import("@/routes/compliance.incidents.$incident.judgments")
const route146: RouteModuleLoader = () =>
  import("@/routes/compliance.incidents.$incident.reminders")
const route147: RouteModuleLoader = () => import("@/routes/compliance.incidents.$incident.reports")
const route150: RouteModuleLoader = () => import("@/routes/compliance.privacy-notices")
const route151: RouteModuleLoader = () => import("@/routes/compliance.privacy-provisions")
const route156: RouteModuleLoader = () => import("@/routes/compliance.privacy-requests")
const route152: RouteModuleLoader = () =>
  import("@/routes/compliance.privacy-requests.$privacyRequest.actions")
const route153: RouteModuleLoader = () =>
  import("@/routes/compliance.privacy-requests.$privacyRequest.disclosures")
const route154: RouteModuleLoader = () =>
  import("@/routes/compliance.privacy-requests.$privacyRequest.erasures")
const route155: RouteModuleLoader = () =>
  import("@/routes/compliance.privacy-requests.$privacyRequest.verifications")
const route157: RouteModuleLoader = () => import("@/routes/compliance.whistleblowing-access-events")
const route158: RouteModuleLoader = () => import("@/routes/compliance.whistleblowing-designations")
const route159: RouteModuleLoader = () => import("@/routes/compliance.whistleblowing-entries")
const route160: RouteModuleLoader = () => import("@/routes/compliance.whistleblowing-exclusions")
const route161: RouteModuleLoader = () => import("@/routes/compliance.whistleblowing-follow-ups")
const route162: RouteModuleLoader = () => import("@/routes/compliance.whistleblowing-handlers")
const route163: RouteModuleLoader = () => import("@/routes/compliance.whistleblowing-notices")
const route164: RouteModuleLoader = () =>
  import("@/routes/compliance.whistleblowing-report-contents")
const route165: RouteModuleLoader = () =>
  import("@/routes/compliance.whistleblowing-report-revisions")
const route166: RouteModuleLoader = () => import("@/routes/compliance.whistleblowing-reports")
const route167: RouteModuleLoader = () => import("@/routes/compliance.whistleblowing-submissions")
const route168: RouteModuleLoader = () => import("@/routes/compliance.whistleblowing-summaries")
const route174: RouteModuleLoader = () => import("@/routes/external.affiliations")
const route173: RouteModuleLoader = () => import("@/routes/external.affiliations.$affiliation")
const route170: RouteModuleLoader = () =>
  import("@/routes/external.affiliations.$affiliation.notes")
const route169: RouteModuleLoader = () =>
  import("@/routes/external.affiliations.$affiliation.notes.$note")
const route172: RouteModuleLoader = () =>
  import("@/routes/external.affiliations.$affiliation.roles")
const route171: RouteModuleLoader = () =>
  import("@/routes/external.affiliations.$affiliation.roles.$role")
const route176: RouteModuleLoader = () => import("@/routes/external.bank-accounts")
const route175: RouteModuleLoader = () => import("@/routes/external.bank-accounts.$bankAccount")
const route178: RouteModuleLoader = () => import("@/routes/external.contacts")
const route177: RouteModuleLoader = () => import("@/routes/external.contacts.$contact")
const route180: RouteModuleLoader = () => import("@/routes/external.counterparties")
const route179: RouteModuleLoader = () => import("@/routes/external.counterparties.$counterparty")
const route182: RouteModuleLoader = () => import("@/routes/external.credit-limits")
const route181: RouteModuleLoader = () => import("@/routes/external.credit-limits.effective")
const route190: RouteModuleLoader = () => import("@/routes/external.organizations")
const route188: RouteModuleLoader = () => import("@/routes/external.organizations.$organization")
const route183: RouteModuleLoader = () =>
  import("@/routes/external.organizations.$organization.chart")
const route185: RouteModuleLoader = () =>
  import("@/routes/external.organizations.$organization.departments")
const route184: RouteModuleLoader = () =>
  import("@/routes/external.organizations.$organization.departments.$department")
const route187: RouteModuleLoader = () =>
  import("@/routes/external.organizations.$organization.notes")
const route186: RouteModuleLoader = () =>
  import("@/routes/external.organizations.$organization.notes.$note")
const route189: RouteModuleLoader = () => import("@/routes/external.organizations.registrations")
const route195: RouteModuleLoader = () => import("@/routes/external.people")
const route193: RouteModuleLoader = () => import("@/routes/external.people.$person")
const route192: RouteModuleLoader = () => import("@/routes/external.people.$person.notes")
const route191: RouteModuleLoader = () => import("@/routes/external.people.$person.notes.$note")
const route194: RouteModuleLoader = () => import("@/routes/external.people.registrations")
const route197: RouteModuleLoader = () => import("@/routes/external.screenings")
const route196: RouteModuleLoader = () => import("@/routes/external.screenings.$screening")
const route203: RouteModuleLoader = () => import("@/routes/goal.objectives")
const route198: RouteModuleLoader = () => import("@/routes/goal.objectives.$objective")
const route200: RouteModuleLoader = () => import("@/routes/goal.objectives.indicators")
const route199: RouteModuleLoader = () => import("@/routes/goal.objectives.indicators.$indicator")
const route202: RouteModuleLoader = () => import("@/routes/goal.objectives.measurements")
const route201: RouteModuleLoader = () =>
  import("@/routes/goal.objectives.measurements.$measurement")
const route208: RouteModuleLoader = () => import("@/routes/governance.meetings")
const route207: RouteModuleLoader = () => import("@/routes/governance.meetings.$meeting")
const route204: RouteModuleLoader = () => import("@/routes/governance.meetings.$meeting.minutes")
const route205: RouteModuleLoader = () =>
  import("@/routes/governance.meetings.$meeting.resolutions")
const route206: RouteModuleLoader = () => import("@/routes/governance.meetings.$meeting.signatures")
const route213: RouteModuleLoader = () => import("@/routes/governance.regulations")
const route209: RouteModuleLoader = () =>
  import("@/routes/governance.regulations.$regulation.acknowledgments")
const route210: RouteModuleLoader = () =>
  import("@/routes/governance.regulations.$regulation.events")
const route211: RouteModuleLoader = () =>
  import("@/routes/governance.regulations.$regulation.revisions.$revision.documents.$attachmentId")
const route212: RouteModuleLoader = () => import("@/routes/governance.regulations.effective")
const route214: RouteModuleLoader = () => import("@/routes/governance.resolution-articles")
const route215: RouteModuleLoader = () => import("@/routes/governance.resolution-inspections")
const route216: RouteModuleLoader = () => import("@/routes/governance.shareholder-classes")
const route217: RouteModuleLoader = () => import("@/routes/governance.shareholder-inspections")
const route218: RouteModuleLoader = () => import("@/routes/governance.shareholder-movements")
const route219: RouteModuleLoader = () => import("@/routes/governance.shareholder-register")
const route222: RouteModuleLoader = () => import("@/routes/governance.shareholders")
const route221: RouteModuleLoader = () => import("@/routes/governance.shareholders.$shareholder")
const route220: RouteModuleLoader = () =>
  import("@/routes/governance.shareholders.$shareholder.links")
const route225: RouteModuleLoader = () => import("@/routes/governance.written-resolutions")
const route224: RouteModuleLoader = () =>
  import("@/routes/governance.written-resolutions.$writtenResolution")
const route223: RouteModuleLoader = () =>
  import("@/routes/governance.written-resolutions.$writtenResolution.consents")
const route229: RouteModuleLoader = () => import("@/routes/knowledge.announcements")
const route228: RouteModuleLoader = () => import("@/routes/knowledge.announcements.$announcement")
const route226: RouteModuleLoader = () =>
  import("@/routes/knowledge.announcements.$announcement.acknowledgments")
const route227: RouteModuleLoader = () =>
  import("@/routes/knowledge.announcements.$announcement.reminders")
const route231: RouteModuleLoader = () => import("@/routes/knowledge.documents")
const route230: RouteModuleLoader = () => import("@/routes/knowledge.documents.$document")
const route237: RouteModuleLoader = () => import("@/routes/marketing.campaigns")
const route233: RouteModuleLoader = () => import("@/routes/marketing.campaigns.$campaign")
const route232: RouteModuleLoader = () =>
  import("@/routes/marketing.campaigns.$campaign.members.$type.$record")
const route235: RouteModuleLoader = () => import("@/routes/marketing.campaigns.members")
const route234: RouteModuleLoader = () => import("@/routes/marketing.campaigns.members.additions")
const route236: RouteModuleLoader = () => import("@/routes/marketing.campaigns.summaries")
const route239: RouteModuleLoader = () => import("@/routes/marketing.leads")
const route238: RouteModuleLoader = () => import("@/routes/marketing.leads.$lead")
const route241: RouteModuleLoader = () => import("@/routes/safety.accidents")
const route240: RouteModuleLoader = () => import("@/routes/safety.accidents.reports")
const route243: RouteModuleLoader = () => import("@/routes/safety.committees")
const route242: RouteModuleLoader = () => import("@/routes/safety.committees.meetings")
const route244: RouteModuleLoader = () => import("@/routes/safety.driving.alcohol-checks")
const route245: RouteModuleLoader = () => import("@/routes/safety.driving.detectors")
const route246: RouteModuleLoader = () => import("@/routes/safety.driving.logs")
const route247: RouteModuleLoader = () => import("@/routes/safety.driving.maintenances")
const route248: RouteModuleLoader = () => import("@/routes/safety.driving.managers")
const route249: RouteModuleLoader = () => import("@/routes/safety.health.access-events")
const route250: RouteModuleLoader = () => import("@/routes/safety.health.designations")
const route252: RouteModuleLoader = () => import("@/routes/safety.health.records")
const route251: RouteModuleLoader = () => import("@/routes/safety.health.records.$record")
const route258: RouteModuleLoader = () => import("@/routes/support.inquiries")
const route253: RouteModuleLoader = () => import("@/routes/support.inquiries.$inquiry.entries")
const route254: RouteModuleLoader = () => import("@/routes/support.inquiries.$inquiry.erasure")
const route255: RouteModuleLoader = () => import("@/routes/support.inquiries.$inquiry.harassment")
const route256: RouteModuleLoader = () => import("@/routes/support.inquiries.$inquiry.links")
const route257: RouteModuleLoader = () => import("@/routes/support.inquiries.disclosure")
const route266: RouteModuleLoader = () => import("@/routes/system.accounts")
const route265: RouteModuleLoader = () => import("@/routes/system.accounts.$accountId")
const route260: RouteModuleLoader = () => import("@/routes/system.accounts.$accountId.identities")
const route259: RouteModuleLoader = () =>
  import("@/routes/system.accounts.$accountId.identities.$identityId")
const route261: RouteModuleLoader = () =>
  import("@/routes/system.accounts.$accountId.passkey-enrollments")
const route262: RouteModuleLoader = () =>
  import("@/routes/system.accounts.$accountId.password-credentials")
const route264: RouteModuleLoader = () =>
  import("@/routes/system.accounts.$accountId.role-bindings")
const route263: RouteModuleLoader = () =>
  import("@/routes/system.accounts.$accountId.role-bindings.$bindingId")
const route271: RouteModuleLoader = () => import("@/routes/system.attachments")
const route269: RouteModuleLoader = () => import("@/routes/system.attachments.$attachmentId")
const route268: RouteModuleLoader = () =>
  import("@/routes/system.attachments.$attachmentId.preservations")
const route267: RouteModuleLoader = () =>
  import("@/routes/system.attachments.$attachmentId.preservations.$preservationId.release")
const route270: RouteModuleLoader = () => import("@/routes/system.attachments.purge-unlinked")
const route272: RouteModuleLoader = () => import("@/routes/system.audit-disclosure-policies")
const route274: RouteModuleLoader = () => import("@/routes/system.audit-events")
const route273: RouteModuleLoader = () => import("@/routes/system.audit-events.$eventId")
const route275: RouteModuleLoader = () => import("@/routes/system.auth.password.reset")
const route276: RouteModuleLoader = () => import("@/routes/system.batch-jobs")
const route277: RouteModuleLoader = () => import("@/routes/system.bootstrap")
const route279: RouteModuleLoader = () => import("@/routes/system.connectors")
const route278: RouteModuleLoader = () => import("@/routes/system.connectors.$connectorId")
const route280: RouteModuleLoader = () => import("@/routes/system.health")
const route281: RouteModuleLoader = () => import("@/routes/system.machine-sessions")
const route283: RouteModuleLoader = () => import("@/routes/system.notifications")
const route282: RouteModuleLoader = () => import("@/routes/system.notifications.$notification")
const route284: RouteModuleLoader = () => import("@/routes/system.notifications.unread-count")
const route285: RouteModuleLoader = () => import("@/routes/system.passkey-recoveries")
const route286: RouteModuleLoader = () => import("@/routes/system.permission-definitions")
const route290: RouteModuleLoader = () => import("@/routes/system.principals")
const route289: RouteModuleLoader = () => import("@/routes/system.principals.$principalId")
const route288: RouteModuleLoader = () =>
  import("@/routes/system.principals.$principalId.machine-credentials")
const route287: RouteModuleLoader = () =>
  import("@/routes/system.principals.$principalId.machine-credentials.$credentialId")
const route291: RouteModuleLoader = () =>
  import("@/routes/system.proposals.$number.versions.$version")
const route293: RouteModuleLoader = () => import("@/routes/system.roles")
const route292: RouteModuleLoader = () => import("@/routes/system.roles.$roleId")
const route294: RouteModuleLoader = () => import("@/routes/system.step-up-grants")
const route296: RouteModuleLoader = () => import("@/routes/talent.development")
const route295: RouteModuleLoader = () => import("@/routes/talent.development.$development")
const route298: RouteModuleLoader = () => import("@/routes/talent.meetings")
const route297: RouteModuleLoader = () => import("@/routes/talent.meetings.$meeting")
const route300: RouteModuleLoader = () => import("@/routes/talent.recognition")
const route299: RouteModuleLoader = () => import("@/routes/talent.recognition.$recognition")
const route301: RouteModuleLoader = () => import("@/routes/talent.recruitments.applications")
const route302: RouteModuleLoader = () => import("@/routes/talent.recruitments.erasures")
const route303: RouteModuleLoader = () => import("@/routes/talent.recruitments.postings")
const route305: RouteModuleLoader = () => import("@/routes/talent.responses")
const route304: RouteModuleLoader = () => import("@/routes/talent.responses.$response")
const route307: RouteModuleLoader = () => import("@/routes/talent.reviews.cycles")
const route306: RouteModuleLoader = () => import("@/routes/talent.reviews.cycles.$cycle")
const route311: RouteModuleLoader = () => import("@/routes/talent.reviews.sheets")
const route310: RouteModuleLoader = () => import("@/routes/talent.reviews.sheets.$sheet")
const route308: RouteModuleLoader = () => import("@/routes/talent.reviews.sheets.$sheet.commands")
const route309: RouteModuleLoader = () => import("@/routes/talent.reviews.sheets.$sheet.history")
const route313: RouteModuleLoader = () => import("@/routes/talent.surveys")
const route312: RouteModuleLoader = () => import("@/routes/talent.surveys.$survey")
const route316: RouteModuleLoader = () => import("@/routes/work.plans.phases")
const route315: RouteModuleLoader = () => import("@/routes/work.plans.phases.$phase")
const route314: RouteModuleLoader = () => import("@/routes/work.plans.phases.$phase.impact")
const route318: RouteModuleLoader = () => import("@/routes/work.plans.reports")
const route317: RouteModuleLoader = () => import("@/routes/work.plans.reports.$report")
const route320: RouteModuleLoader = () => import("@/routes/work.projects")
const route319: RouteModuleLoader = () => import("@/routes/work.projects.$record")
const route323: RouteModuleLoader = () => import("@/routes/work.routines.definitions")
const route322: RouteModuleLoader = () => import("@/routes/work.routines.definitions.$slug")
const route321: RouteModuleLoader = () =>
  import("@/routes/work.routines.definitions.$slug.replacement")
const route325: RouteModuleLoader = () => import("@/routes/work.routines.runs")
const route324: RouteModuleLoader = () => import("@/routes/work.routines.runs.$run")
const route337: RouteModuleLoader = () => import("@/routes/work.tasks")
const route336: RouteModuleLoader = () => import("@/routes/work.tasks.$task")
const route326: RouteModuleLoader = () => import("@/routes/work.tasks.$task.accept")
const route327: RouteModuleLoader = () => import("@/routes/work.tasks.$task.approve")
const route328: RouteModuleLoader = () => import("@/routes/work.tasks.$task.cancel")
const route329: RouteModuleLoader = () => import("@/routes/work.tasks.$task.evidence.$attachmentId")
const route332: RouteModuleLoader = () => import("@/routes/work.tasks.$task.handovers")
const route330: RouteModuleLoader = () => import("@/routes/work.tasks.$task.handovers.accept")
const route331: RouteModuleLoader = () => import("@/routes/work.tasks.$task.handovers.decline")
const route333: RouteModuleLoader = () => import("@/routes/work.tasks.$task.history")
const route334: RouteModuleLoader = () => import("@/routes/work.tasks.$task.results")
const route335: RouteModuleLoader = () => import("@/routes/work.tasks.$task.return")

const ROUTES: ReadonlyArray<readonly [RouteMethod, string, RouteModuleLoader]> = [
  ["GET", "/accounting/budgets", route2],
  ["POST", "/accounting/budgets", route2],
  ["DELETE", "/accounting/budgets/:budget", route0],
  ["GET", "/accounting/budgets/:budget/variance", route1],
  ["GET", "/accounting/expenses", route4],
  ["POST", "/accounting/expenses", route4],
  ["GET", "/accounting/expenses/:expense/revisions/:revision/evidence/:attachmentId", route3],
  ["GET", "/accounting/fixed-assets", route8],
  ["POST", "/accounting/fixed-assets", route8],
  ["GET", "/accounting/fixed-assets/property-tax", route6],
  ["GET", "/accounting/fixed-assets/runs", route7],
  ["POST", "/accounting/fixed-assets/runs", route7],
  ["GET", "/accounting/fixed-assets/:asset/schedule", route5],
  ["GET", "/accounting/invoices", route11],
  ["POST", "/accounting/invoices", route11],
  ["GET", "/accounting/invoices/payments", route9],
  ["POST", "/accounting/invoices/payments", route9],
  ["GET", "/accounting/invoices/receivables", route10],
  ["GET", "/accounting/journals/accounts", route12],
  ["POST", "/accounting/journals/accounts", route12],
  ["GET", "/accounting/journals/entries", route14],
  ["POST", "/accounting/journals/entries", route14],
  [
    "GET",
    "/accounting/journals/entries/:entry/revisions/:revision/evidence/:attachmentId",
    route13,
  ],
  ["GET", "/accounting/journals/ledgers", route15],
  ["GET", "/accounting/journals/periods", route16],
  ["POST", "/accounting/journals/periods", route16],
  ["GET", "/accounting/journals/trial-balances", route17],
  ["POST", "/accounting/taxes/calculations", route18],
  ["POST", "/accounting/taxes/deductions", route19],
  ["GET", "/accounting/taxes/profiles", route20],
  ["POST", "/accounting/taxes/profiles", route20],
  ["GET", "/accounting/taxes/rules", route21],
  ["POST", "/app/collections", route26],
  ["POST", "/app/collections/exceptions", route22],
  ["POST", "/app/collections/grants", route23],
  ["POST", "/app/collections/inspect", route24],
  ["POST", "/app/collections/search", route25],
  ["GET", "/asset/bookings", route28],
  ["POST", "/asset/bookings", route28],
  ["DELETE", "/asset/bookings/:booking", route27],
  ["GET", "/asset/equipment", route30],
  ["POST", "/asset/equipment", route30],
  ["DELETE", "/asset/equipment/:equipment", route29],
  ["GET", "/asset/licenses", route34],
  ["POST", "/asset/licenses", route34],
  ["GET", "/asset/licenses/assignments", route33],
  ["POST", "/asset/licenses/assignments", route33],
  ["DELETE", "/asset/licenses/assignments/:assignment", route32],
  ["DELETE", "/asset/licenses/:license", route31],
  ["GET", "/asset/vehicles", route36],
  ["POST", "/asset/vehicles", route36],
  ["DELETE", "/asset/vehicles/:vehicle", route35],
  ["GET", "/attendance/leave", route37],
  ["POST", "/attendance/leave", route37],
  ["GET", "/attendance/schedules", route38],
  ["POST", "/attendance/schedules", route38],
  ["GET", "/attendance/shifts", route39],
  ["POST", "/attendance/shifts", route39],
  ["GET", "/catalog/offerings", route41],
  ["POST", "/catalog/offerings", route41],
  ["DELETE", "/catalog/offerings/:offering", route40],
  ["GET", "/catalog/price-lists", route43],
  ["POST", "/catalog/price-lists", route43],
  ["DELETE", "/catalog/price-lists/:priceList", route42],
  ["GET", "/commerce/activities", route47],
  ["POST", "/commerce/activities", route47],
  ["GET", "/commerce/activities/counts", route45],
  ["GET", "/commerce/activities/summaries", route46],
  ["DELETE", "/commerce/activities/:activity", route44],
  ["GET", "/commerce/contracts", route49],
  ["POST", "/commerce/contracts", route49],
  ["GET", "/commerce/contracts/:contract/revisions/:revision/documents/:attachmentId", route48],
  ["GET", "/commerce/inventory/items", route51],
  ["POST", "/commerce/inventory/items", route51],
  ["DELETE", "/commerce/inventory/items/:item", route50],
  ["GET", "/commerce/inventory/locations", route53],
  ["POST", "/commerce/inventory/locations", route53],
  ["DELETE", "/commerce/inventory/locations/:location", route52],
  ["GET", "/commerce/inventory/movements", route54],
  ["POST", "/commerce/inventory/movements", route54],
  ["GET", "/commerce/inventory/on-hand", route55],
  ["GET", "/commerce/inventory/stocktakes", route56],
  ["POST", "/commerce/inventory/stocktakes", route56],
  ["GET", "/commerce/inventory/valuation", route57],
  ["GET", "/commerce/opportunities", route61],
  ["POST", "/commerce/opportunities", route61],
  ["GET", "/commerce/opportunities/stages", route60],
  ["POST", "/commerce/opportunities/stages", route60],
  ["DELETE", "/commerce/opportunities/stages/:stage", route59],
  ["DELETE", "/commerce/opportunities/:opportunity", route58],
  ["GET", "/commerce/orders", route62],
  ["POST", "/commerce/orders", route62],
  ["GET", "/commerce/purchases", route63],
  ["POST", "/commerce/purchases", route63],
  ["GET", "/commerce/quotations", route64],
  ["POST", "/commerce/quotations", route64],
  ["GET", "/commerce/signatures", route66],
  ["POST", "/commerce/signatures", route66],
  ["GET", "/commerce/signatures/:signature/revisions/:revision/documents/:attachmentId", route65],
  ["GET", "/commerce/targets", route71],
  ["POST", "/commerce/targets", route71],
  ["GET", "/commerce/targets/snapshots", route70],
  ["POST", "/commerce/targets/snapshots", route70],
  ["DELETE", "/commerce/targets/snapshots/:snapshot", route69],
  ["DELETE", "/commerce/targets/:target", route68],
  ["GET", "/commerce/targets/:target/outlook", route67],
  ["GET", "/company/account-directory", route72],
  ["GET", "/company/account-employee-links", route73],
  ["POST", "/company/account-employee-links", route73],
  ["GET", "/company/application-requests", route82],
  ["POST", "/company/application-requests", route82],
  ["GET", "/company/application-requests/admin", route79],
  ["GET", "/company/application-requests/inbox", route80],
  ["GET", "/company/application-requests/me", route81],
  ["GET", "/company/application-requests/workflow-repairs", route83],
  ["GET", "/company/application-requests/:applicationRequest", route78],
  ["PUT", "/company/application-requests/:applicationRequest", route78],
  ["DELETE", "/company/application-requests/:applicationRequest", route78],
  ["POST", "/company/application-requests/:applicationRequest/approve", route74],
  ["POST", "/company/application-requests/:applicationRequest/reassign-workflow-step", route75],
  ["POST", "/company/application-requests/:applicationRequest/reject", route76],
  ["POST", "/company/application-requests/:applicationRequest/resubmit", route77],
  ["GET", "/company/application-templates", route86],
  ["POST", "/company/application-templates", route86],
  ["GET", "/company/application-templates/:code", route84],
  ["PUT", "/company/application-templates/:code", route84],
  ["DELETE", "/company/application-templates/:code", route84],
  ["GET", "/company/application-templates/:code/workflow", route85],
  ["PUT", "/company/application-templates/:code/workflow", route85],
  ["GET", "/company/approval-delegations", route88],
  ["POST", "/company/approval-delegations", route88],
  ["DELETE", "/company/approval-delegations/:approvalDelegation", route87],
  ["POST", "/company/audit-event-exports", route89],
  ["GET", "/company/audit-events", route91],
  ["GET", "/company/audit-events/:eventId", route90],
  ["POST", "/company/authority-resolutions", route92],
  ["POST", "/company/bootstrap", route93],
  ["GET", "/company/capabilities", route94],
  ["GET", "/company/changes", route95],
  ["GET", "/company/current-profile", route96],
  ["GET", "/company/dashboard", route98],
  ["GET", "/company/dashboard/management", route97],
  ["GET", "/company/definitions", route99],
  ["POST", "/company/definitions", route99],
  ["GET", "/company/employee-directory", route101],
  ["GET", "/company/employee-directory/:code", route100],
  ["PUT", "/company/employee-directory/:code", route100],
  ["GET", "/company/employee-lifecycle/:code/events", route102],
  ["GET", "/company/employee-lifecycle/:code/state", route103],
  ["POST", "/company/employee-registrations", route104],
  ["GET", "/company/employees", route105],
  ["POST", "/company/employees", route105],
  ["GET", "/company/employment-start-corrections", route106],
  ["POST", "/company/employment-start-corrections", route106],
  ["GET", "/company/employments", route107],
  ["POST", "/company/employments", route107],
  ["POST", "/company/external-identity-imports", route108],
  ["GET", "/company/features", route109],
  ["GET", "/company/grade-assignment-history", route110],
  ["GET", "/company/inbox/counts", route111],
  ["GET", "/company/my-direct-reports", route112],
  ["GET", "/company/my-organization-units", route113],
  ["GET", "/company/my-profile", route114],
  ["PUT", "/company/my-profile", route114],
  ["GET", "/company/my-unit-access", route115],
  ["POST", "/company/notifications", route116],
  ["GET", "/company/officers", route117],
  ["POST", "/company/officers", route117],
  ["POST", "/company/organization-changes", route118],
  ["GET", "/company/organization-profile", route119],
  ["PUT", "/company/organization-profile", route119],
  ["GET", "/company/organization-snapshots", route120],
  ["GET", "/company/organization-tree", route121],
  ["GET", "/company/organization-units", route124],
  ["POST", "/company/organization-units", route124],
  ["GET", "/company/organization-units/:code", route123],
  ["PUT", "/company/organization-units/:code", route123],
  ["DELETE", "/company/organization-units/:code", route123],
  ["GET", "/company/organization-units/:code/members", route122],
  ["GET", "/company/people", route125],
  ["POST", "/company/people", route125],
  ["GET", "/company/person-external-accounts", route126],
  ["POST", "/company/person-external-accounts", route126],
  ["POST", "/company/personal-data-erasure-requests", route128],
  ["POST", "/company/personal-data-erasure-requests/:personalDataErasureRequest/execute", route127],
  ["GET", "/company/personnel-action-events", route129],
  ["POST", "/company/personnel-action-executions", route130],
  ["GET", "/company/personnel-action-requests", route131],
  ["POST", "/company/personnel-action-requests", route131],
  ["GET", "/company/personnel-actions", route132],
  ["GET", "/company/personnel-annotations", route133],
  ["GET", "/company/profile", route134],
  ["POST", "/company/profile", route134],
  ["GET", "/company/reporting-lines/:employeeCode", route135],
  ["GET", "/company/resource-history/:type/:resource", route136],
  ["GET", "/company/unit-roles", route137],
  ["GET", "/company/units", route142],
  ["POST", "/company/units", route142],
  ["GET", "/company/units/:unit", route141],
  ["PUT", "/company/units/:unit", route141],
  ["PUT", "/company/units/:unit/members/:account", route138],
  ["DELETE", "/company/units/:unit/members/:account", route138],
  ["PUT", "/company/units/:unit/privacy", route139],
  ["PUT", "/company/units/:unit/roles/:role", route140],
  ["DELETE", "/company/units/:unit/roles/:role", route140],
  ["GET", "/compliance/incident-deadlines", route143],
  ["GET", "/compliance/incidents", route149],
  ["POST", "/compliance/incidents", route149],
  ["GET", "/compliance/incidents/:incident", route148],
  ["GET", "/compliance/incidents/:incident/entries", route144],
  ["POST", "/compliance/incidents/:incident/entries", route144],
  ["POST", "/compliance/incidents/:incident/judgments", route145],
  ["POST", "/compliance/incidents/:incident/reminders", route146],
  ["POST", "/compliance/incidents/:incident/reports", route147],
  ["GET", "/compliance/privacy-notices", route150],
  ["POST", "/compliance/privacy-notices", route150],
  ["GET", "/compliance/privacy-provisions", route151],
  ["POST", "/compliance/privacy-provisions", route151],
  ["GET", "/compliance/privacy-requests", route156],
  ["POST", "/compliance/privacy-requests", route156],
  ["GET", "/compliance/privacy-requests/:privacyRequest/actions", route152],
  ["POST", "/compliance/privacy-requests/:privacyRequest/actions", route152],
  ["POST", "/compliance/privacy-requests/:privacyRequest/disclosures", route153],
  ["POST", "/compliance/privacy-requests/:privacyRequest/erasures", route154],
  ["GET", "/compliance/privacy-requests/:privacyRequest/verifications", route155],
  ["POST", "/compliance/privacy-requests/:privacyRequest/verifications", route155],
  ["GET", "/compliance/whistleblowing-access-events", route157],
  ["GET", "/compliance/whistleblowing-designations", route158],
  ["POST", "/compliance/whistleblowing-designations", route158],
  ["POST", "/compliance/whistleblowing-entries", route159],
  ["GET", "/compliance/whistleblowing-exclusions", route160],
  ["POST", "/compliance/whistleblowing-exclusions", route160],
  ["POST", "/compliance/whistleblowing-follow-ups", route161],
  ["GET", "/compliance/whistleblowing-handlers", route162],
  ["GET", "/compliance/whistleblowing-notices", route163],
  ["POST", "/compliance/whistleblowing-notices", route163],
  ["GET", "/compliance/whistleblowing-report-contents", route164],
  ["POST", "/compliance/whistleblowing-report-revisions", route165],
  ["GET", "/compliance/whistleblowing-reports", route166],
  ["POST", "/compliance/whistleblowing-submissions", route167],
  ["GET", "/compliance/whistleblowing-summaries", route168],
  ["GET", "/external/affiliations", route174],
  ["POST", "/external/affiliations", route174],
  ["DELETE", "/external/affiliations/:affiliation", route173],
  ["GET", "/external/affiliations/:affiliation/notes", route170],
  ["POST", "/external/affiliations/:affiliation/notes", route170],
  ["DELETE", "/external/affiliations/:affiliation/notes/:note", route169],
  ["GET", "/external/affiliations/:affiliation/roles", route172],
  ["POST", "/external/affiliations/:affiliation/roles", route172],
  ["DELETE", "/external/affiliations/:affiliation/roles/:role", route171],
  ["GET", "/external/bank-accounts", route176],
  ["POST", "/external/bank-accounts", route176],
  ["DELETE", "/external/bank-accounts/:bankAccount", route175],
  ["GET", "/external/contacts", route178],
  ["POST", "/external/contacts", route178],
  ["DELETE", "/external/contacts/:contact", route177],
  ["GET", "/external/counterparties", route180],
  ["POST", "/external/counterparties", route180],
  ["DELETE", "/external/counterparties/:counterparty", route179],
  ["GET", "/external/credit-limits", route182],
  ["POST", "/external/credit-limits", route182],
  ["GET", "/external/credit-limits/effective", route181],
  ["GET", "/external/organizations", route190],
  ["POST", "/external/organizations", route190],
  ["POST", "/external/organizations/registrations", route189],
  ["DELETE", "/external/organizations/:organization", route188],
  ["GET", "/external/organizations/:organization/chart", route183],
  ["GET", "/external/organizations/:organization/departments", route185],
  ["POST", "/external/organizations/:organization/departments", route185],
  ["DELETE", "/external/organizations/:organization/departments/:department", route184],
  ["GET", "/external/organizations/:organization/notes", route187],
  ["POST", "/external/organizations/:organization/notes", route187],
  ["DELETE", "/external/organizations/:organization/notes/:note", route186],
  ["GET", "/external/people", route195],
  ["POST", "/external/people", route195],
  ["POST", "/external/people/registrations", route194],
  ["DELETE", "/external/people/:person", route193],
  ["GET", "/external/people/:person/notes", route192],
  ["POST", "/external/people/:person/notes", route192],
  ["DELETE", "/external/people/:person/notes/:note", route191],
  ["GET", "/external/screenings", route197],
  ["POST", "/external/screenings", route197],
  ["DELETE", "/external/screenings/:screening", route196],
  ["GET", "/goal/objectives", route203],
  ["POST", "/goal/objectives", route203],
  ["GET", "/goal/objectives/indicators", route200],
  ["POST", "/goal/objectives/indicators", route200],
  ["DELETE", "/goal/objectives/indicators/:indicator", route199],
  ["GET", "/goal/objectives/measurements", route202],
  ["POST", "/goal/objectives/measurements", route202],
  ["DELETE", "/goal/objectives/measurements/:measurement", route201],
  ["DELETE", "/goal/objectives/:objective", route198],
  ["GET", "/governance/meetings", route208],
  ["POST", "/governance/meetings", route208],
  ["GET", "/governance/meetings/:meeting", route207],
  ["POST", "/governance/meetings/:meeting/minutes", route204],
  ["POST", "/governance/meetings/:meeting/resolutions", route205],
  ["POST", "/governance/meetings/:meeting/signatures", route206],
  ["GET", "/governance/regulations", route213],
  ["POST", "/governance/regulations", route213],
  ["GET", "/governance/regulations/effective", route212],
  ["GET", "/governance/regulations/:regulation/acknowledgments", route209],
  ["POST", "/governance/regulations/:regulation/acknowledgments", route209],
  ["GET", "/governance/regulations/:regulation/events", route210],
  ["POST", "/governance/regulations/:regulation/events", route210],
  [
    "GET",
    "/governance/regulations/:regulation/revisions/:revision/documents/:attachmentId",
    route211,
  ],
  ["GET", "/governance/resolution-articles", route214],
  ["POST", "/governance/resolution-articles", route214],
  ["GET", "/governance/resolution-inspections", route215],
  ["POST", "/governance/resolution-inspections", route215],
  ["GET", "/governance/shareholder-classes", route216],
  ["POST", "/governance/shareholder-classes", route216],
  ["GET", "/governance/shareholder-inspections", route217],
  ["POST", "/governance/shareholder-inspections", route217],
  ["GET", "/governance/shareholder-movements", route218],
  ["POST", "/governance/shareholder-movements", route218],
  ["GET", "/governance/shareholder-register", route219],
  ["GET", "/governance/shareholders", route222],
  ["POST", "/governance/shareholders", route222],
  ["GET", "/governance/shareholders/:shareholder", route221],
  ["POST", "/governance/shareholders/:shareholder/links", route220],
  ["GET", "/governance/written-resolutions", route225],
  ["POST", "/governance/written-resolutions", route225],
  ["GET", "/governance/written-resolutions/:writtenResolution", route224],
  ["POST", "/governance/written-resolutions/:writtenResolution/consents", route223],
  ["GET", "/knowledge/announcements", route229],
  ["POST", "/knowledge/announcements", route229],
  ["DELETE", "/knowledge/announcements/:announcement", route228],
  ["GET", "/knowledge/announcements/:announcement/acknowledgments", route226],
  ["POST", "/knowledge/announcements/:announcement/acknowledgments", route226],
  ["POST", "/knowledge/announcements/:announcement/reminders", route227],
  ["GET", "/knowledge/documents", route231],
  ["POST", "/knowledge/documents", route231],
  ["DELETE", "/knowledge/documents/:document", route230],
  ["GET", "/marketing/campaigns", route237],
  ["POST", "/marketing/campaigns", route237],
  ["GET", "/marketing/campaigns/members", route235],
  ["POST", "/marketing/campaigns/members", route235],
  ["POST", "/marketing/campaigns/members/additions", route234],
  ["GET", "/marketing/campaigns/summaries", route236],
  ["DELETE", "/marketing/campaigns/:campaign", route233],
  ["DELETE", "/marketing/campaigns/:campaign/members/:type/:record", route232],
  ["GET", "/marketing/leads", route239],
  ["POST", "/marketing/leads", route239],
  ["DELETE", "/marketing/leads/:lead", route238],
  ["GET", "/safety/accidents", route241],
  ["POST", "/safety/accidents", route241],
  ["GET", "/safety/accidents/reports", route240],
  ["POST", "/safety/accidents/reports", route240],
  ["GET", "/safety/committees", route243],
  ["POST", "/safety/committees", route243],
  ["GET", "/safety/committees/meetings", route242],
  ["POST", "/safety/committees/meetings", route242],
  ["GET", "/safety/driving/alcohol-checks", route244],
  ["POST", "/safety/driving/alcohol-checks", route244],
  ["GET", "/safety/driving/detectors", route245],
  ["POST", "/safety/driving/detectors", route245],
  ["GET", "/safety/driving/logs", route246],
  ["POST", "/safety/driving/logs", route246],
  ["GET", "/safety/driving/maintenances", route247],
  ["POST", "/safety/driving/maintenances", route247],
  ["GET", "/safety/driving/managers", route248],
  ["POST", "/safety/driving/managers", route248],
  ["GET", "/safety/health/access-events", route249],
  ["GET", "/safety/health/designations", route250],
  ["POST", "/safety/health/designations", route250],
  ["GET", "/safety/health/records", route252],
  ["POST", "/safety/health/records", route252],
  ["GET", "/safety/health/records/:record", route251],
  ["GET", "/support/inquiries", route258],
  ["POST", "/support/inquiries", route258],
  ["GET", "/support/inquiries/disclosure", route257],
  ["GET", "/support/inquiries/:inquiry/entries", route253],
  ["POST", "/support/inquiries/:inquiry/entries", route253],
  ["POST", "/support/inquiries/:inquiry/erasure", route254],
  ["GET", "/support/inquiries/:inquiry/harassment", route255],
  ["POST", "/support/inquiries/:inquiry/harassment", route255],
  ["GET", "/support/inquiries/:inquiry/links", route256],
  ["POST", "/support/inquiries/:inquiry/links", route256],
  ["GET", "/system/accounts", route266],
  ["POST", "/system/accounts", route266],
  ["GET", "/system/accounts/:accountId", route265],
  ["PATCH", "/system/accounts/:accountId", route265],
  ["GET", "/system/accounts/:accountId/identities", route260],
  ["POST", "/system/accounts/:accountId/identities", route260],
  ["GET", "/system/accounts/:accountId/identities/:identityId", route259],
  ["DELETE", "/system/accounts/:accountId/identities/:identityId", route259],
  ["POST", "/system/accounts/:accountId/passkey-enrollments", route261],
  ["PATCH", "/system/accounts/:accountId/password-credentials", route262],
  ["GET", "/system/accounts/:accountId/role-bindings", route264],
  ["POST", "/system/accounts/:accountId/role-bindings", route264],
  ["DELETE", "/system/accounts/:accountId/role-bindings/:bindingId", route263],
  ["POST", "/system/attachments", route271],
  ["POST", "/system/attachments/purge-unlinked", route270],
  ["GET", "/system/attachments/:attachmentId", route269],
  ["GET", "/system/attachments/:attachmentId/preservations", route268],
  ["POST", "/system/attachments/:attachmentId/preservations", route268],
  ["POST", "/system/attachments/:attachmentId/preservations/:preservationId/release", route267],
  ["GET", "/system/audit-disclosure-policies", route272],
  ["POST", "/system/audit-disclosure-policies", route272],
  ["GET", "/system/audit-events", route274],
  ["GET", "/system/audit-events/:eventId", route273],
  ["POST", "/system/auth/password/reset", route275],
  ["PATCH", "/system/auth/password/reset", route275],
  ["GET", "/system/batch-jobs", route276],
  ["POST", "/system/bootstrap", route277],
  ["GET", "/system/connectors", route279],
  ["POST", "/system/connectors", route279],
  ["PATCH", "/system/connectors/:connectorId", route278],
  ["GET", "/system/health", route280],
  ["POST", "/system/machine-sessions", route281],
  ["GET", "/system/notifications", route283],
  ["POST", "/system/notifications", route283],
  ["PATCH", "/system/notifications", route283],
  ["GET", "/system/notifications/unread-count", route284],
  ["GET", "/system/notifications/:notification", route282],
  ["PATCH", "/system/notifications/:notification", route282],
  ["DELETE", "/system/notifications/:notification", route282],
  ["POST", "/system/passkey-recoveries", route285],
  ["GET", "/system/permission-definitions", route286],
  ["GET", "/system/principals", route290],
  ["POST", "/system/principals", route290],
  ["GET", "/system/principals/:principalId", route289],
  ["PATCH", "/system/principals/:principalId", route289],
  ["GET", "/system/principals/:principalId/machine-credentials", route288],
  ["POST", "/system/principals/:principalId/machine-credentials", route288],
  ["DELETE", "/system/principals/:principalId/machine-credentials/:credentialId", route287],
  ["GET", "/system/proposals/:number/versions/:version", route291],
  ["GET", "/system/roles", route293],
  ["POST", "/system/roles", route293],
  ["GET", "/system/roles/:roleId", route292],
  ["PATCH", "/system/roles/:roleId", route292],
  ["DELETE", "/system/roles/:roleId", route292],
  ["POST", "/system/step-up-grants", route294],
  ["GET", "/talent/development", route296],
  ["POST", "/talent/development", route296],
  ["DELETE", "/talent/development/:development", route295],
  ["GET", "/talent/meetings", route298],
  ["POST", "/talent/meetings", route298],
  ["DELETE", "/talent/meetings/:meeting", route297],
  ["GET", "/talent/recognition", route300],
  ["POST", "/talent/recognition", route300],
  ["DELETE", "/talent/recognition/:recognition", route299],
  ["GET", "/talent/recruitments/applications", route301],
  ["POST", "/talent/recruitments/applications", route301],
  ["GET", "/talent/recruitments/erasures", route302],
  ["POST", "/talent/recruitments/erasures", route302],
  ["GET", "/talent/recruitments/postings", route303],
  ["POST", "/talent/recruitments/postings", route303],
  ["GET", "/talent/responses", route305],
  ["POST", "/talent/responses", route305],
  ["DELETE", "/talent/responses/:response", route304],
  ["GET", "/talent/reviews/cycles", route307],
  ["POST", "/talent/reviews/cycles", route307],
  ["GET", "/talent/reviews/cycles/:cycle", route306],
  ["GET", "/talent/reviews/sheets", route311],
  ["POST", "/talent/reviews/sheets", route311],
  ["GET", "/talent/reviews/sheets/:sheet", route310],
  ["POST", "/talent/reviews/sheets/:sheet/commands", route308],
  ["GET", "/talent/reviews/sheets/:sheet/history", route309],
  ["GET", "/talent/surveys", route313],
  ["POST", "/talent/surveys", route313],
  ["DELETE", "/talent/surveys/:survey", route312],
  ["GET", "/work/plans/phases", route316],
  ["POST", "/work/plans/phases", route316],
  ["DELETE", "/work/plans/phases/:phase", route315],
  ["GET", "/work/plans/phases/:phase/impact", route314],
  ["GET", "/work/plans/reports", route318],
  ["POST", "/work/plans/reports", route318],
  ["DELETE", "/work/plans/reports/:report", route317],
  ["GET", "/work/projects", route320],
  ["POST", "/work/projects", route320],
  ["DELETE", "/work/projects/:record", route319],
  ["GET", "/work/routines/definitions", route323],
  ["POST", "/work/routines/definitions", route323],
  ["DELETE", "/work/routines/definitions/:slug", route322],
  ["POST", "/work/routines/definitions/:slug/replacement", route321],
  ["GET", "/work/routines/runs", route325],
  ["POST", "/work/routines/runs", route325],
  ["DELETE", "/work/routines/runs/:run", route324],
  ["GET", "/work/tasks", route337],
  ["POST", "/work/tasks", route337],
  ["GET", "/work/tasks/:task", route336],
  ["DELETE", "/work/tasks/:task", route336],
  ["POST", "/work/tasks/:task/accept", route326],
  ["POST", "/work/tasks/:task/approve", route327],
  ["POST", "/work/tasks/:task/cancel", route328],
  ["GET", "/work/tasks/:task/evidence/:attachmentId", route329],
  ["POST", "/work/tasks/:task/handovers", route332],
  ["POST", "/work/tasks/:task/handovers/accept", route330],
  ["POST", "/work/tasks/:task/handovers/decline", route331],
  ["GET", "/work/tasks/:task/history", route333],
  ["POST", "/work/tasks/:task/results", route334],
  ["POST", "/work/tasks/:task/return", route335],
]

export function createRuntimeApp() {
  const app = createAppBase()
  for (const [method, path, load] of ROUTES) {
    app.on(method, path, lazyRouteHandlers(load, method, path))
  }
  return app
}
