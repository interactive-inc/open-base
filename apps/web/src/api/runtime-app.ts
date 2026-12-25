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
const route69: RouteModuleLoader = () => import("@/routes/commerce.targets")
const route66: RouteModuleLoader = () => import("@/routes/commerce.targets.$target")
const route65: RouteModuleLoader = () => import("@/routes/commerce.targets.$target.outlook")
const route68: RouteModuleLoader = () => import("@/routes/commerce.targets.snapshots")
const route67: RouteModuleLoader = () => import("@/routes/commerce.targets.snapshots.$snapshot")
const route70: RouteModuleLoader = () => import("@/routes/company.account-directory")
const route71: RouteModuleLoader = () => import("@/routes/company.account-employee-links")
const route80: RouteModuleLoader = () => import("@/routes/company.application-requests")
const route76: RouteModuleLoader = () =>
  import("@/routes/company.application-requests.$applicationRequest")
const route72: RouteModuleLoader = () =>
  import("@/routes/company.application-requests.$applicationRequest.approve")
const route73: RouteModuleLoader = () =>
  import("@/routes/company.application-requests.$applicationRequest.reassign-workflow-step")
const route74: RouteModuleLoader = () =>
  import("@/routes/company.application-requests.$applicationRequest.reject")
const route75: RouteModuleLoader = () =>
  import("@/routes/company.application-requests.$applicationRequest.resubmit")
const route77: RouteModuleLoader = () => import("@/routes/company.application-requests.admin")
const route78: RouteModuleLoader = () => import("@/routes/company.application-requests.inbox")
const route79: RouteModuleLoader = () => import("@/routes/company.application-requests.me")
const route81: RouteModuleLoader = () =>
  import("@/routes/company.application-requests.workflow-repairs")
const route84: RouteModuleLoader = () => import("@/routes/company.application-templates")
const route82: RouteModuleLoader = () => import("@/routes/company.application-templates.$code")
const route83: RouteModuleLoader = () =>
  import("@/routes/company.application-templates.$code.workflow")
const route86: RouteModuleLoader = () => import("@/routes/company.approval-delegations")
const route85: RouteModuleLoader = () =>
  import("@/routes/company.approval-delegations.$approvalDelegation")
const route87: RouteModuleLoader = () => import("@/routes/company.audit-event-exports")
const route89: RouteModuleLoader = () => import("@/routes/company.audit-events")
const route88: RouteModuleLoader = () => import("@/routes/company.audit-events.$eventId")
const route90: RouteModuleLoader = () => import("@/routes/company.authority-resolutions")
const route91: RouteModuleLoader = () => import("@/routes/company.bootstrap")
const route92: RouteModuleLoader = () => import("@/routes/company.capabilities")
const route93: RouteModuleLoader = () => import("@/routes/company.changes")
const route94: RouteModuleLoader = () => import("@/routes/company.current-profile")
const route96: RouteModuleLoader = () => import("@/routes/company.dashboard")
const route95: RouteModuleLoader = () => import("@/routes/company.dashboard.management")
const route97: RouteModuleLoader = () => import("@/routes/company.definitions")
const route99: RouteModuleLoader = () => import("@/routes/company.employee-directory")
const route98: RouteModuleLoader = () => import("@/routes/company.employee-directory.$code")
const route100: RouteModuleLoader = () => import("@/routes/company.employee-lifecycle.$code.events")
const route101: RouteModuleLoader = () => import("@/routes/company.employee-lifecycle.$code.state")
const route102: RouteModuleLoader = () => import("@/routes/company.employee-registrations")
const route103: RouteModuleLoader = () => import("@/routes/company.employees")
const route104: RouteModuleLoader = () => import("@/routes/company.employment-start-corrections")
const route105: RouteModuleLoader = () => import("@/routes/company.employments")
const route106: RouteModuleLoader = () => import("@/routes/company.external-identity-imports")
const route107: RouteModuleLoader = () => import("@/routes/company.features")
const route108: RouteModuleLoader = () => import("@/routes/company.grade-assignment-history")
const route109: RouteModuleLoader = () => import("@/routes/company.inbox.counts")
const route110: RouteModuleLoader = () => import("@/routes/company.my-direct-reports")
const route111: RouteModuleLoader = () => import("@/routes/company.my-organization-units")
const route112: RouteModuleLoader = () => import("@/routes/company.my-profile")
const route113: RouteModuleLoader = () => import("@/routes/company.my-unit-access")
const route114: RouteModuleLoader = () => import("@/routes/company.notifications")
const route115: RouteModuleLoader = () => import("@/routes/company.officers")
const route116: RouteModuleLoader = () => import("@/routes/company.organization-changes")
const route117: RouteModuleLoader = () => import("@/routes/company.organization-profile")
const route118: RouteModuleLoader = () => import("@/routes/company.organization-snapshots")
const route119: RouteModuleLoader = () => import("@/routes/company.organization-tree")
const route122: RouteModuleLoader = () => import("@/routes/company.organization-units")
const route121: RouteModuleLoader = () => import("@/routes/company.organization-units.$code")
const route120: RouteModuleLoader = () =>
  import("@/routes/company.organization-units.$code.members")
const route123: RouteModuleLoader = () => import("@/routes/company.people")
const route124: RouteModuleLoader = () => import("@/routes/company.person-external-accounts")
const route126: RouteModuleLoader = () => import("@/routes/company.personal-data-erasure-requests")
const route125: RouteModuleLoader = () =>
  import("@/routes/company.personal-data-erasure-requests.$personalDataErasureRequest.execute")
const route127: RouteModuleLoader = () => import("@/routes/company.personnel-action-events")
const route128: RouteModuleLoader = () => import("@/routes/company.personnel-action-executions")
const route129: RouteModuleLoader = () => import("@/routes/company.personnel-action-requests")
const route130: RouteModuleLoader = () => import("@/routes/company.personnel-actions")
const route131: RouteModuleLoader = () => import("@/routes/company.personnel-annotations")
const route132: RouteModuleLoader = () => import("@/routes/company.profile")
const route133: RouteModuleLoader = () => import("@/routes/company.reporting-lines.$employeeCode")
const route134: RouteModuleLoader = () =>
  import("@/routes/company.resource-history.$type.$resource")
const route135: RouteModuleLoader = () => import("@/routes/company.unit-roles")
const route140: RouteModuleLoader = () => import("@/routes/company.units")
const route139: RouteModuleLoader = () => import("@/routes/company.units.$unit")
const route136: RouteModuleLoader = () => import("@/routes/company.units.$unit.members.$account")
const route137: RouteModuleLoader = () => import("@/routes/company.units.$unit.privacy")
const route138: RouteModuleLoader = () => import("@/routes/company.units.$unit.roles.$role")
const route141: RouteModuleLoader = () => import("@/routes/compliance.incident-deadlines")
const route147: RouteModuleLoader = () => import("@/routes/compliance.incidents")
const route146: RouteModuleLoader = () => import("@/routes/compliance.incidents.$incident")
const route142: RouteModuleLoader = () => import("@/routes/compliance.incidents.$incident.entries")
const route143: RouteModuleLoader = () =>
  import("@/routes/compliance.incidents.$incident.judgments")
const route144: RouteModuleLoader = () =>
  import("@/routes/compliance.incidents.$incident.reminders")
const route145: RouteModuleLoader = () => import("@/routes/compliance.incidents.$incident.reports")
const route148: RouteModuleLoader = () => import("@/routes/compliance.privacy-notices")
const route149: RouteModuleLoader = () => import("@/routes/compliance.privacy-provisions")
const route154: RouteModuleLoader = () => import("@/routes/compliance.privacy-requests")
const route150: RouteModuleLoader = () =>
  import("@/routes/compliance.privacy-requests.$privacyRequest.actions")
const route151: RouteModuleLoader = () =>
  import("@/routes/compliance.privacy-requests.$privacyRequest.disclosures")
const route152: RouteModuleLoader = () =>
  import("@/routes/compliance.privacy-requests.$privacyRequest.erasures")
const route153: RouteModuleLoader = () =>
  import("@/routes/compliance.privacy-requests.$privacyRequest.verifications")
const route155: RouteModuleLoader = () => import("@/routes/compliance.whistleblowing-access-events")
const route156: RouteModuleLoader = () => import("@/routes/compliance.whistleblowing-designations")
const route157: RouteModuleLoader = () => import("@/routes/compliance.whistleblowing-entries")
const route158: RouteModuleLoader = () => import("@/routes/compliance.whistleblowing-exclusions")
const route159: RouteModuleLoader = () => import("@/routes/compliance.whistleblowing-follow-ups")
const route160: RouteModuleLoader = () => import("@/routes/compliance.whistleblowing-handlers")
const route161: RouteModuleLoader = () => import("@/routes/compliance.whistleblowing-notices")
const route162: RouteModuleLoader = () =>
  import("@/routes/compliance.whistleblowing-report-contents")
const route163: RouteModuleLoader = () =>
  import("@/routes/compliance.whistleblowing-report-revisions")
const route164: RouteModuleLoader = () => import("@/routes/compliance.whistleblowing-reports")
const route165: RouteModuleLoader = () => import("@/routes/compliance.whistleblowing-submissions")
const route166: RouteModuleLoader = () => import("@/routes/compliance.whistleblowing-summaries")
const route172: RouteModuleLoader = () => import("@/routes/external.affiliations")
const route171: RouteModuleLoader = () => import("@/routes/external.affiliations.$affiliation")
const route168: RouteModuleLoader = () =>
  import("@/routes/external.affiliations.$affiliation.notes")
const route167: RouteModuleLoader = () =>
  import("@/routes/external.affiliations.$affiliation.notes.$note")
const route170: RouteModuleLoader = () =>
  import("@/routes/external.affiliations.$affiliation.roles")
const route169: RouteModuleLoader = () =>
  import("@/routes/external.affiliations.$affiliation.roles.$role")
const route174: RouteModuleLoader = () => import("@/routes/external.bank-accounts")
const route173: RouteModuleLoader = () => import("@/routes/external.bank-accounts.$bankAccount")
const route176: RouteModuleLoader = () => import("@/routes/external.contacts")
const route175: RouteModuleLoader = () => import("@/routes/external.contacts.$contact")
const route178: RouteModuleLoader = () => import("@/routes/external.counterparties")
const route177: RouteModuleLoader = () => import("@/routes/external.counterparties.$counterparty")
const route180: RouteModuleLoader = () => import("@/routes/external.credit-limits")
const route179: RouteModuleLoader = () => import("@/routes/external.credit-limits.effective")
const route188: RouteModuleLoader = () => import("@/routes/external.organizations")
const route186: RouteModuleLoader = () => import("@/routes/external.organizations.$organization")
const route181: RouteModuleLoader = () =>
  import("@/routes/external.organizations.$organization.chart")
const route183: RouteModuleLoader = () =>
  import("@/routes/external.organizations.$organization.departments")
const route182: RouteModuleLoader = () =>
  import("@/routes/external.organizations.$organization.departments.$department")
const route185: RouteModuleLoader = () =>
  import("@/routes/external.organizations.$organization.notes")
const route184: RouteModuleLoader = () =>
  import("@/routes/external.organizations.$organization.notes.$note")
const route187: RouteModuleLoader = () => import("@/routes/external.organizations.registrations")
const route193: RouteModuleLoader = () => import("@/routes/external.people")
const route191: RouteModuleLoader = () => import("@/routes/external.people.$person")
const route190: RouteModuleLoader = () => import("@/routes/external.people.$person.notes")
const route189: RouteModuleLoader = () => import("@/routes/external.people.$person.notes.$note")
const route192: RouteModuleLoader = () => import("@/routes/external.people.registrations")
const route195: RouteModuleLoader = () => import("@/routes/external.screenings")
const route194: RouteModuleLoader = () => import("@/routes/external.screenings.$screening")
const route201: RouteModuleLoader = () => import("@/routes/goal.objectives")
const route196: RouteModuleLoader = () => import("@/routes/goal.objectives.$objective")
const route198: RouteModuleLoader = () => import("@/routes/goal.objectives.indicators")
const route197: RouteModuleLoader = () => import("@/routes/goal.objectives.indicators.$indicator")
const route200: RouteModuleLoader = () => import("@/routes/goal.objectives.measurements")
const route199: RouteModuleLoader = () =>
  import("@/routes/goal.objectives.measurements.$measurement")
const route206: RouteModuleLoader = () => import("@/routes/governance.meetings")
const route205: RouteModuleLoader = () => import("@/routes/governance.meetings.$meeting")
const route202: RouteModuleLoader = () => import("@/routes/governance.meetings.$meeting.minutes")
const route203: RouteModuleLoader = () =>
  import("@/routes/governance.meetings.$meeting.resolutions")
const route204: RouteModuleLoader = () => import("@/routes/governance.meetings.$meeting.signatures")
const route211: RouteModuleLoader = () => import("@/routes/governance.regulations")
const route207: RouteModuleLoader = () =>
  import("@/routes/governance.regulations.$regulation.acknowledgments")
const route208: RouteModuleLoader = () =>
  import("@/routes/governance.regulations.$regulation.events")
const route209: RouteModuleLoader = () =>
  import("@/routes/governance.regulations.$regulation.revisions.$revision.documents.$attachmentId")
const route210: RouteModuleLoader = () => import("@/routes/governance.regulations.effective")
const route212: RouteModuleLoader = () => import("@/routes/governance.resolution-articles")
const route213: RouteModuleLoader = () => import("@/routes/governance.resolution-inspections")
const route214: RouteModuleLoader = () => import("@/routes/governance.shareholder-classes")
const route215: RouteModuleLoader = () => import("@/routes/governance.shareholder-inspections")
const route216: RouteModuleLoader = () => import("@/routes/governance.shareholder-movements")
const route217: RouteModuleLoader = () => import("@/routes/governance.shareholder-register")
const route220: RouteModuleLoader = () => import("@/routes/governance.shareholders")
const route219: RouteModuleLoader = () => import("@/routes/governance.shareholders.$shareholder")
const route218: RouteModuleLoader = () =>
  import("@/routes/governance.shareholders.$shareholder.links")
const route223: RouteModuleLoader = () => import("@/routes/governance.written-resolutions")
const route222: RouteModuleLoader = () =>
  import("@/routes/governance.written-resolutions.$writtenResolution")
const route221: RouteModuleLoader = () =>
  import("@/routes/governance.written-resolutions.$writtenResolution.consents")
const route227: RouteModuleLoader = () => import("@/routes/knowledge.announcements")
const route226: RouteModuleLoader = () => import("@/routes/knowledge.announcements.$announcement")
const route224: RouteModuleLoader = () =>
  import("@/routes/knowledge.announcements.$announcement.acknowledgments")
const route225: RouteModuleLoader = () =>
  import("@/routes/knowledge.announcements.$announcement.reminders")
const route229: RouteModuleLoader = () => import("@/routes/knowledge.documents")
const route228: RouteModuleLoader = () => import("@/routes/knowledge.documents.$document")
const route235: RouteModuleLoader = () => import("@/routes/marketing.campaigns")
const route231: RouteModuleLoader = () => import("@/routes/marketing.campaigns.$campaign")
const route230: RouteModuleLoader = () =>
  import("@/routes/marketing.campaigns.$campaign.members.$type.$record")
const route233: RouteModuleLoader = () => import("@/routes/marketing.campaigns.members")
const route232: RouteModuleLoader = () => import("@/routes/marketing.campaigns.members.additions")
const route234: RouteModuleLoader = () => import("@/routes/marketing.campaigns.summaries")
const route237: RouteModuleLoader = () => import("@/routes/marketing.leads")
const route236: RouteModuleLoader = () => import("@/routes/marketing.leads.$lead")
const route239: RouteModuleLoader = () => import("@/routes/safety.accidents")
const route238: RouteModuleLoader = () => import("@/routes/safety.accidents.reports")
const route241: RouteModuleLoader = () => import("@/routes/safety.committees")
const route240: RouteModuleLoader = () => import("@/routes/safety.committees.meetings")
const route242: RouteModuleLoader = () => import("@/routes/safety.driving.alcohol-checks")
const route243: RouteModuleLoader = () => import("@/routes/safety.driving.detectors")
const route244: RouteModuleLoader = () => import("@/routes/safety.driving.logs")
const route245: RouteModuleLoader = () => import("@/routes/safety.driving.maintenances")
const route246: RouteModuleLoader = () => import("@/routes/safety.driving.managers")
const route247: RouteModuleLoader = () => import("@/routes/safety.health.access-events")
const route248: RouteModuleLoader = () => import("@/routes/safety.health.designations")
const route250: RouteModuleLoader = () => import("@/routes/safety.health.records")
const route249: RouteModuleLoader = () => import("@/routes/safety.health.records.$record")
const route256: RouteModuleLoader = () => import("@/routes/support.inquiries")
const route251: RouteModuleLoader = () => import("@/routes/support.inquiries.$inquiry.entries")
const route252: RouteModuleLoader = () => import("@/routes/support.inquiries.$inquiry.erasure")
const route253: RouteModuleLoader = () => import("@/routes/support.inquiries.$inquiry.harassment")
const route254: RouteModuleLoader = () => import("@/routes/support.inquiries.$inquiry.links")
const route255: RouteModuleLoader = () => import("@/routes/support.inquiries.disclosure")
const route264: RouteModuleLoader = () => import("@/routes/system.accounts")
const route263: RouteModuleLoader = () => import("@/routes/system.accounts.$accountId")
const route258: RouteModuleLoader = () => import("@/routes/system.accounts.$accountId.identities")
const route257: RouteModuleLoader = () =>
  import("@/routes/system.accounts.$accountId.identities.$identityId")
const route259: RouteModuleLoader = () =>
  import("@/routes/system.accounts.$accountId.passkey-enrollments")
const route260: RouteModuleLoader = () =>
  import("@/routes/system.accounts.$accountId.password-credentials")
const route262: RouteModuleLoader = () =>
  import("@/routes/system.accounts.$accountId.role-bindings")
const route261: RouteModuleLoader = () =>
  import("@/routes/system.accounts.$accountId.role-bindings.$bindingId")
const route269: RouteModuleLoader = () => import("@/routes/system.attachments")
const route267: RouteModuleLoader = () => import("@/routes/system.attachments.$attachmentId")
const route266: RouteModuleLoader = () =>
  import("@/routes/system.attachments.$attachmentId.preservations")
const route265: RouteModuleLoader = () =>
  import("@/routes/system.attachments.$attachmentId.preservations.$preservationId.release")
const route268: RouteModuleLoader = () => import("@/routes/system.attachments.purge-unlinked")
const route270: RouteModuleLoader = () => import("@/routes/system.audit-disclosure-policies")
const route272: RouteModuleLoader = () => import("@/routes/system.audit-events")
const route271: RouteModuleLoader = () => import("@/routes/system.audit-events.$eventId")
const route273: RouteModuleLoader = () => import("@/routes/system.auth.password.reset")
const route274: RouteModuleLoader = () => import("@/routes/system.batch-jobs")
const route275: RouteModuleLoader = () => import("@/routes/system.bootstrap")
const route277: RouteModuleLoader = () => import("@/routes/system.connectors")
const route276: RouteModuleLoader = () => import("@/routes/system.connectors.$connectorId")
const route278: RouteModuleLoader = () => import("@/routes/system.health")
const route279: RouteModuleLoader = () => import("@/routes/system.machine-sessions")
const route281: RouteModuleLoader = () => import("@/routes/system.notifications")
const route280: RouteModuleLoader = () => import("@/routes/system.notifications.$notification")
const route282: RouteModuleLoader = () => import("@/routes/system.notifications.unread-count")
const route283: RouteModuleLoader = () => import("@/routes/system.passkey-recoveries")
const route284: RouteModuleLoader = () => import("@/routes/system.permission-definitions")
const route288: RouteModuleLoader = () => import("@/routes/system.principals")
const route287: RouteModuleLoader = () => import("@/routes/system.principals.$principalId")
const route286: RouteModuleLoader = () =>
  import("@/routes/system.principals.$principalId.machine-credentials")
const route285: RouteModuleLoader = () =>
  import("@/routes/system.principals.$principalId.machine-credentials.$credentialId")
const route289: RouteModuleLoader = () =>
  import("@/routes/system.proposals.$number.versions.$version")
const route291: RouteModuleLoader = () => import("@/routes/system.roles")
const route290: RouteModuleLoader = () => import("@/routes/system.roles.$roleId")
const route292: RouteModuleLoader = () => import("@/routes/system.step-up-grants")
const route294: RouteModuleLoader = () => import("@/routes/talent.development")
const route293: RouteModuleLoader = () => import("@/routes/talent.development.$development")
const route296: RouteModuleLoader = () => import("@/routes/talent.meetings")
const route295: RouteModuleLoader = () => import("@/routes/talent.meetings.$meeting")
const route298: RouteModuleLoader = () => import("@/routes/talent.recognition")
const route297: RouteModuleLoader = () => import("@/routes/talent.recognition.$recognition")
const route299: RouteModuleLoader = () => import("@/routes/talent.recruitments.applications")
const route300: RouteModuleLoader = () => import("@/routes/talent.recruitments.erasures")
const route301: RouteModuleLoader = () => import("@/routes/talent.recruitments.postings")
const route303: RouteModuleLoader = () => import("@/routes/talent.responses")
const route302: RouteModuleLoader = () => import("@/routes/talent.responses.$response")
const route305: RouteModuleLoader = () => import("@/routes/talent.reviews.cycles")
const route304: RouteModuleLoader = () => import("@/routes/talent.reviews.cycles.$cycle")
const route309: RouteModuleLoader = () => import("@/routes/talent.reviews.sheets")
const route308: RouteModuleLoader = () => import("@/routes/talent.reviews.sheets.$sheet")
const route306: RouteModuleLoader = () => import("@/routes/talent.reviews.sheets.$sheet.commands")
const route307: RouteModuleLoader = () => import("@/routes/talent.reviews.sheets.$sheet.history")
const route311: RouteModuleLoader = () => import("@/routes/talent.surveys")
const route310: RouteModuleLoader = () => import("@/routes/talent.surveys.$survey")
const route314: RouteModuleLoader = () => import("@/routes/work.plans.phases")
const route313: RouteModuleLoader = () => import("@/routes/work.plans.phases.$phase")
const route312: RouteModuleLoader = () => import("@/routes/work.plans.phases.$phase.impact")
const route316: RouteModuleLoader = () => import("@/routes/work.plans.reports")
const route315: RouteModuleLoader = () => import("@/routes/work.plans.reports.$report")
const route318: RouteModuleLoader = () => import("@/routes/work.projects")
const route317: RouteModuleLoader = () => import("@/routes/work.projects.$record")
const route321: RouteModuleLoader = () => import("@/routes/work.routines.definitions")
const route320: RouteModuleLoader = () => import("@/routes/work.routines.definitions.$slug")
const route319: RouteModuleLoader = () =>
  import("@/routes/work.routines.definitions.$slug.replacement")
const route323: RouteModuleLoader = () => import("@/routes/work.routines.runs")
const route322: RouteModuleLoader = () => import("@/routes/work.routines.runs.$run")
const route335: RouteModuleLoader = () => import("@/routes/work.tasks")
const route334: RouteModuleLoader = () => import("@/routes/work.tasks.$task")
const route324: RouteModuleLoader = () => import("@/routes/work.tasks.$task.accept")
const route325: RouteModuleLoader = () => import("@/routes/work.tasks.$task.approve")
const route326: RouteModuleLoader = () => import("@/routes/work.tasks.$task.cancel")
const route327: RouteModuleLoader = () => import("@/routes/work.tasks.$task.evidence.$attachmentId")
const route330: RouteModuleLoader = () => import("@/routes/work.tasks.$task.handovers")
const route328: RouteModuleLoader = () => import("@/routes/work.tasks.$task.handovers.accept")
const route329: RouteModuleLoader = () => import("@/routes/work.tasks.$task.handovers.decline")
const route331: RouteModuleLoader = () => import("@/routes/work.tasks.$task.history")
const route332: RouteModuleLoader = () => import("@/routes/work.tasks.$task.results")
const route333: RouteModuleLoader = () => import("@/routes/work.tasks.$task.return")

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
  ["GET", "/commerce/targets", route69],
  ["POST", "/commerce/targets", route69],
  ["GET", "/commerce/targets/snapshots", route68],
  ["POST", "/commerce/targets/snapshots", route68],
  ["DELETE", "/commerce/targets/snapshots/:snapshot", route67],
  ["DELETE", "/commerce/targets/:target", route66],
  ["GET", "/commerce/targets/:target/outlook", route65],
  ["GET", "/company/account-directory", route70],
  ["GET", "/company/account-employee-links", route71],
  ["POST", "/company/account-employee-links", route71],
  ["GET", "/company/application-requests", route80],
  ["POST", "/company/application-requests", route80],
  ["GET", "/company/application-requests/admin", route77],
  ["GET", "/company/application-requests/inbox", route78],
  ["GET", "/company/application-requests/me", route79],
  ["GET", "/company/application-requests/workflow-repairs", route81],
  ["GET", "/company/application-requests/:applicationRequest", route76],
  ["PUT", "/company/application-requests/:applicationRequest", route76],
  ["DELETE", "/company/application-requests/:applicationRequest", route76],
  ["POST", "/company/application-requests/:applicationRequest/approve", route72],
  ["POST", "/company/application-requests/:applicationRequest/reassign-workflow-step", route73],
  ["POST", "/company/application-requests/:applicationRequest/reject", route74],
  ["POST", "/company/application-requests/:applicationRequest/resubmit", route75],
  ["GET", "/company/application-templates", route84],
  ["POST", "/company/application-templates", route84],
  ["GET", "/company/application-templates/:code", route82],
  ["PUT", "/company/application-templates/:code", route82],
  ["DELETE", "/company/application-templates/:code", route82],
  ["GET", "/company/application-templates/:code/workflow", route83],
  ["PUT", "/company/application-templates/:code/workflow", route83],
  ["GET", "/company/approval-delegations", route86],
  ["POST", "/company/approval-delegations", route86],
  ["DELETE", "/company/approval-delegations/:approvalDelegation", route85],
  ["POST", "/company/audit-event-exports", route87],
  ["GET", "/company/audit-events", route89],
  ["GET", "/company/audit-events/:eventId", route88],
  ["POST", "/company/authority-resolutions", route90],
  ["POST", "/company/bootstrap", route91],
  ["GET", "/company/capabilities", route92],
  ["GET", "/company/changes", route93],
  ["GET", "/company/current-profile", route94],
  ["GET", "/company/dashboard", route96],
  ["GET", "/company/dashboard/management", route95],
  ["GET", "/company/definitions", route97],
  ["POST", "/company/definitions", route97],
  ["GET", "/company/employee-directory", route99],
  ["GET", "/company/employee-directory/:code", route98],
  ["PUT", "/company/employee-directory/:code", route98],
  ["GET", "/company/employee-lifecycle/:code/events", route100],
  ["GET", "/company/employee-lifecycle/:code/state", route101],
  ["POST", "/company/employee-registrations", route102],
  ["GET", "/company/employees", route103],
  ["POST", "/company/employees", route103],
  ["GET", "/company/employment-start-corrections", route104],
  ["POST", "/company/employment-start-corrections", route104],
  ["GET", "/company/employments", route105],
  ["POST", "/company/employments", route105],
  ["POST", "/company/external-identity-imports", route106],
  ["GET", "/company/features", route107],
  ["GET", "/company/grade-assignment-history", route108],
  ["GET", "/company/inbox/counts", route109],
  ["GET", "/company/my-direct-reports", route110],
  ["GET", "/company/my-organization-units", route111],
  ["GET", "/company/my-profile", route112],
  ["PUT", "/company/my-profile", route112],
  ["GET", "/company/my-unit-access", route113],
  ["POST", "/company/notifications", route114],
  ["GET", "/company/officers", route115],
  ["POST", "/company/officers", route115],
  ["POST", "/company/organization-changes", route116],
  ["GET", "/company/organization-profile", route117],
  ["PUT", "/company/organization-profile", route117],
  ["GET", "/company/organization-snapshots", route118],
  ["GET", "/company/organization-tree", route119],
  ["GET", "/company/organization-units", route122],
  ["POST", "/company/organization-units", route122],
  ["GET", "/company/organization-units/:code", route121],
  ["PUT", "/company/organization-units/:code", route121],
  ["DELETE", "/company/organization-units/:code", route121],
  ["GET", "/company/organization-units/:code/members", route120],
  ["GET", "/company/people", route123],
  ["POST", "/company/people", route123],
  ["GET", "/company/person-external-accounts", route124],
  ["POST", "/company/person-external-accounts", route124],
  ["POST", "/company/personal-data-erasure-requests", route126],
  ["POST", "/company/personal-data-erasure-requests/:personalDataErasureRequest/execute", route125],
  ["GET", "/company/personnel-action-events", route127],
  ["POST", "/company/personnel-action-executions", route128],
  ["GET", "/company/personnel-action-requests", route129],
  ["POST", "/company/personnel-action-requests", route129],
  ["GET", "/company/personnel-actions", route130],
  ["GET", "/company/personnel-annotations", route131],
  ["GET", "/company/profile", route132],
  ["POST", "/company/profile", route132],
  ["GET", "/company/reporting-lines/:employeeCode", route133],
  ["GET", "/company/resource-history/:type/:resource", route134],
  ["GET", "/company/unit-roles", route135],
  ["GET", "/company/units", route140],
  ["POST", "/company/units", route140],
  ["GET", "/company/units/:unit", route139],
  ["PUT", "/company/units/:unit", route139],
  ["PUT", "/company/units/:unit/members/:account", route136],
  ["DELETE", "/company/units/:unit/members/:account", route136],
  ["PUT", "/company/units/:unit/privacy", route137],
  ["PUT", "/company/units/:unit/roles/:role", route138],
  ["DELETE", "/company/units/:unit/roles/:role", route138],
  ["GET", "/compliance/incident-deadlines", route141],
  ["GET", "/compliance/incidents", route147],
  ["POST", "/compliance/incidents", route147],
  ["GET", "/compliance/incidents/:incident", route146],
  ["GET", "/compliance/incidents/:incident/entries", route142],
  ["POST", "/compliance/incidents/:incident/entries", route142],
  ["POST", "/compliance/incidents/:incident/judgments", route143],
  ["POST", "/compliance/incidents/:incident/reminders", route144],
  ["POST", "/compliance/incidents/:incident/reports", route145],
  ["GET", "/compliance/privacy-notices", route148],
  ["POST", "/compliance/privacy-notices", route148],
  ["GET", "/compliance/privacy-provisions", route149],
  ["POST", "/compliance/privacy-provisions", route149],
  ["GET", "/compliance/privacy-requests", route154],
  ["POST", "/compliance/privacy-requests", route154],
  ["GET", "/compliance/privacy-requests/:privacyRequest/actions", route150],
  ["POST", "/compliance/privacy-requests/:privacyRequest/actions", route150],
  ["POST", "/compliance/privacy-requests/:privacyRequest/disclosures", route151],
  ["POST", "/compliance/privacy-requests/:privacyRequest/erasures", route152],
  ["GET", "/compliance/privacy-requests/:privacyRequest/verifications", route153],
  ["POST", "/compliance/privacy-requests/:privacyRequest/verifications", route153],
  ["GET", "/compliance/whistleblowing-access-events", route155],
  ["GET", "/compliance/whistleblowing-designations", route156],
  ["POST", "/compliance/whistleblowing-designations", route156],
  ["POST", "/compliance/whistleblowing-entries", route157],
  ["GET", "/compliance/whistleblowing-exclusions", route158],
  ["POST", "/compliance/whistleblowing-exclusions", route158],
  ["POST", "/compliance/whistleblowing-follow-ups", route159],
  ["GET", "/compliance/whistleblowing-handlers", route160],
  ["GET", "/compliance/whistleblowing-notices", route161],
  ["POST", "/compliance/whistleblowing-notices", route161],
  ["GET", "/compliance/whistleblowing-report-contents", route162],
  ["POST", "/compliance/whistleblowing-report-revisions", route163],
  ["GET", "/compliance/whistleblowing-reports", route164],
  ["POST", "/compliance/whistleblowing-submissions", route165],
  ["GET", "/compliance/whistleblowing-summaries", route166],
  ["GET", "/external/affiliations", route172],
  ["POST", "/external/affiliations", route172],
  ["DELETE", "/external/affiliations/:affiliation", route171],
  ["GET", "/external/affiliations/:affiliation/notes", route168],
  ["POST", "/external/affiliations/:affiliation/notes", route168],
  ["DELETE", "/external/affiliations/:affiliation/notes/:note", route167],
  ["GET", "/external/affiliations/:affiliation/roles", route170],
  ["POST", "/external/affiliations/:affiliation/roles", route170],
  ["DELETE", "/external/affiliations/:affiliation/roles/:role", route169],
  ["GET", "/external/bank-accounts", route174],
  ["POST", "/external/bank-accounts", route174],
  ["DELETE", "/external/bank-accounts/:bankAccount", route173],
  ["GET", "/external/contacts", route176],
  ["POST", "/external/contacts", route176],
  ["DELETE", "/external/contacts/:contact", route175],
  ["GET", "/external/counterparties", route178],
  ["POST", "/external/counterparties", route178],
  ["DELETE", "/external/counterparties/:counterparty", route177],
  ["GET", "/external/credit-limits", route180],
  ["POST", "/external/credit-limits", route180],
  ["GET", "/external/credit-limits/effective", route179],
  ["GET", "/external/organizations", route188],
  ["POST", "/external/organizations", route188],
  ["POST", "/external/organizations/registrations", route187],
  ["DELETE", "/external/organizations/:organization", route186],
  ["GET", "/external/organizations/:organization/chart", route181],
  ["GET", "/external/organizations/:organization/departments", route183],
  ["POST", "/external/organizations/:organization/departments", route183],
  ["DELETE", "/external/organizations/:organization/departments/:department", route182],
  ["GET", "/external/organizations/:organization/notes", route185],
  ["POST", "/external/organizations/:organization/notes", route185],
  ["DELETE", "/external/organizations/:organization/notes/:note", route184],
  ["GET", "/external/people", route193],
  ["POST", "/external/people", route193],
  ["POST", "/external/people/registrations", route192],
  ["DELETE", "/external/people/:person", route191],
  ["GET", "/external/people/:person/notes", route190],
  ["POST", "/external/people/:person/notes", route190],
  ["DELETE", "/external/people/:person/notes/:note", route189],
  ["GET", "/external/screenings", route195],
  ["POST", "/external/screenings", route195],
  ["DELETE", "/external/screenings/:screening", route194],
  ["GET", "/goal/objectives", route201],
  ["POST", "/goal/objectives", route201],
  ["GET", "/goal/objectives/indicators", route198],
  ["POST", "/goal/objectives/indicators", route198],
  ["DELETE", "/goal/objectives/indicators/:indicator", route197],
  ["GET", "/goal/objectives/measurements", route200],
  ["POST", "/goal/objectives/measurements", route200],
  ["DELETE", "/goal/objectives/measurements/:measurement", route199],
  ["DELETE", "/goal/objectives/:objective", route196],
  ["GET", "/governance/meetings", route206],
  ["POST", "/governance/meetings", route206],
  ["GET", "/governance/meetings/:meeting", route205],
  ["POST", "/governance/meetings/:meeting/minutes", route202],
  ["POST", "/governance/meetings/:meeting/resolutions", route203],
  ["POST", "/governance/meetings/:meeting/signatures", route204],
  ["GET", "/governance/regulations", route211],
  ["POST", "/governance/regulations", route211],
  ["GET", "/governance/regulations/effective", route210],
  ["GET", "/governance/regulations/:regulation/acknowledgments", route207],
  ["POST", "/governance/regulations/:regulation/acknowledgments", route207],
  ["GET", "/governance/regulations/:regulation/events", route208],
  ["POST", "/governance/regulations/:regulation/events", route208],
  [
    "GET",
    "/governance/regulations/:regulation/revisions/:revision/documents/:attachmentId",
    route209,
  ],
  ["GET", "/governance/resolution-articles", route212],
  ["POST", "/governance/resolution-articles", route212],
  ["GET", "/governance/resolution-inspections", route213],
  ["POST", "/governance/resolution-inspections", route213],
  ["GET", "/governance/shareholder-classes", route214],
  ["POST", "/governance/shareholder-classes", route214],
  ["GET", "/governance/shareholder-inspections", route215],
  ["POST", "/governance/shareholder-inspections", route215],
  ["GET", "/governance/shareholder-movements", route216],
  ["POST", "/governance/shareholder-movements", route216],
  ["GET", "/governance/shareholder-register", route217],
  ["GET", "/governance/shareholders", route220],
  ["POST", "/governance/shareholders", route220],
  ["GET", "/governance/shareholders/:shareholder", route219],
  ["POST", "/governance/shareholders/:shareholder/links", route218],
  ["GET", "/governance/written-resolutions", route223],
  ["POST", "/governance/written-resolutions", route223],
  ["GET", "/governance/written-resolutions/:writtenResolution", route222],
  ["POST", "/governance/written-resolutions/:writtenResolution/consents", route221],
  ["GET", "/knowledge/announcements", route227],
  ["POST", "/knowledge/announcements", route227],
  ["DELETE", "/knowledge/announcements/:announcement", route226],
  ["GET", "/knowledge/announcements/:announcement/acknowledgments", route224],
  ["POST", "/knowledge/announcements/:announcement/acknowledgments", route224],
  ["POST", "/knowledge/announcements/:announcement/reminders", route225],
  ["GET", "/knowledge/documents", route229],
  ["POST", "/knowledge/documents", route229],
  ["DELETE", "/knowledge/documents/:document", route228],
  ["GET", "/marketing/campaigns", route235],
  ["POST", "/marketing/campaigns", route235],
  ["GET", "/marketing/campaigns/members", route233],
  ["POST", "/marketing/campaigns/members", route233],
  ["POST", "/marketing/campaigns/members/additions", route232],
  ["GET", "/marketing/campaigns/summaries", route234],
  ["DELETE", "/marketing/campaigns/:campaign", route231],
  ["DELETE", "/marketing/campaigns/:campaign/members/:type/:record", route230],
  ["GET", "/marketing/leads", route237],
  ["POST", "/marketing/leads", route237],
  ["DELETE", "/marketing/leads/:lead", route236],
  ["GET", "/safety/accidents", route239],
  ["POST", "/safety/accidents", route239],
  ["GET", "/safety/accidents/reports", route238],
  ["POST", "/safety/accidents/reports", route238],
  ["GET", "/safety/committees", route241],
  ["POST", "/safety/committees", route241],
  ["GET", "/safety/committees/meetings", route240],
  ["POST", "/safety/committees/meetings", route240],
  ["GET", "/safety/driving/alcohol-checks", route242],
  ["POST", "/safety/driving/alcohol-checks", route242],
  ["GET", "/safety/driving/detectors", route243],
  ["POST", "/safety/driving/detectors", route243],
  ["GET", "/safety/driving/logs", route244],
  ["POST", "/safety/driving/logs", route244],
  ["GET", "/safety/driving/maintenances", route245],
  ["POST", "/safety/driving/maintenances", route245],
  ["GET", "/safety/driving/managers", route246],
  ["POST", "/safety/driving/managers", route246],
  ["GET", "/safety/health/access-events", route247],
  ["GET", "/safety/health/designations", route248],
  ["POST", "/safety/health/designations", route248],
  ["GET", "/safety/health/records", route250],
  ["POST", "/safety/health/records", route250],
  ["GET", "/safety/health/records/:record", route249],
  ["GET", "/support/inquiries", route256],
  ["POST", "/support/inquiries", route256],
  ["GET", "/support/inquiries/disclosure", route255],
  ["GET", "/support/inquiries/:inquiry/entries", route251],
  ["POST", "/support/inquiries/:inquiry/entries", route251],
  ["POST", "/support/inquiries/:inquiry/erasure", route252],
  ["GET", "/support/inquiries/:inquiry/harassment", route253],
  ["POST", "/support/inquiries/:inquiry/harassment", route253],
  ["GET", "/support/inquiries/:inquiry/links", route254],
  ["POST", "/support/inquiries/:inquiry/links", route254],
  ["GET", "/system/accounts", route264],
  ["POST", "/system/accounts", route264],
  ["GET", "/system/accounts/:accountId", route263],
  ["PATCH", "/system/accounts/:accountId", route263],
  ["GET", "/system/accounts/:accountId/identities", route258],
  ["POST", "/system/accounts/:accountId/identities", route258],
  ["GET", "/system/accounts/:accountId/identities/:identityId", route257],
  ["DELETE", "/system/accounts/:accountId/identities/:identityId", route257],
  ["POST", "/system/accounts/:accountId/passkey-enrollments", route259],
  ["PATCH", "/system/accounts/:accountId/password-credentials", route260],
  ["GET", "/system/accounts/:accountId/role-bindings", route262],
  ["POST", "/system/accounts/:accountId/role-bindings", route262],
  ["DELETE", "/system/accounts/:accountId/role-bindings/:bindingId", route261],
  ["POST", "/system/attachments", route269],
  ["POST", "/system/attachments/purge-unlinked", route268],
  ["GET", "/system/attachments/:attachmentId", route267],
  ["GET", "/system/attachments/:attachmentId/preservations", route266],
  ["POST", "/system/attachments/:attachmentId/preservations", route266],
  ["POST", "/system/attachments/:attachmentId/preservations/:preservationId/release", route265],
  ["GET", "/system/audit-disclosure-policies", route270],
  ["POST", "/system/audit-disclosure-policies", route270],
  ["GET", "/system/audit-events", route272],
  ["GET", "/system/audit-events/:eventId", route271],
  ["POST", "/system/auth/password/reset", route273],
  ["PATCH", "/system/auth/password/reset", route273],
  ["GET", "/system/batch-jobs", route274],
  ["POST", "/system/bootstrap", route275],
  ["GET", "/system/connectors", route277],
  ["POST", "/system/connectors", route277],
  ["PATCH", "/system/connectors/:connectorId", route276],
  ["GET", "/system/health", route278],
  ["POST", "/system/machine-sessions", route279],
  ["GET", "/system/notifications", route281],
  ["POST", "/system/notifications", route281],
  ["PATCH", "/system/notifications", route281],
  ["GET", "/system/notifications/unread-count", route282],
  ["GET", "/system/notifications/:notification", route280],
  ["PATCH", "/system/notifications/:notification", route280],
  ["DELETE", "/system/notifications/:notification", route280],
  ["POST", "/system/passkey-recoveries", route283],
  ["GET", "/system/permission-definitions", route284],
  ["GET", "/system/principals", route288],
  ["POST", "/system/principals", route288],
  ["GET", "/system/principals/:principalId", route287],
  ["PATCH", "/system/principals/:principalId", route287],
  ["GET", "/system/principals/:principalId/machine-credentials", route286],
  ["POST", "/system/principals/:principalId/machine-credentials", route286],
  ["DELETE", "/system/principals/:principalId/machine-credentials/:credentialId", route285],
  ["GET", "/system/proposals/:number/versions/:version", route289],
  ["GET", "/system/roles", route291],
  ["POST", "/system/roles", route291],
  ["GET", "/system/roles/:roleId", route290],
  ["PATCH", "/system/roles/:roleId", route290],
  ["DELETE", "/system/roles/:roleId", route290],
  ["POST", "/system/step-up-grants", route292],
  ["GET", "/talent/development", route294],
  ["POST", "/talent/development", route294],
  ["DELETE", "/talent/development/:development", route293],
  ["GET", "/talent/meetings", route296],
  ["POST", "/talent/meetings", route296],
  ["DELETE", "/talent/meetings/:meeting", route295],
  ["GET", "/talent/recognition", route298],
  ["POST", "/talent/recognition", route298],
  ["DELETE", "/talent/recognition/:recognition", route297],
  ["GET", "/talent/recruitments/applications", route299],
  ["POST", "/talent/recruitments/applications", route299],
  ["GET", "/talent/recruitments/erasures", route300],
  ["POST", "/talent/recruitments/erasures", route300],
  ["GET", "/talent/recruitments/postings", route301],
  ["POST", "/talent/recruitments/postings", route301],
  ["GET", "/talent/responses", route303],
  ["POST", "/talent/responses", route303],
  ["DELETE", "/talent/responses/:response", route302],
  ["GET", "/talent/reviews/cycles", route305],
  ["POST", "/talent/reviews/cycles", route305],
  ["GET", "/talent/reviews/cycles/:cycle", route304],
  ["GET", "/talent/reviews/sheets", route309],
  ["POST", "/talent/reviews/sheets", route309],
  ["GET", "/talent/reviews/sheets/:sheet", route308],
  ["POST", "/talent/reviews/sheets/:sheet/commands", route306],
  ["GET", "/talent/reviews/sheets/:sheet/history", route307],
  ["GET", "/talent/surveys", route311],
  ["POST", "/talent/surveys", route311],
  ["DELETE", "/talent/surveys/:survey", route310],
  ["GET", "/work/plans/phases", route314],
  ["POST", "/work/plans/phases", route314],
  ["DELETE", "/work/plans/phases/:phase", route313],
  ["GET", "/work/plans/phases/:phase/impact", route312],
  ["GET", "/work/plans/reports", route316],
  ["POST", "/work/plans/reports", route316],
  ["DELETE", "/work/plans/reports/:report", route315],
  ["GET", "/work/projects", route318],
  ["POST", "/work/projects", route318],
  ["DELETE", "/work/projects/:record", route317],
  ["GET", "/work/routines/definitions", route321],
  ["POST", "/work/routines/definitions", route321],
  ["DELETE", "/work/routines/definitions/:slug", route320],
  ["POST", "/work/routines/definitions/:slug/replacement", route319],
  ["GET", "/work/routines/runs", route323],
  ["POST", "/work/routines/runs", route323],
  ["DELETE", "/work/routines/runs/:run", route322],
  ["GET", "/work/tasks", route335],
  ["POST", "/work/tasks", route335],
  ["GET", "/work/tasks/:task", route334],
  ["DELETE", "/work/tasks/:task", route334],
  ["POST", "/work/tasks/:task/accept", route324],
  ["POST", "/work/tasks/:task/approve", route325],
  ["POST", "/work/tasks/:task/cancel", route326],
  ["GET", "/work/tasks/:task/evidence/:attachmentId", route327],
  ["POST", "/work/tasks/:task/handovers", route330],
  ["POST", "/work/tasks/:task/handovers/accept", route328],
  ["POST", "/work/tasks/:task/handovers/decline", route329],
  ["GET", "/work/tasks/:task/history", route331],
  ["POST", "/work/tasks/:task/results", route332],
  ["POST", "/work/tasks/:task/return", route333],
]

export function createRuntimeApp() {
  const app = createAppBase()
  for (const [method, path, load] of ROUTES) {
    app.on(method, path, lazyRouteHandlers(load, method, path))
  }
  return app
}
