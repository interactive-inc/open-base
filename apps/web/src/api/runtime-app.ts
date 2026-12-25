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
const route19: RouteModuleLoader = () => import("@/routes/accounting.taxes.calculations")
const route20: RouteModuleLoader = () => import("@/routes/accounting.taxes.deductions")
const route21: RouteModuleLoader = () => import("@/routes/accounting.taxes.profiles")
const route22: RouteModuleLoader = () => import("@/routes/accounting.taxes.rules")
const route27: RouteModuleLoader = () => import("@/routes/app.collections")
const route23: RouteModuleLoader = () => import("@/routes/app.collections.exceptions")
const route24: RouteModuleLoader = () => import("@/routes/app.collections.grants")
const route25: RouteModuleLoader = () => import("@/routes/app.collections.inspect")
const route26: RouteModuleLoader = () => import("@/routes/app.collections.search")
const route29: RouteModuleLoader = () => import("@/routes/asset.bookings")
const route28: RouteModuleLoader = () => import("@/routes/asset.bookings.$booking")
const route31: RouteModuleLoader = () => import("@/routes/asset.equipment")
const route30: RouteModuleLoader = () => import("@/routes/asset.equipment.$equipment")
const route35: RouteModuleLoader = () => import("@/routes/asset.licenses")
const route32: RouteModuleLoader = () => import("@/routes/asset.licenses.$license")
const route34: RouteModuleLoader = () => import("@/routes/asset.licenses.assignments")
const route33: RouteModuleLoader = () => import("@/routes/asset.licenses.assignments.$assignment")
const route37: RouteModuleLoader = () => import("@/routes/asset.vehicles")
const route36: RouteModuleLoader = () => import("@/routes/asset.vehicles.$vehicle")
const route38: RouteModuleLoader = () => import("@/routes/attendance.leave")
const route39: RouteModuleLoader = () => import("@/routes/attendance.schedules")
const route40: RouteModuleLoader = () => import("@/routes/attendance.shifts")
const route42: RouteModuleLoader = () => import("@/routes/catalog.offerings")
const route41: RouteModuleLoader = () => import("@/routes/catalog.offerings.$offering")
const route44: RouteModuleLoader = () => import("@/routes/catalog.price-lists")
const route43: RouteModuleLoader = () => import("@/routes/catalog.price-lists.$priceList")
const route48: RouteModuleLoader = () => import("@/routes/commerce.activities")
const route45: RouteModuleLoader = () => import("@/routes/commerce.activities.$activity")
const route46: RouteModuleLoader = () => import("@/routes/commerce.activities.counts")
const route47: RouteModuleLoader = () => import("@/routes/commerce.activities.summaries")
const route50: RouteModuleLoader = () => import("@/routes/commerce.contracts")
const route49: RouteModuleLoader = () =>
  import("@/routes/commerce.contracts.$contract.revisions.$revision.documents.$attachmentId")
const route52: RouteModuleLoader = () => import("@/routes/commerce.inventory.items")
const route51: RouteModuleLoader = () => import("@/routes/commerce.inventory.items.$item")
const route54: RouteModuleLoader = () => import("@/routes/commerce.inventory.locations")
const route53: RouteModuleLoader = () => import("@/routes/commerce.inventory.locations.$location")
const route55: RouteModuleLoader = () => import("@/routes/commerce.inventory.movements")
const route56: RouteModuleLoader = () => import("@/routes/commerce.inventory.on-hand")
const route57: RouteModuleLoader = () => import("@/routes/commerce.inventory.stocktakes")
const route58: RouteModuleLoader = () => import("@/routes/commerce.inventory.valuation")
const route62: RouteModuleLoader = () => import("@/routes/commerce.opportunities")
const route59: RouteModuleLoader = () => import("@/routes/commerce.opportunities.$opportunity")
const route61: RouteModuleLoader = () => import("@/routes/commerce.opportunities.stages")
const route60: RouteModuleLoader = () => import("@/routes/commerce.opportunities.stages.$stage")
const route63: RouteModuleLoader = () => import("@/routes/commerce.orders")
const route64: RouteModuleLoader = () => import("@/routes/commerce.purchases")
const route65: RouteModuleLoader = () => import("@/routes/commerce.quotations")
const route67: RouteModuleLoader = () => import("@/routes/commerce.signatures")
const route66: RouteModuleLoader = () =>
  import("@/routes/commerce.signatures.$signature.revisions.$revision.documents.$attachmentId")
const route72: RouteModuleLoader = () => import("@/routes/commerce.targets")
const route69: RouteModuleLoader = () => import("@/routes/commerce.targets.$target")
const route68: RouteModuleLoader = () => import("@/routes/commerce.targets.$target.outlook")
const route71: RouteModuleLoader = () => import("@/routes/commerce.targets.snapshots")
const route70: RouteModuleLoader = () => import("@/routes/commerce.targets.snapshots.$snapshot")
const route73: RouteModuleLoader = () => import("@/routes/company.account-directory")
const route74: RouteModuleLoader = () => import("@/routes/company.account-employee-links")
const route83: RouteModuleLoader = () => import("@/routes/company.application-requests")
const route79: RouteModuleLoader = () =>
  import("@/routes/company.application-requests.$applicationRequest")
const route75: RouteModuleLoader = () =>
  import("@/routes/company.application-requests.$applicationRequest.approve")
const route76: RouteModuleLoader = () =>
  import("@/routes/company.application-requests.$applicationRequest.reassign-workflow-step")
const route77: RouteModuleLoader = () =>
  import("@/routes/company.application-requests.$applicationRequest.reject")
const route78: RouteModuleLoader = () =>
  import("@/routes/company.application-requests.$applicationRequest.resubmit")
const route80: RouteModuleLoader = () => import("@/routes/company.application-requests.admin")
const route81: RouteModuleLoader = () => import("@/routes/company.application-requests.inbox")
const route82: RouteModuleLoader = () => import("@/routes/company.application-requests.me")
const route84: RouteModuleLoader = () =>
  import("@/routes/company.application-requests.workflow-repairs")
const route87: RouteModuleLoader = () => import("@/routes/company.application-templates")
const route85: RouteModuleLoader = () => import("@/routes/company.application-templates.$code")
const route86: RouteModuleLoader = () =>
  import("@/routes/company.application-templates.$code.workflow")
const route89: RouteModuleLoader = () => import("@/routes/company.approval-delegations")
const route88: RouteModuleLoader = () =>
  import("@/routes/company.approval-delegations.$approvalDelegation")
const route90: RouteModuleLoader = () => import("@/routes/company.audit-event-exports")
const route92: RouteModuleLoader = () => import("@/routes/company.audit-events")
const route91: RouteModuleLoader = () => import("@/routes/company.audit-events.$eventId")
const route93: RouteModuleLoader = () => import("@/routes/company.authority-resolutions")
const route94: RouteModuleLoader = () => import("@/routes/company.bootstrap")
const route95: RouteModuleLoader = () => import("@/routes/company.capabilities")
const route96: RouteModuleLoader = () => import("@/routes/company.changes")
const route97: RouteModuleLoader = () => import("@/routes/company.current-profile")
const route99: RouteModuleLoader = () => import("@/routes/company.dashboard")
const route98: RouteModuleLoader = () => import("@/routes/company.dashboard.management")
const route100: RouteModuleLoader = () => import("@/routes/company.definitions")
const route102: RouteModuleLoader = () => import("@/routes/company.employee-directory")
const route101: RouteModuleLoader = () => import("@/routes/company.employee-directory.$code")
const route103: RouteModuleLoader = () => import("@/routes/company.employee-lifecycle.$code.events")
const route104: RouteModuleLoader = () => import("@/routes/company.employee-lifecycle.$code.state")
const route105: RouteModuleLoader = () => import("@/routes/company.employee-registrations")
const route106: RouteModuleLoader = () => import("@/routes/company.employees")
const route107: RouteModuleLoader = () => import("@/routes/company.employment-start-corrections")
const route108: RouteModuleLoader = () => import("@/routes/company.employments")
const route109: RouteModuleLoader = () => import("@/routes/company.external-identity-imports")
const route110: RouteModuleLoader = () => import("@/routes/company.features")
const route111: RouteModuleLoader = () => import("@/routes/company.grade-assignment-history")
const route112: RouteModuleLoader = () => import("@/routes/company.inbox.counts")
const route113: RouteModuleLoader = () => import("@/routes/company.my-direct-reports")
const route114: RouteModuleLoader = () => import("@/routes/company.my-organization-units")
const route115: RouteModuleLoader = () => import("@/routes/company.my-profile")
const route116: RouteModuleLoader = () => import("@/routes/company.my-unit-access")
const route117: RouteModuleLoader = () => import("@/routes/company.notifications")
const route118: RouteModuleLoader = () => import("@/routes/company.officers")
const route119: RouteModuleLoader = () => import("@/routes/company.organization-changes")
const route120: RouteModuleLoader = () => import("@/routes/company.organization-profile")
const route121: RouteModuleLoader = () => import("@/routes/company.organization-snapshots")
const route122: RouteModuleLoader = () => import("@/routes/company.organization-tree")
const route125: RouteModuleLoader = () => import("@/routes/company.organization-units")
const route124: RouteModuleLoader = () => import("@/routes/company.organization-units.$code")
const route123: RouteModuleLoader = () =>
  import("@/routes/company.organization-units.$code.members")
const route126: RouteModuleLoader = () => import("@/routes/company.people")
const route127: RouteModuleLoader = () => import("@/routes/company.person-external-accounts")
const route129: RouteModuleLoader = () => import("@/routes/company.personal-data-erasure-requests")
const route128: RouteModuleLoader = () =>
  import("@/routes/company.personal-data-erasure-requests.$personalDataErasureRequest.execute")
const route130: RouteModuleLoader = () => import("@/routes/company.personnel-action-events")
const route131: RouteModuleLoader = () => import("@/routes/company.personnel-action-executions")
const route132: RouteModuleLoader = () => import("@/routes/company.personnel-action-requests")
const route133: RouteModuleLoader = () => import("@/routes/company.personnel-actions")
const route134: RouteModuleLoader = () => import("@/routes/company.personnel-annotations")
const route135: RouteModuleLoader = () => import("@/routes/company.profile")
const route136: RouteModuleLoader = () => import("@/routes/company.reporting-lines.$employeeCode")
const route137: RouteModuleLoader = () =>
  import("@/routes/company.resource-history.$type.$resource")
const route138: RouteModuleLoader = () => import("@/routes/company.unit-roles")
const route143: RouteModuleLoader = () => import("@/routes/company.units")
const route142: RouteModuleLoader = () => import("@/routes/company.units.$unit")
const route139: RouteModuleLoader = () => import("@/routes/company.units.$unit.members.$account")
const route140: RouteModuleLoader = () => import("@/routes/company.units.$unit.privacy")
const route141: RouteModuleLoader = () => import("@/routes/company.units.$unit.roles.$role")
const route144: RouteModuleLoader = () => import("@/routes/compliance.incident-deadlines")
const route150: RouteModuleLoader = () => import("@/routes/compliance.incidents")
const route149: RouteModuleLoader = () => import("@/routes/compliance.incidents.$incident")
const route145: RouteModuleLoader = () => import("@/routes/compliance.incidents.$incident.entries")
const route146: RouteModuleLoader = () =>
  import("@/routes/compliance.incidents.$incident.judgments")
const route147: RouteModuleLoader = () =>
  import("@/routes/compliance.incidents.$incident.reminders")
const route148: RouteModuleLoader = () => import("@/routes/compliance.incidents.$incident.reports")
const route151: RouteModuleLoader = () => import("@/routes/compliance.privacy-notices")
const route152: RouteModuleLoader = () => import("@/routes/compliance.privacy-provisions")
const route157: RouteModuleLoader = () => import("@/routes/compliance.privacy-requests")
const route153: RouteModuleLoader = () =>
  import("@/routes/compliance.privacy-requests.$privacyRequest.actions")
const route154: RouteModuleLoader = () =>
  import("@/routes/compliance.privacy-requests.$privacyRequest.disclosures")
const route155: RouteModuleLoader = () =>
  import("@/routes/compliance.privacy-requests.$privacyRequest.erasures")
const route156: RouteModuleLoader = () =>
  import("@/routes/compliance.privacy-requests.$privacyRequest.verifications")
const route158: RouteModuleLoader = () => import("@/routes/compliance.whistleblowing-access-events")
const route159: RouteModuleLoader = () => import("@/routes/compliance.whistleblowing-designations")
const route160: RouteModuleLoader = () => import("@/routes/compliance.whistleblowing-entries")
const route161: RouteModuleLoader = () => import("@/routes/compliance.whistleblowing-exclusions")
const route162: RouteModuleLoader = () => import("@/routes/compliance.whistleblowing-follow-ups")
const route163: RouteModuleLoader = () => import("@/routes/compliance.whistleblowing-handlers")
const route164: RouteModuleLoader = () => import("@/routes/compliance.whistleblowing-notices")
const route165: RouteModuleLoader = () =>
  import("@/routes/compliance.whistleblowing-report-contents")
const route166: RouteModuleLoader = () =>
  import("@/routes/compliance.whistleblowing-report-revisions")
const route167: RouteModuleLoader = () => import("@/routes/compliance.whistleblowing-reports")
const route168: RouteModuleLoader = () => import("@/routes/compliance.whistleblowing-submissions")
const route169: RouteModuleLoader = () => import("@/routes/compliance.whistleblowing-summaries")
const route175: RouteModuleLoader = () => import("@/routes/external.affiliations")
const route174: RouteModuleLoader = () => import("@/routes/external.affiliations.$affiliation")
const route171: RouteModuleLoader = () =>
  import("@/routes/external.affiliations.$affiliation.notes")
const route170: RouteModuleLoader = () =>
  import("@/routes/external.affiliations.$affiliation.notes.$note")
const route173: RouteModuleLoader = () =>
  import("@/routes/external.affiliations.$affiliation.roles")
const route172: RouteModuleLoader = () =>
  import("@/routes/external.affiliations.$affiliation.roles.$role")
const route177: RouteModuleLoader = () => import("@/routes/external.bank-accounts")
const route176: RouteModuleLoader = () => import("@/routes/external.bank-accounts.$bankAccount")
const route179: RouteModuleLoader = () => import("@/routes/external.contacts")
const route178: RouteModuleLoader = () => import("@/routes/external.contacts.$contact")
const route181: RouteModuleLoader = () => import("@/routes/external.counterparties")
const route180: RouteModuleLoader = () => import("@/routes/external.counterparties.$counterparty")
const route183: RouteModuleLoader = () => import("@/routes/external.credit-limits")
const route182: RouteModuleLoader = () => import("@/routes/external.credit-limits.effective")
const route191: RouteModuleLoader = () => import("@/routes/external.organizations")
const route189: RouteModuleLoader = () => import("@/routes/external.organizations.$organization")
const route184: RouteModuleLoader = () =>
  import("@/routes/external.organizations.$organization.chart")
const route186: RouteModuleLoader = () =>
  import("@/routes/external.organizations.$organization.departments")
const route185: RouteModuleLoader = () =>
  import("@/routes/external.organizations.$organization.departments.$department")
const route188: RouteModuleLoader = () =>
  import("@/routes/external.organizations.$organization.notes")
const route187: RouteModuleLoader = () =>
  import("@/routes/external.organizations.$organization.notes.$note")
const route190: RouteModuleLoader = () => import("@/routes/external.organizations.registrations")
const route196: RouteModuleLoader = () => import("@/routes/external.people")
const route194: RouteModuleLoader = () => import("@/routes/external.people.$person")
const route193: RouteModuleLoader = () => import("@/routes/external.people.$person.notes")
const route192: RouteModuleLoader = () => import("@/routes/external.people.$person.notes.$note")
const route195: RouteModuleLoader = () => import("@/routes/external.people.registrations")
const route198: RouteModuleLoader = () => import("@/routes/external.screenings")
const route197: RouteModuleLoader = () => import("@/routes/external.screenings.$screening")
const route204: RouteModuleLoader = () => import("@/routes/goal.objectives")
const route199: RouteModuleLoader = () => import("@/routes/goal.objectives.$objective")
const route201: RouteModuleLoader = () => import("@/routes/goal.objectives.indicators")
const route200: RouteModuleLoader = () => import("@/routes/goal.objectives.indicators.$indicator")
const route203: RouteModuleLoader = () => import("@/routes/goal.objectives.measurements")
const route202: RouteModuleLoader = () =>
  import("@/routes/goal.objectives.measurements.$measurement")
const route209: RouteModuleLoader = () => import("@/routes/governance.meetings")
const route208: RouteModuleLoader = () => import("@/routes/governance.meetings.$meeting")
const route205: RouteModuleLoader = () => import("@/routes/governance.meetings.$meeting.minutes")
const route206: RouteModuleLoader = () =>
  import("@/routes/governance.meetings.$meeting.resolutions")
const route207: RouteModuleLoader = () => import("@/routes/governance.meetings.$meeting.signatures")
const route214: RouteModuleLoader = () => import("@/routes/governance.regulations")
const route210: RouteModuleLoader = () =>
  import("@/routes/governance.regulations.$regulation.acknowledgments")
const route211: RouteModuleLoader = () =>
  import("@/routes/governance.regulations.$regulation.events")
const route212: RouteModuleLoader = () =>
  import("@/routes/governance.regulations.$regulation.revisions.$revision.documents.$attachmentId")
const route213: RouteModuleLoader = () => import("@/routes/governance.regulations.effective")
const route215: RouteModuleLoader = () => import("@/routes/governance.resolution-articles")
const route216: RouteModuleLoader = () => import("@/routes/governance.resolution-inspections")
const route217: RouteModuleLoader = () => import("@/routes/governance.shareholder-classes")
const route218: RouteModuleLoader = () => import("@/routes/governance.shareholder-inspections")
const route219: RouteModuleLoader = () => import("@/routes/governance.shareholder-movements")
const route220: RouteModuleLoader = () => import("@/routes/governance.shareholder-register")
const route223: RouteModuleLoader = () => import("@/routes/governance.shareholders")
const route222: RouteModuleLoader = () => import("@/routes/governance.shareholders.$shareholder")
const route221: RouteModuleLoader = () =>
  import("@/routes/governance.shareholders.$shareholder.links")
const route226: RouteModuleLoader = () => import("@/routes/governance.written-resolutions")
const route225: RouteModuleLoader = () =>
  import("@/routes/governance.written-resolutions.$writtenResolution")
const route224: RouteModuleLoader = () =>
  import("@/routes/governance.written-resolutions.$writtenResolution.consents")
const route230: RouteModuleLoader = () => import("@/routes/knowledge.announcements")
const route229: RouteModuleLoader = () => import("@/routes/knowledge.announcements.$announcement")
const route227: RouteModuleLoader = () =>
  import("@/routes/knowledge.announcements.$announcement.acknowledgments")
const route228: RouteModuleLoader = () =>
  import("@/routes/knowledge.announcements.$announcement.reminders")
const route232: RouteModuleLoader = () => import("@/routes/knowledge.documents")
const route231: RouteModuleLoader = () => import("@/routes/knowledge.documents.$document")
const route238: RouteModuleLoader = () => import("@/routes/marketing.campaigns")
const route234: RouteModuleLoader = () => import("@/routes/marketing.campaigns.$campaign")
const route233: RouteModuleLoader = () =>
  import("@/routes/marketing.campaigns.$campaign.members.$type.$record")
const route236: RouteModuleLoader = () => import("@/routes/marketing.campaigns.members")
const route235: RouteModuleLoader = () => import("@/routes/marketing.campaigns.members.additions")
const route237: RouteModuleLoader = () => import("@/routes/marketing.campaigns.summaries")
const route240: RouteModuleLoader = () => import("@/routes/marketing.leads")
const route239: RouteModuleLoader = () => import("@/routes/marketing.leads.$lead")
const route242: RouteModuleLoader = () => import("@/routes/safety.accidents")
const route241: RouteModuleLoader = () => import("@/routes/safety.accidents.reports")
const route244: RouteModuleLoader = () => import("@/routes/safety.committees")
const route243: RouteModuleLoader = () => import("@/routes/safety.committees.meetings")
const route245: RouteModuleLoader = () => import("@/routes/safety.driving.alcohol-checks")
const route246: RouteModuleLoader = () => import("@/routes/safety.driving.detectors")
const route247: RouteModuleLoader = () => import("@/routes/safety.driving.logs")
const route248: RouteModuleLoader = () => import("@/routes/safety.driving.maintenances")
const route249: RouteModuleLoader = () => import("@/routes/safety.driving.managers")
const route250: RouteModuleLoader = () => import("@/routes/safety.health.access-events")
const route251: RouteModuleLoader = () => import("@/routes/safety.health.designations")
const route253: RouteModuleLoader = () => import("@/routes/safety.health.records")
const route252: RouteModuleLoader = () => import("@/routes/safety.health.records.$record")
const route259: RouteModuleLoader = () => import("@/routes/support.inquiries")
const route254: RouteModuleLoader = () => import("@/routes/support.inquiries.$inquiry.entries")
const route255: RouteModuleLoader = () => import("@/routes/support.inquiries.$inquiry.erasure")
const route256: RouteModuleLoader = () => import("@/routes/support.inquiries.$inquiry.harassment")
const route257: RouteModuleLoader = () => import("@/routes/support.inquiries.$inquiry.links")
const route258: RouteModuleLoader = () => import("@/routes/support.inquiries.disclosure")
const route267: RouteModuleLoader = () => import("@/routes/system.accounts")
const route266: RouteModuleLoader = () => import("@/routes/system.accounts.$accountId")
const route261: RouteModuleLoader = () => import("@/routes/system.accounts.$accountId.identities")
const route260: RouteModuleLoader = () =>
  import("@/routes/system.accounts.$accountId.identities.$identityId")
const route262: RouteModuleLoader = () =>
  import("@/routes/system.accounts.$accountId.passkey-enrollments")
const route263: RouteModuleLoader = () =>
  import("@/routes/system.accounts.$accountId.password-credentials")
const route265: RouteModuleLoader = () =>
  import("@/routes/system.accounts.$accountId.role-bindings")
const route264: RouteModuleLoader = () =>
  import("@/routes/system.accounts.$accountId.role-bindings.$bindingId")
const route272: RouteModuleLoader = () => import("@/routes/system.attachments")
const route270: RouteModuleLoader = () => import("@/routes/system.attachments.$attachmentId")
const route269: RouteModuleLoader = () =>
  import("@/routes/system.attachments.$attachmentId.preservations")
const route268: RouteModuleLoader = () =>
  import("@/routes/system.attachments.$attachmentId.preservations.$preservationId.release")
const route271: RouteModuleLoader = () => import("@/routes/system.attachments.purge-unlinked")
const route273: RouteModuleLoader = () => import("@/routes/system.audit-disclosure-policies")
const route275: RouteModuleLoader = () => import("@/routes/system.audit-events")
const route274: RouteModuleLoader = () => import("@/routes/system.audit-events.$eventId")
const route276: RouteModuleLoader = () => import("@/routes/system.auth.password.reset")
const route277: RouteModuleLoader = () => import("@/routes/system.batch-jobs")
const route278: RouteModuleLoader = () => import("@/routes/system.bootstrap")
const route280: RouteModuleLoader = () => import("@/routes/system.connectors")
const route279: RouteModuleLoader = () => import("@/routes/system.connectors.$connectorId")
const route281: RouteModuleLoader = () => import("@/routes/system.health")
const route282: RouteModuleLoader = () => import("@/routes/system.machine-sessions")
const route284: RouteModuleLoader = () => import("@/routes/system.notifications")
const route283: RouteModuleLoader = () => import("@/routes/system.notifications.$notification")
const route285: RouteModuleLoader = () => import("@/routes/system.notifications.unread-count")
const route286: RouteModuleLoader = () => import("@/routes/system.passkey-recoveries")
const route287: RouteModuleLoader = () => import("@/routes/system.permission-definitions")
const route291: RouteModuleLoader = () => import("@/routes/system.principals")
const route290: RouteModuleLoader = () => import("@/routes/system.principals.$principalId")
const route289: RouteModuleLoader = () =>
  import("@/routes/system.principals.$principalId.machine-credentials")
const route288: RouteModuleLoader = () =>
  import("@/routes/system.principals.$principalId.machine-credentials.$credentialId")
const route292: RouteModuleLoader = () =>
  import("@/routes/system.proposals.$number.versions.$version")
const route294: RouteModuleLoader = () => import("@/routes/system.roles")
const route293: RouteModuleLoader = () => import("@/routes/system.roles.$roleId")
const route295: RouteModuleLoader = () => import("@/routes/system.step-up-grants")
const route297: RouteModuleLoader = () => import("@/routes/talent.development")
const route296: RouteModuleLoader = () => import("@/routes/talent.development.$development")
const route299: RouteModuleLoader = () => import("@/routes/talent.meetings")
const route298: RouteModuleLoader = () => import("@/routes/talent.meetings.$meeting")
const route301: RouteModuleLoader = () => import("@/routes/talent.recognition")
const route300: RouteModuleLoader = () => import("@/routes/talent.recognition.$recognition")
const route302: RouteModuleLoader = () => import("@/routes/talent.recruitments.applications")
const route303: RouteModuleLoader = () => import("@/routes/talent.recruitments.erasures")
const route304: RouteModuleLoader = () => import("@/routes/talent.recruitments.postings")
const route306: RouteModuleLoader = () => import("@/routes/talent.responses")
const route305: RouteModuleLoader = () => import("@/routes/talent.responses.$response")
const route308: RouteModuleLoader = () => import("@/routes/talent.reviews.cycles")
const route307: RouteModuleLoader = () => import("@/routes/talent.reviews.cycles.$cycle")
const route312: RouteModuleLoader = () => import("@/routes/talent.reviews.sheets")
const route311: RouteModuleLoader = () => import("@/routes/talent.reviews.sheets.$sheet")
const route309: RouteModuleLoader = () => import("@/routes/talent.reviews.sheets.$sheet.commands")
const route310: RouteModuleLoader = () => import("@/routes/talent.reviews.sheets.$sheet.history")
const route314: RouteModuleLoader = () => import("@/routes/talent.surveys")
const route313: RouteModuleLoader = () => import("@/routes/talent.surveys.$survey")
const route317: RouteModuleLoader = () => import("@/routes/work.plans.phases")
const route316: RouteModuleLoader = () => import("@/routes/work.plans.phases.$phase")
const route315: RouteModuleLoader = () => import("@/routes/work.plans.phases.$phase.impact")
const route319: RouteModuleLoader = () => import("@/routes/work.plans.reports")
const route318: RouteModuleLoader = () => import("@/routes/work.plans.reports.$report")
const route321: RouteModuleLoader = () => import("@/routes/work.projects")
const route320: RouteModuleLoader = () => import("@/routes/work.projects.$record")
const route324: RouteModuleLoader = () => import("@/routes/work.routines.definitions")
const route323: RouteModuleLoader = () => import("@/routes/work.routines.definitions.$slug")
const route322: RouteModuleLoader = () =>
  import("@/routes/work.routines.definitions.$slug.replacement")
const route326: RouteModuleLoader = () => import("@/routes/work.routines.runs")
const route325: RouteModuleLoader = () => import("@/routes/work.routines.runs.$run")
const route338: RouteModuleLoader = () => import("@/routes/work.tasks")
const route337: RouteModuleLoader = () => import("@/routes/work.tasks.$task")
const route327: RouteModuleLoader = () => import("@/routes/work.tasks.$task.accept")
const route328: RouteModuleLoader = () => import("@/routes/work.tasks.$task.approve")
const route329: RouteModuleLoader = () => import("@/routes/work.tasks.$task.cancel")
const route330: RouteModuleLoader = () => import("@/routes/work.tasks.$task.evidence.$attachmentId")
const route333: RouteModuleLoader = () => import("@/routes/work.tasks.$task.handovers")
const route331: RouteModuleLoader = () => import("@/routes/work.tasks.$task.handovers.accept")
const route332: RouteModuleLoader = () => import("@/routes/work.tasks.$task.handovers.decline")
const route334: RouteModuleLoader = () => import("@/routes/work.tasks.$task.history")
const route335: RouteModuleLoader = () => import("@/routes/work.tasks.$task.results")
const route336: RouteModuleLoader = () => import("@/routes/work.tasks.$task.return")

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
  ["POST", "/accounting/taxes/calculations", route19],
  ["POST", "/accounting/taxes/deductions", route20],
  ["GET", "/accounting/taxes/profiles", route21],
  ["POST", "/accounting/taxes/profiles", route21],
  ["GET", "/accounting/taxes/rules", route22],
  ["POST", "/app/collections", route27],
  ["POST", "/app/collections/exceptions", route23],
  ["POST", "/app/collections/grants", route24],
  ["POST", "/app/collections/inspect", route25],
  ["POST", "/app/collections/search", route26],
  ["GET", "/asset/bookings", route29],
  ["POST", "/asset/bookings", route29],
  ["DELETE", "/asset/bookings/:booking", route28],
  ["GET", "/asset/equipment", route31],
  ["POST", "/asset/equipment", route31],
  ["DELETE", "/asset/equipment/:equipment", route30],
  ["GET", "/asset/licenses", route35],
  ["POST", "/asset/licenses", route35],
  ["GET", "/asset/licenses/assignments", route34],
  ["POST", "/asset/licenses/assignments", route34],
  ["DELETE", "/asset/licenses/assignments/:assignment", route33],
  ["DELETE", "/asset/licenses/:license", route32],
  ["GET", "/asset/vehicles", route37],
  ["POST", "/asset/vehicles", route37],
  ["DELETE", "/asset/vehicles/:vehicle", route36],
  ["GET", "/attendance/leave", route38],
  ["POST", "/attendance/leave", route38],
  ["GET", "/attendance/schedules", route39],
  ["POST", "/attendance/schedules", route39],
  ["GET", "/attendance/shifts", route40],
  ["POST", "/attendance/shifts", route40],
  ["GET", "/catalog/offerings", route42],
  ["POST", "/catalog/offerings", route42],
  ["DELETE", "/catalog/offerings/:offering", route41],
  ["GET", "/catalog/price-lists", route44],
  ["POST", "/catalog/price-lists", route44],
  ["DELETE", "/catalog/price-lists/:priceList", route43],
  ["GET", "/commerce/activities", route48],
  ["POST", "/commerce/activities", route48],
  ["GET", "/commerce/activities/counts", route46],
  ["GET", "/commerce/activities/summaries", route47],
  ["DELETE", "/commerce/activities/:activity", route45],
  ["GET", "/commerce/contracts", route50],
  ["POST", "/commerce/contracts", route50],
  ["GET", "/commerce/contracts/:contract/revisions/:revision/documents/:attachmentId", route49],
  ["GET", "/commerce/inventory/items", route52],
  ["POST", "/commerce/inventory/items", route52],
  ["DELETE", "/commerce/inventory/items/:item", route51],
  ["GET", "/commerce/inventory/locations", route54],
  ["POST", "/commerce/inventory/locations", route54],
  ["DELETE", "/commerce/inventory/locations/:location", route53],
  ["GET", "/commerce/inventory/movements", route55],
  ["POST", "/commerce/inventory/movements", route55],
  ["GET", "/commerce/inventory/on-hand", route56],
  ["GET", "/commerce/inventory/stocktakes", route57],
  ["POST", "/commerce/inventory/stocktakes", route57],
  ["GET", "/commerce/inventory/valuation", route58],
  ["GET", "/commerce/opportunities", route62],
  ["POST", "/commerce/opportunities", route62],
  ["GET", "/commerce/opportunities/stages", route61],
  ["POST", "/commerce/opportunities/stages", route61],
  ["DELETE", "/commerce/opportunities/stages/:stage", route60],
  ["DELETE", "/commerce/opportunities/:opportunity", route59],
  ["GET", "/commerce/orders", route63],
  ["POST", "/commerce/orders", route63],
  ["GET", "/commerce/purchases", route64],
  ["POST", "/commerce/purchases", route64],
  ["GET", "/commerce/quotations", route65],
  ["POST", "/commerce/quotations", route65],
  ["GET", "/commerce/signatures", route67],
  ["POST", "/commerce/signatures", route67],
  ["GET", "/commerce/signatures/:signature/revisions/:revision/documents/:attachmentId", route66],
  ["GET", "/commerce/targets", route72],
  ["POST", "/commerce/targets", route72],
  ["GET", "/commerce/targets/snapshots", route71],
  ["POST", "/commerce/targets/snapshots", route71],
  ["DELETE", "/commerce/targets/snapshots/:snapshot", route70],
  ["DELETE", "/commerce/targets/:target", route69],
  ["GET", "/commerce/targets/:target/outlook", route68],
  ["GET", "/company/account-directory", route73],
  ["GET", "/company/account-employee-links", route74],
  ["POST", "/company/account-employee-links", route74],
  ["GET", "/company/application-requests", route83],
  ["POST", "/company/application-requests", route83],
  ["GET", "/company/application-requests/admin", route80],
  ["GET", "/company/application-requests/inbox", route81],
  ["GET", "/company/application-requests/me", route82],
  ["GET", "/company/application-requests/workflow-repairs", route84],
  ["GET", "/company/application-requests/:applicationRequest", route79],
  ["PUT", "/company/application-requests/:applicationRequest", route79],
  ["DELETE", "/company/application-requests/:applicationRequest", route79],
  ["POST", "/company/application-requests/:applicationRequest/approve", route75],
  ["POST", "/company/application-requests/:applicationRequest/reassign-workflow-step", route76],
  ["POST", "/company/application-requests/:applicationRequest/reject", route77],
  ["POST", "/company/application-requests/:applicationRequest/resubmit", route78],
  ["GET", "/company/application-templates", route87],
  ["POST", "/company/application-templates", route87],
  ["GET", "/company/application-templates/:code", route85],
  ["PUT", "/company/application-templates/:code", route85],
  ["DELETE", "/company/application-templates/:code", route85],
  ["GET", "/company/application-templates/:code/workflow", route86],
  ["PUT", "/company/application-templates/:code/workflow", route86],
  ["GET", "/company/approval-delegations", route89],
  ["POST", "/company/approval-delegations", route89],
  ["DELETE", "/company/approval-delegations/:approvalDelegation", route88],
  ["POST", "/company/audit-event-exports", route90],
  ["GET", "/company/audit-events", route92],
  ["GET", "/company/audit-events/:eventId", route91],
  ["POST", "/company/authority-resolutions", route93],
  ["POST", "/company/bootstrap", route94],
  ["GET", "/company/capabilities", route95],
  ["GET", "/company/changes", route96],
  ["GET", "/company/current-profile", route97],
  ["GET", "/company/dashboard", route99],
  ["GET", "/company/dashboard/management", route98],
  ["GET", "/company/definitions", route100],
  ["POST", "/company/definitions", route100],
  ["GET", "/company/employee-directory", route102],
  ["GET", "/company/employee-directory/:code", route101],
  ["PUT", "/company/employee-directory/:code", route101],
  ["GET", "/company/employee-lifecycle/:code/events", route103],
  ["GET", "/company/employee-lifecycle/:code/state", route104],
  ["POST", "/company/employee-registrations", route105],
  ["GET", "/company/employees", route106],
  ["POST", "/company/employees", route106],
  ["GET", "/company/employment-start-corrections", route107],
  ["POST", "/company/employment-start-corrections", route107],
  ["GET", "/company/employments", route108],
  ["POST", "/company/employments", route108],
  ["POST", "/company/external-identity-imports", route109],
  ["GET", "/company/features", route110],
  ["GET", "/company/grade-assignment-history", route111],
  ["GET", "/company/inbox/counts", route112],
  ["GET", "/company/my-direct-reports", route113],
  ["GET", "/company/my-organization-units", route114],
  ["GET", "/company/my-profile", route115],
  ["PUT", "/company/my-profile", route115],
  ["GET", "/company/my-unit-access", route116],
  ["POST", "/company/notifications", route117],
  ["GET", "/company/officers", route118],
  ["POST", "/company/officers", route118],
  ["POST", "/company/organization-changes", route119],
  ["GET", "/company/organization-profile", route120],
  ["PUT", "/company/organization-profile", route120],
  ["GET", "/company/organization-snapshots", route121],
  ["GET", "/company/organization-tree", route122],
  ["GET", "/company/organization-units", route125],
  ["POST", "/company/organization-units", route125],
  ["GET", "/company/organization-units/:code", route124],
  ["PUT", "/company/organization-units/:code", route124],
  ["DELETE", "/company/organization-units/:code", route124],
  ["GET", "/company/organization-units/:code/members", route123],
  ["GET", "/company/people", route126],
  ["POST", "/company/people", route126],
  ["GET", "/company/person-external-accounts", route127],
  ["POST", "/company/person-external-accounts", route127],
  ["POST", "/company/personal-data-erasure-requests", route129],
  ["POST", "/company/personal-data-erasure-requests/:personalDataErasureRequest/execute", route128],
  ["GET", "/company/personnel-action-events", route130],
  ["POST", "/company/personnel-action-executions", route131],
  ["GET", "/company/personnel-action-requests", route132],
  ["POST", "/company/personnel-action-requests", route132],
  ["GET", "/company/personnel-actions", route133],
  ["GET", "/company/personnel-annotations", route134],
  ["GET", "/company/profile", route135],
  ["POST", "/company/profile", route135],
  ["GET", "/company/reporting-lines/:employeeCode", route136],
  ["GET", "/company/resource-history/:type/:resource", route137],
  ["GET", "/company/unit-roles", route138],
  ["GET", "/company/units", route143],
  ["POST", "/company/units", route143],
  ["GET", "/company/units/:unit", route142],
  ["PUT", "/company/units/:unit", route142],
  ["PUT", "/company/units/:unit/members/:account", route139],
  ["DELETE", "/company/units/:unit/members/:account", route139],
  ["PUT", "/company/units/:unit/privacy", route140],
  ["PUT", "/company/units/:unit/roles/:role", route141],
  ["DELETE", "/company/units/:unit/roles/:role", route141],
  ["GET", "/compliance/incident-deadlines", route144],
  ["GET", "/compliance/incidents", route150],
  ["POST", "/compliance/incidents", route150],
  ["GET", "/compliance/incidents/:incident", route149],
  ["GET", "/compliance/incidents/:incident/entries", route145],
  ["POST", "/compliance/incidents/:incident/entries", route145],
  ["POST", "/compliance/incidents/:incident/judgments", route146],
  ["POST", "/compliance/incidents/:incident/reminders", route147],
  ["POST", "/compliance/incidents/:incident/reports", route148],
  ["GET", "/compliance/privacy-notices", route151],
  ["POST", "/compliance/privacy-notices", route151],
  ["GET", "/compliance/privacy-provisions", route152],
  ["POST", "/compliance/privacy-provisions", route152],
  ["GET", "/compliance/privacy-requests", route157],
  ["POST", "/compliance/privacy-requests", route157],
  ["GET", "/compliance/privacy-requests/:privacyRequest/actions", route153],
  ["POST", "/compliance/privacy-requests/:privacyRequest/actions", route153],
  ["POST", "/compliance/privacy-requests/:privacyRequest/disclosures", route154],
  ["POST", "/compliance/privacy-requests/:privacyRequest/erasures", route155],
  ["GET", "/compliance/privacy-requests/:privacyRequest/verifications", route156],
  ["POST", "/compliance/privacy-requests/:privacyRequest/verifications", route156],
  ["GET", "/compliance/whistleblowing-access-events", route158],
  ["GET", "/compliance/whistleblowing-designations", route159],
  ["POST", "/compliance/whistleblowing-designations", route159],
  ["POST", "/compliance/whistleblowing-entries", route160],
  ["GET", "/compliance/whistleblowing-exclusions", route161],
  ["POST", "/compliance/whistleblowing-exclusions", route161],
  ["POST", "/compliance/whistleblowing-follow-ups", route162],
  ["GET", "/compliance/whistleblowing-handlers", route163],
  ["GET", "/compliance/whistleblowing-notices", route164],
  ["POST", "/compliance/whistleblowing-notices", route164],
  ["GET", "/compliance/whistleblowing-report-contents", route165],
  ["POST", "/compliance/whistleblowing-report-revisions", route166],
  ["GET", "/compliance/whistleblowing-reports", route167],
  ["POST", "/compliance/whistleblowing-submissions", route168],
  ["GET", "/compliance/whistleblowing-summaries", route169],
  ["GET", "/external/affiliations", route175],
  ["POST", "/external/affiliations", route175],
  ["DELETE", "/external/affiliations/:affiliation", route174],
  ["GET", "/external/affiliations/:affiliation/notes", route171],
  ["POST", "/external/affiliations/:affiliation/notes", route171],
  ["DELETE", "/external/affiliations/:affiliation/notes/:note", route170],
  ["GET", "/external/affiliations/:affiliation/roles", route173],
  ["POST", "/external/affiliations/:affiliation/roles", route173],
  ["DELETE", "/external/affiliations/:affiliation/roles/:role", route172],
  ["GET", "/external/bank-accounts", route177],
  ["POST", "/external/bank-accounts", route177],
  ["DELETE", "/external/bank-accounts/:bankAccount", route176],
  ["GET", "/external/contacts", route179],
  ["POST", "/external/contacts", route179],
  ["DELETE", "/external/contacts/:contact", route178],
  ["GET", "/external/counterparties", route181],
  ["POST", "/external/counterparties", route181],
  ["DELETE", "/external/counterparties/:counterparty", route180],
  ["GET", "/external/credit-limits", route183],
  ["POST", "/external/credit-limits", route183],
  ["GET", "/external/credit-limits/effective", route182],
  ["GET", "/external/organizations", route191],
  ["POST", "/external/organizations", route191],
  ["POST", "/external/organizations/registrations", route190],
  ["DELETE", "/external/organizations/:organization", route189],
  ["GET", "/external/organizations/:organization/chart", route184],
  ["GET", "/external/organizations/:organization/departments", route186],
  ["POST", "/external/organizations/:organization/departments", route186],
  ["DELETE", "/external/organizations/:organization/departments/:department", route185],
  ["GET", "/external/organizations/:organization/notes", route188],
  ["POST", "/external/organizations/:organization/notes", route188],
  ["DELETE", "/external/organizations/:organization/notes/:note", route187],
  ["GET", "/external/people", route196],
  ["POST", "/external/people", route196],
  ["POST", "/external/people/registrations", route195],
  ["DELETE", "/external/people/:person", route194],
  ["GET", "/external/people/:person/notes", route193],
  ["POST", "/external/people/:person/notes", route193],
  ["DELETE", "/external/people/:person/notes/:note", route192],
  ["GET", "/external/screenings", route198],
  ["POST", "/external/screenings", route198],
  ["DELETE", "/external/screenings/:screening", route197],
  ["GET", "/goal/objectives", route204],
  ["POST", "/goal/objectives", route204],
  ["GET", "/goal/objectives/indicators", route201],
  ["POST", "/goal/objectives/indicators", route201],
  ["DELETE", "/goal/objectives/indicators/:indicator", route200],
  ["GET", "/goal/objectives/measurements", route203],
  ["POST", "/goal/objectives/measurements", route203],
  ["DELETE", "/goal/objectives/measurements/:measurement", route202],
  ["DELETE", "/goal/objectives/:objective", route199],
  ["GET", "/governance/meetings", route209],
  ["POST", "/governance/meetings", route209],
  ["GET", "/governance/meetings/:meeting", route208],
  ["POST", "/governance/meetings/:meeting/minutes", route205],
  ["POST", "/governance/meetings/:meeting/resolutions", route206],
  ["POST", "/governance/meetings/:meeting/signatures", route207],
  ["GET", "/governance/regulations", route214],
  ["POST", "/governance/regulations", route214],
  ["GET", "/governance/regulations/effective", route213],
  ["GET", "/governance/regulations/:regulation/acknowledgments", route210],
  ["POST", "/governance/regulations/:regulation/acknowledgments", route210],
  ["GET", "/governance/regulations/:regulation/events", route211],
  ["POST", "/governance/regulations/:regulation/events", route211],
  [
    "GET",
    "/governance/regulations/:regulation/revisions/:revision/documents/:attachmentId",
    route212,
  ],
  ["GET", "/governance/resolution-articles", route215],
  ["POST", "/governance/resolution-articles", route215],
  ["GET", "/governance/resolution-inspections", route216],
  ["POST", "/governance/resolution-inspections", route216],
  ["GET", "/governance/shareholder-classes", route217],
  ["POST", "/governance/shareholder-classes", route217],
  ["GET", "/governance/shareholder-inspections", route218],
  ["POST", "/governance/shareholder-inspections", route218],
  ["GET", "/governance/shareholder-movements", route219],
  ["POST", "/governance/shareholder-movements", route219],
  ["GET", "/governance/shareholder-register", route220],
  ["GET", "/governance/shareholders", route223],
  ["POST", "/governance/shareholders", route223],
  ["GET", "/governance/shareholders/:shareholder", route222],
  ["POST", "/governance/shareholders/:shareholder/links", route221],
  ["GET", "/governance/written-resolutions", route226],
  ["POST", "/governance/written-resolutions", route226],
  ["GET", "/governance/written-resolutions/:writtenResolution", route225],
  ["POST", "/governance/written-resolutions/:writtenResolution/consents", route224],
  ["GET", "/knowledge/announcements", route230],
  ["POST", "/knowledge/announcements", route230],
  ["DELETE", "/knowledge/announcements/:announcement", route229],
  ["GET", "/knowledge/announcements/:announcement/acknowledgments", route227],
  ["POST", "/knowledge/announcements/:announcement/acknowledgments", route227],
  ["POST", "/knowledge/announcements/:announcement/reminders", route228],
  ["GET", "/knowledge/documents", route232],
  ["POST", "/knowledge/documents", route232],
  ["DELETE", "/knowledge/documents/:document", route231],
  ["GET", "/marketing/campaigns", route238],
  ["POST", "/marketing/campaigns", route238],
  ["GET", "/marketing/campaigns/members", route236],
  ["POST", "/marketing/campaigns/members", route236],
  ["POST", "/marketing/campaigns/members/additions", route235],
  ["GET", "/marketing/campaigns/summaries", route237],
  ["DELETE", "/marketing/campaigns/:campaign", route234],
  ["DELETE", "/marketing/campaigns/:campaign/members/:type/:record", route233],
  ["GET", "/marketing/leads", route240],
  ["POST", "/marketing/leads", route240],
  ["DELETE", "/marketing/leads/:lead", route239],
  ["GET", "/safety/accidents", route242],
  ["POST", "/safety/accidents", route242],
  ["GET", "/safety/accidents/reports", route241],
  ["POST", "/safety/accidents/reports", route241],
  ["GET", "/safety/committees", route244],
  ["POST", "/safety/committees", route244],
  ["GET", "/safety/committees/meetings", route243],
  ["POST", "/safety/committees/meetings", route243],
  ["GET", "/safety/driving/alcohol-checks", route245],
  ["POST", "/safety/driving/alcohol-checks", route245],
  ["GET", "/safety/driving/detectors", route246],
  ["POST", "/safety/driving/detectors", route246],
  ["GET", "/safety/driving/logs", route247],
  ["POST", "/safety/driving/logs", route247],
  ["GET", "/safety/driving/maintenances", route248],
  ["POST", "/safety/driving/maintenances", route248],
  ["GET", "/safety/driving/managers", route249],
  ["POST", "/safety/driving/managers", route249],
  ["GET", "/safety/health/access-events", route250],
  ["GET", "/safety/health/designations", route251],
  ["POST", "/safety/health/designations", route251],
  ["GET", "/safety/health/records", route253],
  ["POST", "/safety/health/records", route253],
  ["GET", "/safety/health/records/:record", route252],
  ["GET", "/support/inquiries", route259],
  ["POST", "/support/inquiries", route259],
  ["GET", "/support/inquiries/disclosure", route258],
  ["GET", "/support/inquiries/:inquiry/entries", route254],
  ["POST", "/support/inquiries/:inquiry/entries", route254],
  ["POST", "/support/inquiries/:inquiry/erasure", route255],
  ["GET", "/support/inquiries/:inquiry/harassment", route256],
  ["POST", "/support/inquiries/:inquiry/harassment", route256],
  ["GET", "/support/inquiries/:inquiry/links", route257],
  ["POST", "/support/inquiries/:inquiry/links", route257],
  ["GET", "/system/accounts", route267],
  ["POST", "/system/accounts", route267],
  ["GET", "/system/accounts/:accountId", route266],
  ["PATCH", "/system/accounts/:accountId", route266],
  ["GET", "/system/accounts/:accountId/identities", route261],
  ["POST", "/system/accounts/:accountId/identities", route261],
  ["GET", "/system/accounts/:accountId/identities/:identityId", route260],
  ["DELETE", "/system/accounts/:accountId/identities/:identityId", route260],
  ["POST", "/system/accounts/:accountId/passkey-enrollments", route262],
  ["PATCH", "/system/accounts/:accountId/password-credentials", route263],
  ["GET", "/system/accounts/:accountId/role-bindings", route265],
  ["POST", "/system/accounts/:accountId/role-bindings", route265],
  ["DELETE", "/system/accounts/:accountId/role-bindings/:bindingId", route264],
  ["POST", "/system/attachments", route272],
  ["POST", "/system/attachments/purge-unlinked", route271],
  ["GET", "/system/attachments/:attachmentId", route270],
  ["GET", "/system/attachments/:attachmentId/preservations", route269],
  ["POST", "/system/attachments/:attachmentId/preservations", route269],
  ["POST", "/system/attachments/:attachmentId/preservations/:preservationId/release", route268],
  ["GET", "/system/audit-disclosure-policies", route273],
  ["POST", "/system/audit-disclosure-policies", route273],
  ["GET", "/system/audit-events", route275],
  ["GET", "/system/audit-events/:eventId", route274],
  ["POST", "/system/auth/password/reset", route276],
  ["PATCH", "/system/auth/password/reset", route276],
  ["GET", "/system/batch-jobs", route277],
  ["POST", "/system/bootstrap", route278],
  ["GET", "/system/connectors", route280],
  ["POST", "/system/connectors", route280],
  ["PATCH", "/system/connectors/:connectorId", route279],
  ["GET", "/system/health", route281],
  ["POST", "/system/machine-sessions", route282],
  ["GET", "/system/notifications", route284],
  ["POST", "/system/notifications", route284],
  ["PATCH", "/system/notifications", route284],
  ["GET", "/system/notifications/unread-count", route285],
  ["GET", "/system/notifications/:notification", route283],
  ["PATCH", "/system/notifications/:notification", route283],
  ["DELETE", "/system/notifications/:notification", route283],
  ["POST", "/system/passkey-recoveries", route286],
  ["GET", "/system/permission-definitions", route287],
  ["GET", "/system/principals", route291],
  ["POST", "/system/principals", route291],
  ["GET", "/system/principals/:principalId", route290],
  ["PATCH", "/system/principals/:principalId", route290],
  ["GET", "/system/principals/:principalId/machine-credentials", route289],
  ["POST", "/system/principals/:principalId/machine-credentials", route289],
  ["DELETE", "/system/principals/:principalId/machine-credentials/:credentialId", route288],
  ["GET", "/system/proposals/:number/versions/:version", route292],
  ["GET", "/system/roles", route294],
  ["POST", "/system/roles", route294],
  ["GET", "/system/roles/:roleId", route293],
  ["PATCH", "/system/roles/:roleId", route293],
  ["DELETE", "/system/roles/:roleId", route293],
  ["POST", "/system/step-up-grants", route295],
  ["GET", "/talent/development", route297],
  ["POST", "/talent/development", route297],
  ["DELETE", "/talent/development/:development", route296],
  ["GET", "/talent/meetings", route299],
  ["POST", "/talent/meetings", route299],
  ["DELETE", "/talent/meetings/:meeting", route298],
  ["GET", "/talent/recognition", route301],
  ["POST", "/talent/recognition", route301],
  ["DELETE", "/talent/recognition/:recognition", route300],
  ["GET", "/talent/recruitments/applications", route302],
  ["POST", "/talent/recruitments/applications", route302],
  ["GET", "/talent/recruitments/erasures", route303],
  ["POST", "/talent/recruitments/erasures", route303],
  ["GET", "/talent/recruitments/postings", route304],
  ["POST", "/talent/recruitments/postings", route304],
  ["GET", "/talent/responses", route306],
  ["POST", "/talent/responses", route306],
  ["DELETE", "/talent/responses/:response", route305],
  ["GET", "/talent/reviews/cycles", route308],
  ["POST", "/talent/reviews/cycles", route308],
  ["GET", "/talent/reviews/cycles/:cycle", route307],
  ["GET", "/talent/reviews/sheets", route312],
  ["POST", "/talent/reviews/sheets", route312],
  ["GET", "/talent/reviews/sheets/:sheet", route311],
  ["POST", "/talent/reviews/sheets/:sheet/commands", route309],
  ["GET", "/talent/reviews/sheets/:sheet/history", route310],
  ["GET", "/talent/surveys", route314],
  ["POST", "/talent/surveys", route314],
  ["DELETE", "/talent/surveys/:survey", route313],
  ["GET", "/work/plans/phases", route317],
  ["POST", "/work/plans/phases", route317],
  ["DELETE", "/work/plans/phases/:phase", route316],
  ["GET", "/work/plans/phases/:phase/impact", route315],
  ["GET", "/work/plans/reports", route319],
  ["POST", "/work/plans/reports", route319],
  ["DELETE", "/work/plans/reports/:report", route318],
  ["GET", "/work/projects", route321],
  ["POST", "/work/projects", route321],
  ["DELETE", "/work/projects/:record", route320],
  ["GET", "/work/routines/definitions", route324],
  ["POST", "/work/routines/definitions", route324],
  ["DELETE", "/work/routines/definitions/:slug", route323],
  ["POST", "/work/routines/definitions/:slug/replacement", route322],
  ["GET", "/work/routines/runs", route326],
  ["POST", "/work/routines/runs", route326],
  ["DELETE", "/work/routines/runs/:run", route325],
  ["GET", "/work/tasks", route338],
  ["POST", "/work/tasks", route338],
  ["GET", "/work/tasks/:task", route337],
  ["DELETE", "/work/tasks/:task", route337],
  ["POST", "/work/tasks/:task/accept", route327],
  ["POST", "/work/tasks/:task/approve", route328],
  ["POST", "/work/tasks/:task/cancel", route329],
  ["GET", "/work/tasks/:task/evidence/:attachmentId", route330],
  ["POST", "/work/tasks/:task/handovers", route333],
  ["POST", "/work/tasks/:task/handovers/accept", route331],
  ["POST", "/work/tasks/:task/handovers/decline", route332],
  ["GET", "/work/tasks/:task/history", route334],
  ["POST", "/work/tasks/:task/results", route335],
  ["POST", "/work/tasks/:task/return", route336],
]

export function createRuntimeApp() {
  const app = createAppBase()
  for (const [method, path, load] of ROUTES) {
    app.on(method, path, lazyRouteHandlers(load, method, path))
  }
  return app
}
