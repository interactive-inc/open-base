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
const route3: RouteModuleLoader = () => import("@/routes/accounting.expenses")
const route7: RouteModuleLoader = () => import("@/routes/accounting.fixed-assets")
const route4: RouteModuleLoader = () => import("@/routes/accounting.fixed-assets.$asset.schedule")
const route5: RouteModuleLoader = () => import("@/routes/accounting.fixed-assets.property-tax")
const route6: RouteModuleLoader = () => import("@/routes/accounting.fixed-assets.runs")
const route10: RouteModuleLoader = () => import("@/routes/accounting.invoices")
const route8: RouteModuleLoader = () => import("@/routes/accounting.invoices.payments")
const route9: RouteModuleLoader = () => import("@/routes/accounting.invoices.receivables")
const route11: RouteModuleLoader = () => import("@/routes/accounting.journals.accounts")
const route12: RouteModuleLoader = () => import("@/routes/accounting.journals.entries")
const route13: RouteModuleLoader = () => import("@/routes/accounting.journals.ledgers")
const route14: RouteModuleLoader = () => import("@/routes/accounting.journals.periods")
const route15: RouteModuleLoader = () => import("@/routes/accounting.journals.trial-balances")
const route16: RouteModuleLoader = () => import("@/routes/accounting.taxes.calculations")
const route17: RouteModuleLoader = () => import("@/routes/accounting.taxes.deductions")
const route18: RouteModuleLoader = () => import("@/routes/accounting.taxes.profiles")
const route19: RouteModuleLoader = () => import("@/routes/accounting.taxes.rules")
const route24: RouteModuleLoader = () => import("@/routes/app.collections")
const route20: RouteModuleLoader = () => import("@/routes/app.collections.exceptions")
const route21: RouteModuleLoader = () => import("@/routes/app.collections.grants")
const route22: RouteModuleLoader = () => import("@/routes/app.collections.inspect")
const route23: RouteModuleLoader = () => import("@/routes/app.collections.search")
const route26: RouteModuleLoader = () => import("@/routes/asset.bookings")
const route25: RouteModuleLoader = () => import("@/routes/asset.bookings.$booking")
const route28: RouteModuleLoader = () => import("@/routes/asset.equipment")
const route27: RouteModuleLoader = () => import("@/routes/asset.equipment.$equipment")
const route32: RouteModuleLoader = () => import("@/routes/asset.licenses")
const route29: RouteModuleLoader = () => import("@/routes/asset.licenses.$license")
const route31: RouteModuleLoader = () => import("@/routes/asset.licenses.assignments")
const route30: RouteModuleLoader = () => import("@/routes/asset.licenses.assignments.$assignment")
const route34: RouteModuleLoader = () => import("@/routes/asset.vehicles")
const route33: RouteModuleLoader = () => import("@/routes/asset.vehicles.$vehicle")
const route35: RouteModuleLoader = () => import("@/routes/attendance.leave")
const route36: RouteModuleLoader = () => import("@/routes/attendance.schedules")
const route37: RouteModuleLoader = () => import("@/routes/attendance.shifts")
const route39: RouteModuleLoader = () => import("@/routes/catalog.offerings")
const route38: RouteModuleLoader = () => import("@/routes/catalog.offerings.$offering")
const route41: RouteModuleLoader = () => import("@/routes/catalog.price-lists")
const route40: RouteModuleLoader = () => import("@/routes/catalog.price-lists.$priceList")
const route45: RouteModuleLoader = () => import("@/routes/commerce.activities")
const route42: RouteModuleLoader = () => import("@/routes/commerce.activities.$activity")
const route43: RouteModuleLoader = () => import("@/routes/commerce.activities.counts")
const route44: RouteModuleLoader = () => import("@/routes/commerce.activities.summaries")
const route46: RouteModuleLoader = () => import("@/routes/commerce.contracts")
const route48: RouteModuleLoader = () => import("@/routes/commerce.inventory.items")
const route47: RouteModuleLoader = () => import("@/routes/commerce.inventory.items.$item")
const route50: RouteModuleLoader = () => import("@/routes/commerce.inventory.locations")
const route49: RouteModuleLoader = () => import("@/routes/commerce.inventory.locations.$location")
const route51: RouteModuleLoader = () => import("@/routes/commerce.inventory.movements")
const route52: RouteModuleLoader = () => import("@/routes/commerce.inventory.on-hand")
const route53: RouteModuleLoader = () => import("@/routes/commerce.inventory.stocktakes")
const route54: RouteModuleLoader = () => import("@/routes/commerce.inventory.valuation")
const route58: RouteModuleLoader = () => import("@/routes/commerce.opportunities")
const route55: RouteModuleLoader = () => import("@/routes/commerce.opportunities.$opportunity")
const route57: RouteModuleLoader = () => import("@/routes/commerce.opportunities.stages")
const route56: RouteModuleLoader = () => import("@/routes/commerce.opportunities.stages.$stage")
const route59: RouteModuleLoader = () => import("@/routes/commerce.orders")
const route60: RouteModuleLoader = () => import("@/routes/commerce.purchases")
const route61: RouteModuleLoader = () => import("@/routes/commerce.quotations")
const route66: RouteModuleLoader = () => import("@/routes/commerce.targets")
const route63: RouteModuleLoader = () => import("@/routes/commerce.targets.$target")
const route62: RouteModuleLoader = () => import("@/routes/commerce.targets.$target.outlook")
const route65: RouteModuleLoader = () => import("@/routes/commerce.targets.snapshots")
const route64: RouteModuleLoader = () => import("@/routes/commerce.targets.snapshots.$snapshot")
const route67: RouteModuleLoader = () => import("@/routes/company.account-directory")
const route68: RouteModuleLoader = () => import("@/routes/company.account-employee-links")
const route77: RouteModuleLoader = () => import("@/routes/company.application-requests")
const route73: RouteModuleLoader = () =>
  import("@/routes/company.application-requests.$applicationRequest")
const route69: RouteModuleLoader = () =>
  import("@/routes/company.application-requests.$applicationRequest.approve")
const route70: RouteModuleLoader = () =>
  import("@/routes/company.application-requests.$applicationRequest.reassign-workflow-step")
const route71: RouteModuleLoader = () =>
  import("@/routes/company.application-requests.$applicationRequest.reject")
const route72: RouteModuleLoader = () =>
  import("@/routes/company.application-requests.$applicationRequest.resubmit")
const route74: RouteModuleLoader = () => import("@/routes/company.application-requests.admin")
const route75: RouteModuleLoader = () => import("@/routes/company.application-requests.inbox")
const route76: RouteModuleLoader = () => import("@/routes/company.application-requests.me")
const route78: RouteModuleLoader = () =>
  import("@/routes/company.application-requests.workflow-repairs")
const route81: RouteModuleLoader = () => import("@/routes/company.application-templates")
const route79: RouteModuleLoader = () => import("@/routes/company.application-templates.$code")
const route80: RouteModuleLoader = () =>
  import("@/routes/company.application-templates.$code.workflow")
const route83: RouteModuleLoader = () => import("@/routes/company.approval-delegations")
const route82: RouteModuleLoader = () =>
  import("@/routes/company.approval-delegations.$approvalDelegation")
const route84: RouteModuleLoader = () => import("@/routes/company.audit-event-exports")
const route86: RouteModuleLoader = () => import("@/routes/company.audit-events")
const route85: RouteModuleLoader = () => import("@/routes/company.audit-events.$eventId")
const route87: RouteModuleLoader = () => import("@/routes/company.authority-resolutions")
const route88: RouteModuleLoader = () => import("@/routes/company.bootstrap")
const route89: RouteModuleLoader = () => import("@/routes/company.capabilities")
const route90: RouteModuleLoader = () => import("@/routes/company.changes")
const route91: RouteModuleLoader = () => import("@/routes/company.current-profile")
const route93: RouteModuleLoader = () => import("@/routes/company.dashboard")
const route92: RouteModuleLoader = () => import("@/routes/company.dashboard.management")
const route94: RouteModuleLoader = () => import("@/routes/company.definitions")
const route96: RouteModuleLoader = () => import("@/routes/company.employee-directory")
const route95: RouteModuleLoader = () => import("@/routes/company.employee-directory.$code")
const route97: RouteModuleLoader = () => import("@/routes/company.employee-lifecycle.$code.events")
const route98: RouteModuleLoader = () => import("@/routes/company.employee-lifecycle.$code.state")
const route99: RouteModuleLoader = () => import("@/routes/company.employee-registrations")
const route100: RouteModuleLoader = () => import("@/routes/company.employees")
const route101: RouteModuleLoader = () => import("@/routes/company.employment-start-corrections")
const route102: RouteModuleLoader = () => import("@/routes/company.employments")
const route103: RouteModuleLoader = () => import("@/routes/company.external-identity-imports")
const route104: RouteModuleLoader = () => import("@/routes/company.features")
const route105: RouteModuleLoader = () => import("@/routes/company.grade-assignment-history")
const route106: RouteModuleLoader = () => import("@/routes/company.inbox.counts")
const route107: RouteModuleLoader = () => import("@/routes/company.my-direct-reports")
const route108: RouteModuleLoader = () => import("@/routes/company.my-organization-units")
const route109: RouteModuleLoader = () => import("@/routes/company.my-profile")
const route110: RouteModuleLoader = () => import("@/routes/company.my-unit-access")
const route111: RouteModuleLoader = () => import("@/routes/company.notifications")
const route112: RouteModuleLoader = () => import("@/routes/company.officers")
const route113: RouteModuleLoader = () => import("@/routes/company.organization-changes")
const route114: RouteModuleLoader = () => import("@/routes/company.organization-profile")
const route115: RouteModuleLoader = () => import("@/routes/company.organization-snapshots")
const route116: RouteModuleLoader = () => import("@/routes/company.organization-tree")
const route119: RouteModuleLoader = () => import("@/routes/company.organization-units")
const route118: RouteModuleLoader = () => import("@/routes/company.organization-units.$code")
const route117: RouteModuleLoader = () =>
  import("@/routes/company.organization-units.$code.members")
const route120: RouteModuleLoader = () => import("@/routes/company.people")
const route121: RouteModuleLoader = () => import("@/routes/company.person-external-accounts")
const route123: RouteModuleLoader = () => import("@/routes/company.personal-data-erasure-requests")
const route122: RouteModuleLoader = () =>
  import("@/routes/company.personal-data-erasure-requests.$personalDataErasureRequest.execute")
const route124: RouteModuleLoader = () => import("@/routes/company.personnel-action-events")
const route125: RouteModuleLoader = () => import("@/routes/company.personnel-action-executions")
const route126: RouteModuleLoader = () => import("@/routes/company.personnel-action-requests")
const route127: RouteModuleLoader = () => import("@/routes/company.personnel-actions")
const route128: RouteModuleLoader = () => import("@/routes/company.personnel-annotations")
const route129: RouteModuleLoader = () => import("@/routes/company.profile")
const route130: RouteModuleLoader = () => import("@/routes/company.reporting-lines.$employeeCode")
const route131: RouteModuleLoader = () =>
  import("@/routes/company.resource-history.$type.$resource")
const route132: RouteModuleLoader = () => import("@/routes/company.unit-roles")
const route137: RouteModuleLoader = () => import("@/routes/company.units")
const route136: RouteModuleLoader = () => import("@/routes/company.units.$unit")
const route133: RouteModuleLoader = () => import("@/routes/company.units.$unit.members.$account")
const route134: RouteModuleLoader = () => import("@/routes/company.units.$unit.privacy")
const route135: RouteModuleLoader = () => import("@/routes/company.units.$unit.roles.$role")
const route138: RouteModuleLoader = () => import("@/routes/compliance.incident-deadlines")
const route144: RouteModuleLoader = () => import("@/routes/compliance.incidents")
const route143: RouteModuleLoader = () => import("@/routes/compliance.incidents.$incident")
const route139: RouteModuleLoader = () => import("@/routes/compliance.incidents.$incident.entries")
const route140: RouteModuleLoader = () =>
  import("@/routes/compliance.incidents.$incident.judgments")
const route141: RouteModuleLoader = () =>
  import("@/routes/compliance.incidents.$incident.reminders")
const route142: RouteModuleLoader = () => import("@/routes/compliance.incidents.$incident.reports")
const route145: RouteModuleLoader = () => import("@/routes/compliance.privacy-notices")
const route146: RouteModuleLoader = () => import("@/routes/compliance.privacy-provisions")
const route151: RouteModuleLoader = () => import("@/routes/compliance.privacy-requests")
const route147: RouteModuleLoader = () =>
  import("@/routes/compliance.privacy-requests.$privacyRequest.actions")
const route148: RouteModuleLoader = () =>
  import("@/routes/compliance.privacy-requests.$privacyRequest.disclosures")
const route149: RouteModuleLoader = () =>
  import("@/routes/compliance.privacy-requests.$privacyRequest.erasures")
const route150: RouteModuleLoader = () =>
  import("@/routes/compliance.privacy-requests.$privacyRequest.verifications")
const route152: RouteModuleLoader = () => import("@/routes/compliance.whistleblowing-access-events")
const route153: RouteModuleLoader = () => import("@/routes/compliance.whistleblowing-designations")
const route154: RouteModuleLoader = () => import("@/routes/compliance.whistleblowing-entries")
const route155: RouteModuleLoader = () => import("@/routes/compliance.whistleblowing-exclusions")
const route156: RouteModuleLoader = () => import("@/routes/compliance.whistleblowing-follow-ups")
const route157: RouteModuleLoader = () => import("@/routes/compliance.whistleblowing-handlers")
const route158: RouteModuleLoader = () => import("@/routes/compliance.whistleblowing-notices")
const route159: RouteModuleLoader = () =>
  import("@/routes/compliance.whistleblowing-report-contents")
const route160: RouteModuleLoader = () =>
  import("@/routes/compliance.whistleblowing-report-revisions")
const route161: RouteModuleLoader = () => import("@/routes/compliance.whistleblowing-reports")
const route162: RouteModuleLoader = () => import("@/routes/compliance.whistleblowing-submissions")
const route163: RouteModuleLoader = () => import("@/routes/compliance.whistleblowing-summaries")
const route169: RouteModuleLoader = () => import("@/routes/external.affiliations")
const route168: RouteModuleLoader = () => import("@/routes/external.affiliations.$affiliation")
const route165: RouteModuleLoader = () =>
  import("@/routes/external.affiliations.$affiliation.notes")
const route164: RouteModuleLoader = () =>
  import("@/routes/external.affiliations.$affiliation.notes.$note")
const route167: RouteModuleLoader = () =>
  import("@/routes/external.affiliations.$affiliation.roles")
const route166: RouteModuleLoader = () =>
  import("@/routes/external.affiliations.$affiliation.roles.$role")
const route171: RouteModuleLoader = () => import("@/routes/external.bank-accounts")
const route170: RouteModuleLoader = () => import("@/routes/external.bank-accounts.$bankAccount")
const route173: RouteModuleLoader = () => import("@/routes/external.contacts")
const route172: RouteModuleLoader = () => import("@/routes/external.contacts.$contact")
const route175: RouteModuleLoader = () => import("@/routes/external.counterparties")
const route174: RouteModuleLoader = () => import("@/routes/external.counterparties.$counterparty")
const route177: RouteModuleLoader = () => import("@/routes/external.credit-limits")
const route176: RouteModuleLoader = () => import("@/routes/external.credit-limits.effective")
const route185: RouteModuleLoader = () => import("@/routes/external.organizations")
const route183: RouteModuleLoader = () => import("@/routes/external.organizations.$organization")
const route178: RouteModuleLoader = () =>
  import("@/routes/external.organizations.$organization.chart")
const route180: RouteModuleLoader = () =>
  import("@/routes/external.organizations.$organization.departments")
const route179: RouteModuleLoader = () =>
  import("@/routes/external.organizations.$organization.departments.$department")
const route182: RouteModuleLoader = () =>
  import("@/routes/external.organizations.$organization.notes")
const route181: RouteModuleLoader = () =>
  import("@/routes/external.organizations.$organization.notes.$note")
const route184: RouteModuleLoader = () => import("@/routes/external.organizations.registrations")
const route190: RouteModuleLoader = () => import("@/routes/external.people")
const route188: RouteModuleLoader = () => import("@/routes/external.people.$person")
const route187: RouteModuleLoader = () => import("@/routes/external.people.$person.notes")
const route186: RouteModuleLoader = () => import("@/routes/external.people.$person.notes.$note")
const route189: RouteModuleLoader = () => import("@/routes/external.people.registrations")
const route192: RouteModuleLoader = () => import("@/routes/external.screenings")
const route191: RouteModuleLoader = () => import("@/routes/external.screenings.$screening")
const route198: RouteModuleLoader = () => import("@/routes/goal.objectives")
const route193: RouteModuleLoader = () => import("@/routes/goal.objectives.$objective")
const route195: RouteModuleLoader = () => import("@/routes/goal.objectives.indicators")
const route194: RouteModuleLoader = () => import("@/routes/goal.objectives.indicators.$indicator")
const route197: RouteModuleLoader = () => import("@/routes/goal.objectives.measurements")
const route196: RouteModuleLoader = () =>
  import("@/routes/goal.objectives.measurements.$measurement")
const route203: RouteModuleLoader = () => import("@/routes/governance.meetings")
const route202: RouteModuleLoader = () => import("@/routes/governance.meetings.$meeting")
const route199: RouteModuleLoader = () => import("@/routes/governance.meetings.$meeting.minutes")
const route200: RouteModuleLoader = () =>
  import("@/routes/governance.meetings.$meeting.resolutions")
const route201: RouteModuleLoader = () => import("@/routes/governance.meetings.$meeting.signatures")
const route207: RouteModuleLoader = () => import("@/routes/governance.regulations")
const route204: RouteModuleLoader = () =>
  import("@/routes/governance.regulations.$regulation.acknowledgments")
const route205: RouteModuleLoader = () =>
  import("@/routes/governance.regulations.$regulation.events")
const route206: RouteModuleLoader = () => import("@/routes/governance.regulations.effective")
const route208: RouteModuleLoader = () => import("@/routes/governance.resolution-articles")
const route209: RouteModuleLoader = () => import("@/routes/governance.resolution-inspections")
const route210: RouteModuleLoader = () => import("@/routes/governance.shareholder-classes")
const route211: RouteModuleLoader = () => import("@/routes/governance.shareholder-inspections")
const route212: RouteModuleLoader = () => import("@/routes/governance.shareholder-movements")
const route213: RouteModuleLoader = () => import("@/routes/governance.shareholder-register")
const route216: RouteModuleLoader = () => import("@/routes/governance.shareholders")
const route215: RouteModuleLoader = () => import("@/routes/governance.shareholders.$shareholder")
const route214: RouteModuleLoader = () =>
  import("@/routes/governance.shareholders.$shareholder.links")
const route219: RouteModuleLoader = () => import("@/routes/governance.written-resolutions")
const route218: RouteModuleLoader = () =>
  import("@/routes/governance.written-resolutions.$writtenResolution")
const route217: RouteModuleLoader = () =>
  import("@/routes/governance.written-resolutions.$writtenResolution.consents")
const route223: RouteModuleLoader = () => import("@/routes/knowledge.announcements")
const route222: RouteModuleLoader = () => import("@/routes/knowledge.announcements.$announcement")
const route220: RouteModuleLoader = () =>
  import("@/routes/knowledge.announcements.$announcement.acknowledgments")
const route221: RouteModuleLoader = () =>
  import("@/routes/knowledge.announcements.$announcement.reminders")
const route225: RouteModuleLoader = () => import("@/routes/knowledge.documents")
const route224: RouteModuleLoader = () => import("@/routes/knowledge.documents.$document")
const route231: RouteModuleLoader = () => import("@/routes/marketing.campaigns")
const route227: RouteModuleLoader = () => import("@/routes/marketing.campaigns.$campaign")
const route226: RouteModuleLoader = () =>
  import("@/routes/marketing.campaigns.$campaign.members.$type.$record")
const route229: RouteModuleLoader = () => import("@/routes/marketing.campaigns.members")
const route228: RouteModuleLoader = () => import("@/routes/marketing.campaigns.members.additions")
const route230: RouteModuleLoader = () => import("@/routes/marketing.campaigns.summaries")
const route233: RouteModuleLoader = () => import("@/routes/marketing.leads")
const route232: RouteModuleLoader = () => import("@/routes/marketing.leads.$lead")
const route235: RouteModuleLoader = () => import("@/routes/safety.accidents")
const route234: RouteModuleLoader = () => import("@/routes/safety.accidents.reports")
const route237: RouteModuleLoader = () => import("@/routes/safety.committees")
const route236: RouteModuleLoader = () => import("@/routes/safety.committees.meetings")
const route238: RouteModuleLoader = () => import("@/routes/safety.driving.alcohol-checks")
const route239: RouteModuleLoader = () => import("@/routes/safety.driving.detectors")
const route240: RouteModuleLoader = () => import("@/routes/safety.driving.logs")
const route241: RouteModuleLoader = () => import("@/routes/safety.driving.maintenances")
const route242: RouteModuleLoader = () => import("@/routes/safety.driving.managers")
const route243: RouteModuleLoader = () => import("@/routes/safety.health.access-events")
const route244: RouteModuleLoader = () => import("@/routes/safety.health.designations")
const route246: RouteModuleLoader = () => import("@/routes/safety.health.records")
const route245: RouteModuleLoader = () => import("@/routes/safety.health.records.$record")
const route252: RouteModuleLoader = () => import("@/routes/support.inquiries")
const route247: RouteModuleLoader = () => import("@/routes/support.inquiries.$inquiry.entries")
const route248: RouteModuleLoader = () => import("@/routes/support.inquiries.$inquiry.erasure")
const route249: RouteModuleLoader = () => import("@/routes/support.inquiries.$inquiry.harassment")
const route250: RouteModuleLoader = () => import("@/routes/support.inquiries.$inquiry.links")
const route251: RouteModuleLoader = () => import("@/routes/support.inquiries.disclosure")
const route260: RouteModuleLoader = () => import("@/routes/system.accounts")
const route259: RouteModuleLoader = () => import("@/routes/system.accounts.$accountId")
const route254: RouteModuleLoader = () => import("@/routes/system.accounts.$accountId.identities")
const route253: RouteModuleLoader = () =>
  import("@/routes/system.accounts.$accountId.identities.$identityId")
const route255: RouteModuleLoader = () =>
  import("@/routes/system.accounts.$accountId.passkey-enrollments")
const route256: RouteModuleLoader = () =>
  import("@/routes/system.accounts.$accountId.password-credentials")
const route258: RouteModuleLoader = () =>
  import("@/routes/system.accounts.$accountId.role-bindings")
const route257: RouteModuleLoader = () =>
  import("@/routes/system.accounts.$accountId.role-bindings.$bindingId")
const route265: RouteModuleLoader = () => import("@/routes/system.attachments")
const route263: RouteModuleLoader = () => import("@/routes/system.attachments.$attachmentId")
const route262: RouteModuleLoader = () =>
  import("@/routes/system.attachments.$attachmentId.preservations")
const route261: RouteModuleLoader = () =>
  import("@/routes/system.attachments.$attachmentId.preservations.$preservationId.release")
const route264: RouteModuleLoader = () => import("@/routes/system.attachments.purge-unlinked")
const route266: RouteModuleLoader = () => import("@/routes/system.audit-disclosure-policies")
const route268: RouteModuleLoader = () => import("@/routes/system.audit-events")
const route267: RouteModuleLoader = () => import("@/routes/system.audit-events.$eventId")
const route269: RouteModuleLoader = () => import("@/routes/system.auth.password.reset")
const route270: RouteModuleLoader = () => import("@/routes/system.batch-jobs")
const route271: RouteModuleLoader = () => import("@/routes/system.bootstrap")
const route273: RouteModuleLoader = () => import("@/routes/system.connectors")
const route272: RouteModuleLoader = () => import("@/routes/system.connectors.$connectorId")
const route274: RouteModuleLoader = () => import("@/routes/system.health")
const route275: RouteModuleLoader = () => import("@/routes/system.machine-sessions")
const route277: RouteModuleLoader = () => import("@/routes/system.notifications")
const route276: RouteModuleLoader = () => import("@/routes/system.notifications.$notification")
const route278: RouteModuleLoader = () => import("@/routes/system.notifications.unread-count")
const route279: RouteModuleLoader = () => import("@/routes/system.passkey-recoveries")
const route280: RouteModuleLoader = () => import("@/routes/system.permission-definitions")
const route284: RouteModuleLoader = () => import("@/routes/system.principals")
const route283: RouteModuleLoader = () => import("@/routes/system.principals.$principalId")
const route282: RouteModuleLoader = () =>
  import("@/routes/system.principals.$principalId.machine-credentials")
const route281: RouteModuleLoader = () =>
  import("@/routes/system.principals.$principalId.machine-credentials.$credentialId")
const route285: RouteModuleLoader = () =>
  import("@/routes/system.proposals.$number.versions.$version")
const route287: RouteModuleLoader = () => import("@/routes/system.roles")
const route286: RouteModuleLoader = () => import("@/routes/system.roles.$roleId")
const route288: RouteModuleLoader = () => import("@/routes/system.step-up-grants")
const route290: RouteModuleLoader = () => import("@/routes/talent.development")
const route289: RouteModuleLoader = () => import("@/routes/talent.development.$development")
const route292: RouteModuleLoader = () => import("@/routes/talent.meetings")
const route291: RouteModuleLoader = () => import("@/routes/talent.meetings.$meeting")
const route294: RouteModuleLoader = () => import("@/routes/talent.recognition")
const route293: RouteModuleLoader = () => import("@/routes/talent.recognition.$recognition")
const route295: RouteModuleLoader = () => import("@/routes/talent.recruitments.applications")
const route296: RouteModuleLoader = () => import("@/routes/talent.recruitments.erasures")
const route297: RouteModuleLoader = () => import("@/routes/talent.recruitments.postings")
const route299: RouteModuleLoader = () => import("@/routes/talent.responses")
const route298: RouteModuleLoader = () => import("@/routes/talent.responses.$response")
const route301: RouteModuleLoader = () => import("@/routes/talent.reviews.cycles")
const route300: RouteModuleLoader = () => import("@/routes/talent.reviews.cycles.$cycle")
const route305: RouteModuleLoader = () => import("@/routes/talent.reviews.sheets")
const route304: RouteModuleLoader = () => import("@/routes/talent.reviews.sheets.$sheet")
const route302: RouteModuleLoader = () => import("@/routes/talent.reviews.sheets.$sheet.commands")
const route303: RouteModuleLoader = () => import("@/routes/talent.reviews.sheets.$sheet.history")
const route307: RouteModuleLoader = () => import("@/routes/talent.surveys")
const route306: RouteModuleLoader = () => import("@/routes/talent.surveys.$survey")
const route310: RouteModuleLoader = () => import("@/routes/work.plans.phases")
const route309: RouteModuleLoader = () => import("@/routes/work.plans.phases.$phase")
const route308: RouteModuleLoader = () => import("@/routes/work.plans.phases.$phase.impact")
const route312: RouteModuleLoader = () => import("@/routes/work.plans.reports")
const route311: RouteModuleLoader = () => import("@/routes/work.plans.reports.$report")
const route314: RouteModuleLoader = () => import("@/routes/work.projects")
const route313: RouteModuleLoader = () => import("@/routes/work.projects.$record")
const route317: RouteModuleLoader = () => import("@/routes/work.routines.definitions")
const route316: RouteModuleLoader = () => import("@/routes/work.routines.definitions.$slug")
const route315: RouteModuleLoader = () =>
  import("@/routes/work.routines.definitions.$slug.replacement")
const route319: RouteModuleLoader = () => import("@/routes/work.routines.runs")
const route318: RouteModuleLoader = () => import("@/routes/work.routines.runs.$run")
const route331: RouteModuleLoader = () => import("@/routes/work.tasks")
const route330: RouteModuleLoader = () => import("@/routes/work.tasks.$task")
const route320: RouteModuleLoader = () => import("@/routes/work.tasks.$task.accept")
const route321: RouteModuleLoader = () => import("@/routes/work.tasks.$task.approve")
const route322: RouteModuleLoader = () => import("@/routes/work.tasks.$task.cancel")
const route323: RouteModuleLoader = () => import("@/routes/work.tasks.$task.evidence.$attachmentId")
const route326: RouteModuleLoader = () => import("@/routes/work.tasks.$task.handovers")
const route324: RouteModuleLoader = () => import("@/routes/work.tasks.$task.handovers.accept")
const route325: RouteModuleLoader = () => import("@/routes/work.tasks.$task.handovers.decline")
const route327: RouteModuleLoader = () => import("@/routes/work.tasks.$task.history")
const route328: RouteModuleLoader = () => import("@/routes/work.tasks.$task.results")
const route329: RouteModuleLoader = () => import("@/routes/work.tasks.$task.return")

const ROUTES: ReadonlyArray<readonly [RouteMethod, string, RouteModuleLoader]> = [
  ["GET", "/accounting/budgets", route2],
  ["POST", "/accounting/budgets", route2],
  ["DELETE", "/accounting/budgets/:budget", route0],
  ["GET", "/accounting/budgets/:budget/variance", route1],
  ["GET", "/accounting/expenses", route3],
  ["POST", "/accounting/expenses", route3],
  ["GET", "/accounting/fixed-assets", route7],
  ["POST", "/accounting/fixed-assets", route7],
  ["GET", "/accounting/fixed-assets/property-tax", route5],
  ["GET", "/accounting/fixed-assets/runs", route6],
  ["POST", "/accounting/fixed-assets/runs", route6],
  ["GET", "/accounting/fixed-assets/:asset/schedule", route4],
  ["GET", "/accounting/invoices", route10],
  ["POST", "/accounting/invoices", route10],
  ["GET", "/accounting/invoices/payments", route8],
  ["POST", "/accounting/invoices/payments", route8],
  ["GET", "/accounting/invoices/receivables", route9],
  ["GET", "/accounting/journals/accounts", route11],
  ["POST", "/accounting/journals/accounts", route11],
  ["GET", "/accounting/journals/entries", route12],
  ["POST", "/accounting/journals/entries", route12],
  ["GET", "/accounting/journals/ledgers", route13],
  ["GET", "/accounting/journals/periods", route14],
  ["POST", "/accounting/journals/periods", route14],
  ["GET", "/accounting/journals/trial-balances", route15],
  ["POST", "/accounting/taxes/calculations", route16],
  ["POST", "/accounting/taxes/deductions", route17],
  ["GET", "/accounting/taxes/profiles", route18],
  ["POST", "/accounting/taxes/profiles", route18],
  ["GET", "/accounting/taxes/rules", route19],
  ["POST", "/app/collections", route24],
  ["POST", "/app/collections/exceptions", route20],
  ["POST", "/app/collections/grants", route21],
  ["POST", "/app/collections/inspect", route22],
  ["POST", "/app/collections/search", route23],
  ["GET", "/asset/bookings", route26],
  ["POST", "/asset/bookings", route26],
  ["DELETE", "/asset/bookings/:booking", route25],
  ["GET", "/asset/equipment", route28],
  ["POST", "/asset/equipment", route28],
  ["DELETE", "/asset/equipment/:equipment", route27],
  ["GET", "/asset/licenses", route32],
  ["POST", "/asset/licenses", route32],
  ["GET", "/asset/licenses/assignments", route31],
  ["POST", "/asset/licenses/assignments", route31],
  ["DELETE", "/asset/licenses/assignments/:assignment", route30],
  ["DELETE", "/asset/licenses/:license", route29],
  ["GET", "/asset/vehicles", route34],
  ["POST", "/asset/vehicles", route34],
  ["DELETE", "/asset/vehicles/:vehicle", route33],
  ["GET", "/attendance/leave", route35],
  ["POST", "/attendance/leave", route35],
  ["GET", "/attendance/schedules", route36],
  ["POST", "/attendance/schedules", route36],
  ["GET", "/attendance/shifts", route37],
  ["POST", "/attendance/shifts", route37],
  ["GET", "/catalog/offerings", route39],
  ["POST", "/catalog/offerings", route39],
  ["DELETE", "/catalog/offerings/:offering", route38],
  ["GET", "/catalog/price-lists", route41],
  ["POST", "/catalog/price-lists", route41],
  ["DELETE", "/catalog/price-lists/:priceList", route40],
  ["GET", "/commerce/activities", route45],
  ["POST", "/commerce/activities", route45],
  ["GET", "/commerce/activities/counts", route43],
  ["GET", "/commerce/activities/summaries", route44],
  ["DELETE", "/commerce/activities/:activity", route42],
  ["GET", "/commerce/contracts", route46],
  ["POST", "/commerce/contracts", route46],
  ["GET", "/commerce/inventory/items", route48],
  ["POST", "/commerce/inventory/items", route48],
  ["DELETE", "/commerce/inventory/items/:item", route47],
  ["GET", "/commerce/inventory/locations", route50],
  ["POST", "/commerce/inventory/locations", route50],
  ["DELETE", "/commerce/inventory/locations/:location", route49],
  ["GET", "/commerce/inventory/movements", route51],
  ["POST", "/commerce/inventory/movements", route51],
  ["GET", "/commerce/inventory/on-hand", route52],
  ["GET", "/commerce/inventory/stocktakes", route53],
  ["POST", "/commerce/inventory/stocktakes", route53],
  ["GET", "/commerce/inventory/valuation", route54],
  ["GET", "/commerce/opportunities", route58],
  ["POST", "/commerce/opportunities", route58],
  ["GET", "/commerce/opportunities/stages", route57],
  ["POST", "/commerce/opportunities/stages", route57],
  ["DELETE", "/commerce/opportunities/stages/:stage", route56],
  ["DELETE", "/commerce/opportunities/:opportunity", route55],
  ["GET", "/commerce/orders", route59],
  ["POST", "/commerce/orders", route59],
  ["GET", "/commerce/purchases", route60],
  ["POST", "/commerce/purchases", route60],
  ["GET", "/commerce/quotations", route61],
  ["POST", "/commerce/quotations", route61],
  ["GET", "/commerce/targets", route66],
  ["POST", "/commerce/targets", route66],
  ["GET", "/commerce/targets/snapshots", route65],
  ["POST", "/commerce/targets/snapshots", route65],
  ["DELETE", "/commerce/targets/snapshots/:snapshot", route64],
  ["DELETE", "/commerce/targets/:target", route63],
  ["GET", "/commerce/targets/:target/outlook", route62],
  ["GET", "/company/account-directory", route67],
  ["GET", "/company/account-employee-links", route68],
  ["POST", "/company/account-employee-links", route68],
  ["GET", "/company/application-requests", route77],
  ["POST", "/company/application-requests", route77],
  ["GET", "/company/application-requests/admin", route74],
  ["GET", "/company/application-requests/inbox", route75],
  ["GET", "/company/application-requests/me", route76],
  ["GET", "/company/application-requests/workflow-repairs", route78],
  ["GET", "/company/application-requests/:applicationRequest", route73],
  ["PUT", "/company/application-requests/:applicationRequest", route73],
  ["DELETE", "/company/application-requests/:applicationRequest", route73],
  ["POST", "/company/application-requests/:applicationRequest/approve", route69],
  ["POST", "/company/application-requests/:applicationRequest/reassign-workflow-step", route70],
  ["POST", "/company/application-requests/:applicationRequest/reject", route71],
  ["POST", "/company/application-requests/:applicationRequest/resubmit", route72],
  ["GET", "/company/application-templates", route81],
  ["POST", "/company/application-templates", route81],
  ["GET", "/company/application-templates/:code", route79],
  ["PUT", "/company/application-templates/:code", route79],
  ["DELETE", "/company/application-templates/:code", route79],
  ["GET", "/company/application-templates/:code/workflow", route80],
  ["PUT", "/company/application-templates/:code/workflow", route80],
  ["GET", "/company/approval-delegations", route83],
  ["POST", "/company/approval-delegations", route83],
  ["DELETE", "/company/approval-delegations/:approvalDelegation", route82],
  ["POST", "/company/audit-event-exports", route84],
  ["GET", "/company/audit-events", route86],
  ["GET", "/company/audit-events/:eventId", route85],
  ["POST", "/company/authority-resolutions", route87],
  ["POST", "/company/bootstrap", route88],
  ["GET", "/company/capabilities", route89],
  ["GET", "/company/changes", route90],
  ["GET", "/company/current-profile", route91],
  ["GET", "/company/dashboard", route93],
  ["GET", "/company/dashboard/management", route92],
  ["GET", "/company/definitions", route94],
  ["POST", "/company/definitions", route94],
  ["GET", "/company/employee-directory", route96],
  ["GET", "/company/employee-directory/:code", route95],
  ["PUT", "/company/employee-directory/:code", route95],
  ["GET", "/company/employee-lifecycle/:code/events", route97],
  ["GET", "/company/employee-lifecycle/:code/state", route98],
  ["POST", "/company/employee-registrations", route99],
  ["GET", "/company/employees", route100],
  ["POST", "/company/employees", route100],
  ["GET", "/company/employment-start-corrections", route101],
  ["POST", "/company/employment-start-corrections", route101],
  ["GET", "/company/employments", route102],
  ["POST", "/company/employments", route102],
  ["POST", "/company/external-identity-imports", route103],
  ["GET", "/company/features", route104],
  ["GET", "/company/grade-assignment-history", route105],
  ["GET", "/company/inbox/counts", route106],
  ["GET", "/company/my-direct-reports", route107],
  ["GET", "/company/my-organization-units", route108],
  ["GET", "/company/my-profile", route109],
  ["PUT", "/company/my-profile", route109],
  ["GET", "/company/my-unit-access", route110],
  ["POST", "/company/notifications", route111],
  ["GET", "/company/officers", route112],
  ["POST", "/company/officers", route112],
  ["POST", "/company/organization-changes", route113],
  ["GET", "/company/organization-profile", route114],
  ["PUT", "/company/organization-profile", route114],
  ["GET", "/company/organization-snapshots", route115],
  ["GET", "/company/organization-tree", route116],
  ["GET", "/company/organization-units", route119],
  ["POST", "/company/organization-units", route119],
  ["GET", "/company/organization-units/:code", route118],
  ["PUT", "/company/organization-units/:code", route118],
  ["DELETE", "/company/organization-units/:code", route118],
  ["GET", "/company/organization-units/:code/members", route117],
  ["GET", "/company/people", route120],
  ["POST", "/company/people", route120],
  ["GET", "/company/person-external-accounts", route121],
  ["POST", "/company/person-external-accounts", route121],
  ["POST", "/company/personal-data-erasure-requests", route123],
  ["POST", "/company/personal-data-erasure-requests/:personalDataErasureRequest/execute", route122],
  ["GET", "/company/personnel-action-events", route124],
  ["POST", "/company/personnel-action-executions", route125],
  ["GET", "/company/personnel-action-requests", route126],
  ["POST", "/company/personnel-action-requests", route126],
  ["GET", "/company/personnel-actions", route127],
  ["GET", "/company/personnel-annotations", route128],
  ["GET", "/company/profile", route129],
  ["POST", "/company/profile", route129],
  ["GET", "/company/reporting-lines/:employeeCode", route130],
  ["GET", "/company/resource-history/:type/:resource", route131],
  ["GET", "/company/unit-roles", route132],
  ["GET", "/company/units", route137],
  ["POST", "/company/units", route137],
  ["GET", "/company/units/:unit", route136],
  ["PUT", "/company/units/:unit", route136],
  ["PUT", "/company/units/:unit/members/:account", route133],
  ["DELETE", "/company/units/:unit/members/:account", route133],
  ["PUT", "/company/units/:unit/privacy", route134],
  ["PUT", "/company/units/:unit/roles/:role", route135],
  ["DELETE", "/company/units/:unit/roles/:role", route135],
  ["GET", "/compliance/incident-deadlines", route138],
  ["GET", "/compliance/incidents", route144],
  ["POST", "/compliance/incidents", route144],
  ["GET", "/compliance/incidents/:incident", route143],
  ["GET", "/compliance/incidents/:incident/entries", route139],
  ["POST", "/compliance/incidents/:incident/entries", route139],
  ["POST", "/compliance/incidents/:incident/judgments", route140],
  ["POST", "/compliance/incidents/:incident/reminders", route141],
  ["POST", "/compliance/incidents/:incident/reports", route142],
  ["GET", "/compliance/privacy-notices", route145],
  ["POST", "/compliance/privacy-notices", route145],
  ["GET", "/compliance/privacy-provisions", route146],
  ["POST", "/compliance/privacy-provisions", route146],
  ["GET", "/compliance/privacy-requests", route151],
  ["POST", "/compliance/privacy-requests", route151],
  ["GET", "/compliance/privacy-requests/:privacyRequest/actions", route147],
  ["POST", "/compliance/privacy-requests/:privacyRequest/actions", route147],
  ["POST", "/compliance/privacy-requests/:privacyRequest/disclosures", route148],
  ["POST", "/compliance/privacy-requests/:privacyRequest/erasures", route149],
  ["GET", "/compliance/privacy-requests/:privacyRequest/verifications", route150],
  ["POST", "/compliance/privacy-requests/:privacyRequest/verifications", route150],
  ["GET", "/compliance/whistleblowing-access-events", route152],
  ["GET", "/compliance/whistleblowing-designations", route153],
  ["POST", "/compliance/whistleblowing-designations", route153],
  ["POST", "/compliance/whistleblowing-entries", route154],
  ["GET", "/compliance/whistleblowing-exclusions", route155],
  ["POST", "/compliance/whistleblowing-exclusions", route155],
  ["POST", "/compliance/whistleblowing-follow-ups", route156],
  ["GET", "/compliance/whistleblowing-handlers", route157],
  ["GET", "/compliance/whistleblowing-notices", route158],
  ["POST", "/compliance/whistleblowing-notices", route158],
  ["GET", "/compliance/whistleblowing-report-contents", route159],
  ["POST", "/compliance/whistleblowing-report-revisions", route160],
  ["GET", "/compliance/whistleblowing-reports", route161],
  ["POST", "/compliance/whistleblowing-submissions", route162],
  ["GET", "/compliance/whistleblowing-summaries", route163],
  ["GET", "/external/affiliations", route169],
  ["POST", "/external/affiliations", route169],
  ["DELETE", "/external/affiliations/:affiliation", route168],
  ["GET", "/external/affiliations/:affiliation/notes", route165],
  ["POST", "/external/affiliations/:affiliation/notes", route165],
  ["DELETE", "/external/affiliations/:affiliation/notes/:note", route164],
  ["GET", "/external/affiliations/:affiliation/roles", route167],
  ["POST", "/external/affiliations/:affiliation/roles", route167],
  ["DELETE", "/external/affiliations/:affiliation/roles/:role", route166],
  ["GET", "/external/bank-accounts", route171],
  ["POST", "/external/bank-accounts", route171],
  ["DELETE", "/external/bank-accounts/:bankAccount", route170],
  ["GET", "/external/contacts", route173],
  ["POST", "/external/contacts", route173],
  ["DELETE", "/external/contacts/:contact", route172],
  ["GET", "/external/counterparties", route175],
  ["POST", "/external/counterparties", route175],
  ["DELETE", "/external/counterparties/:counterparty", route174],
  ["GET", "/external/credit-limits", route177],
  ["POST", "/external/credit-limits", route177],
  ["GET", "/external/credit-limits/effective", route176],
  ["GET", "/external/organizations", route185],
  ["POST", "/external/organizations", route185],
  ["POST", "/external/organizations/registrations", route184],
  ["DELETE", "/external/organizations/:organization", route183],
  ["GET", "/external/organizations/:organization/chart", route178],
  ["GET", "/external/organizations/:organization/departments", route180],
  ["POST", "/external/organizations/:organization/departments", route180],
  ["DELETE", "/external/organizations/:organization/departments/:department", route179],
  ["GET", "/external/organizations/:organization/notes", route182],
  ["POST", "/external/organizations/:organization/notes", route182],
  ["DELETE", "/external/organizations/:organization/notes/:note", route181],
  ["GET", "/external/people", route190],
  ["POST", "/external/people", route190],
  ["POST", "/external/people/registrations", route189],
  ["DELETE", "/external/people/:person", route188],
  ["GET", "/external/people/:person/notes", route187],
  ["POST", "/external/people/:person/notes", route187],
  ["DELETE", "/external/people/:person/notes/:note", route186],
  ["GET", "/external/screenings", route192],
  ["POST", "/external/screenings", route192],
  ["DELETE", "/external/screenings/:screening", route191],
  ["GET", "/goal/objectives", route198],
  ["POST", "/goal/objectives", route198],
  ["GET", "/goal/objectives/indicators", route195],
  ["POST", "/goal/objectives/indicators", route195],
  ["DELETE", "/goal/objectives/indicators/:indicator", route194],
  ["GET", "/goal/objectives/measurements", route197],
  ["POST", "/goal/objectives/measurements", route197],
  ["DELETE", "/goal/objectives/measurements/:measurement", route196],
  ["DELETE", "/goal/objectives/:objective", route193],
  ["GET", "/governance/meetings", route203],
  ["POST", "/governance/meetings", route203],
  ["GET", "/governance/meetings/:meeting", route202],
  ["POST", "/governance/meetings/:meeting/minutes", route199],
  ["POST", "/governance/meetings/:meeting/resolutions", route200],
  ["POST", "/governance/meetings/:meeting/signatures", route201],
  ["GET", "/governance/regulations", route207],
  ["POST", "/governance/regulations", route207],
  ["GET", "/governance/regulations/effective", route206],
  ["GET", "/governance/regulations/:regulation/acknowledgments", route204],
  ["POST", "/governance/regulations/:regulation/acknowledgments", route204],
  ["GET", "/governance/regulations/:regulation/events", route205],
  ["POST", "/governance/regulations/:regulation/events", route205],
  ["GET", "/governance/resolution-articles", route208],
  ["POST", "/governance/resolution-articles", route208],
  ["GET", "/governance/resolution-inspections", route209],
  ["POST", "/governance/resolution-inspections", route209],
  ["GET", "/governance/shareholder-classes", route210],
  ["POST", "/governance/shareholder-classes", route210],
  ["GET", "/governance/shareholder-inspections", route211],
  ["POST", "/governance/shareholder-inspections", route211],
  ["GET", "/governance/shareholder-movements", route212],
  ["POST", "/governance/shareholder-movements", route212],
  ["GET", "/governance/shareholder-register", route213],
  ["GET", "/governance/shareholders", route216],
  ["POST", "/governance/shareholders", route216],
  ["GET", "/governance/shareholders/:shareholder", route215],
  ["POST", "/governance/shareholders/:shareholder/links", route214],
  ["GET", "/governance/written-resolutions", route219],
  ["POST", "/governance/written-resolutions", route219],
  ["GET", "/governance/written-resolutions/:writtenResolution", route218],
  ["POST", "/governance/written-resolutions/:writtenResolution/consents", route217],
  ["GET", "/knowledge/announcements", route223],
  ["POST", "/knowledge/announcements", route223],
  ["DELETE", "/knowledge/announcements/:announcement", route222],
  ["GET", "/knowledge/announcements/:announcement/acknowledgments", route220],
  ["POST", "/knowledge/announcements/:announcement/acknowledgments", route220],
  ["POST", "/knowledge/announcements/:announcement/reminders", route221],
  ["GET", "/knowledge/documents", route225],
  ["POST", "/knowledge/documents", route225],
  ["DELETE", "/knowledge/documents/:document", route224],
  ["GET", "/marketing/campaigns", route231],
  ["POST", "/marketing/campaigns", route231],
  ["GET", "/marketing/campaigns/members", route229],
  ["POST", "/marketing/campaigns/members", route229],
  ["POST", "/marketing/campaigns/members/additions", route228],
  ["GET", "/marketing/campaigns/summaries", route230],
  ["DELETE", "/marketing/campaigns/:campaign", route227],
  ["DELETE", "/marketing/campaigns/:campaign/members/:type/:record", route226],
  ["GET", "/marketing/leads", route233],
  ["POST", "/marketing/leads", route233],
  ["DELETE", "/marketing/leads/:lead", route232],
  ["GET", "/safety/accidents", route235],
  ["POST", "/safety/accidents", route235],
  ["GET", "/safety/accidents/reports", route234],
  ["POST", "/safety/accidents/reports", route234],
  ["GET", "/safety/committees", route237],
  ["POST", "/safety/committees", route237],
  ["GET", "/safety/committees/meetings", route236],
  ["POST", "/safety/committees/meetings", route236],
  ["GET", "/safety/driving/alcohol-checks", route238],
  ["POST", "/safety/driving/alcohol-checks", route238],
  ["GET", "/safety/driving/detectors", route239],
  ["POST", "/safety/driving/detectors", route239],
  ["GET", "/safety/driving/logs", route240],
  ["POST", "/safety/driving/logs", route240],
  ["GET", "/safety/driving/maintenances", route241],
  ["POST", "/safety/driving/maintenances", route241],
  ["GET", "/safety/driving/managers", route242],
  ["POST", "/safety/driving/managers", route242],
  ["GET", "/safety/health/access-events", route243],
  ["GET", "/safety/health/designations", route244],
  ["POST", "/safety/health/designations", route244],
  ["GET", "/safety/health/records", route246],
  ["POST", "/safety/health/records", route246],
  ["GET", "/safety/health/records/:record", route245],
  ["GET", "/support/inquiries", route252],
  ["POST", "/support/inquiries", route252],
  ["GET", "/support/inquiries/disclosure", route251],
  ["GET", "/support/inquiries/:inquiry/entries", route247],
  ["POST", "/support/inquiries/:inquiry/entries", route247],
  ["POST", "/support/inquiries/:inquiry/erasure", route248],
  ["GET", "/support/inquiries/:inquiry/harassment", route249],
  ["POST", "/support/inquiries/:inquiry/harassment", route249],
  ["GET", "/support/inquiries/:inquiry/links", route250],
  ["POST", "/support/inquiries/:inquiry/links", route250],
  ["GET", "/system/accounts", route260],
  ["POST", "/system/accounts", route260],
  ["GET", "/system/accounts/:accountId", route259],
  ["PATCH", "/system/accounts/:accountId", route259],
  ["GET", "/system/accounts/:accountId/identities", route254],
  ["POST", "/system/accounts/:accountId/identities", route254],
  ["GET", "/system/accounts/:accountId/identities/:identityId", route253],
  ["DELETE", "/system/accounts/:accountId/identities/:identityId", route253],
  ["POST", "/system/accounts/:accountId/passkey-enrollments", route255],
  ["PATCH", "/system/accounts/:accountId/password-credentials", route256],
  ["GET", "/system/accounts/:accountId/role-bindings", route258],
  ["POST", "/system/accounts/:accountId/role-bindings", route258],
  ["DELETE", "/system/accounts/:accountId/role-bindings/:bindingId", route257],
  ["POST", "/system/attachments", route265],
  ["POST", "/system/attachments/purge-unlinked", route264],
  ["GET", "/system/attachments/:attachmentId", route263],
  ["GET", "/system/attachments/:attachmentId/preservations", route262],
  ["POST", "/system/attachments/:attachmentId/preservations", route262],
  ["POST", "/system/attachments/:attachmentId/preservations/:preservationId/release", route261],
  ["GET", "/system/audit-disclosure-policies", route266],
  ["POST", "/system/audit-disclosure-policies", route266],
  ["GET", "/system/audit-events", route268],
  ["GET", "/system/audit-events/:eventId", route267],
  ["POST", "/system/auth/password/reset", route269],
  ["PATCH", "/system/auth/password/reset", route269],
  ["GET", "/system/batch-jobs", route270],
  ["POST", "/system/bootstrap", route271],
  ["GET", "/system/connectors", route273],
  ["POST", "/system/connectors", route273],
  ["PATCH", "/system/connectors/:connectorId", route272],
  ["GET", "/system/health", route274],
  ["POST", "/system/machine-sessions", route275],
  ["GET", "/system/notifications", route277],
  ["POST", "/system/notifications", route277],
  ["PATCH", "/system/notifications", route277],
  ["GET", "/system/notifications/unread-count", route278],
  ["GET", "/system/notifications/:notification", route276],
  ["PATCH", "/system/notifications/:notification", route276],
  ["DELETE", "/system/notifications/:notification", route276],
  ["POST", "/system/passkey-recoveries", route279],
  ["GET", "/system/permission-definitions", route280],
  ["GET", "/system/principals", route284],
  ["POST", "/system/principals", route284],
  ["GET", "/system/principals/:principalId", route283],
  ["PATCH", "/system/principals/:principalId", route283],
  ["GET", "/system/principals/:principalId/machine-credentials", route282],
  ["POST", "/system/principals/:principalId/machine-credentials", route282],
  ["DELETE", "/system/principals/:principalId/machine-credentials/:credentialId", route281],
  ["GET", "/system/proposals/:number/versions/:version", route285],
  ["GET", "/system/roles", route287],
  ["POST", "/system/roles", route287],
  ["GET", "/system/roles/:roleId", route286],
  ["PATCH", "/system/roles/:roleId", route286],
  ["DELETE", "/system/roles/:roleId", route286],
  ["POST", "/system/step-up-grants", route288],
  ["GET", "/talent/development", route290],
  ["POST", "/talent/development", route290],
  ["DELETE", "/talent/development/:development", route289],
  ["GET", "/talent/meetings", route292],
  ["POST", "/talent/meetings", route292],
  ["DELETE", "/talent/meetings/:meeting", route291],
  ["GET", "/talent/recognition", route294],
  ["POST", "/talent/recognition", route294],
  ["DELETE", "/talent/recognition/:recognition", route293],
  ["GET", "/talent/recruitments/applications", route295],
  ["POST", "/talent/recruitments/applications", route295],
  ["GET", "/talent/recruitments/erasures", route296],
  ["POST", "/talent/recruitments/erasures", route296],
  ["GET", "/talent/recruitments/postings", route297],
  ["POST", "/talent/recruitments/postings", route297],
  ["GET", "/talent/responses", route299],
  ["POST", "/talent/responses", route299],
  ["DELETE", "/talent/responses/:response", route298],
  ["GET", "/talent/reviews/cycles", route301],
  ["POST", "/talent/reviews/cycles", route301],
  ["GET", "/talent/reviews/cycles/:cycle", route300],
  ["GET", "/talent/reviews/sheets", route305],
  ["POST", "/talent/reviews/sheets", route305],
  ["GET", "/talent/reviews/sheets/:sheet", route304],
  ["POST", "/talent/reviews/sheets/:sheet/commands", route302],
  ["GET", "/talent/reviews/sheets/:sheet/history", route303],
  ["GET", "/talent/surveys", route307],
  ["POST", "/talent/surveys", route307],
  ["DELETE", "/talent/surveys/:survey", route306],
  ["GET", "/work/plans/phases", route310],
  ["POST", "/work/plans/phases", route310],
  ["DELETE", "/work/plans/phases/:phase", route309],
  ["GET", "/work/plans/phases/:phase/impact", route308],
  ["GET", "/work/plans/reports", route312],
  ["POST", "/work/plans/reports", route312],
  ["DELETE", "/work/plans/reports/:report", route311],
  ["GET", "/work/projects", route314],
  ["POST", "/work/projects", route314],
  ["DELETE", "/work/projects/:record", route313],
  ["GET", "/work/routines/definitions", route317],
  ["POST", "/work/routines/definitions", route317],
  ["DELETE", "/work/routines/definitions/:slug", route316],
  ["POST", "/work/routines/definitions/:slug/replacement", route315],
  ["GET", "/work/routines/runs", route319],
  ["POST", "/work/routines/runs", route319],
  ["DELETE", "/work/routines/runs/:run", route318],
  ["GET", "/work/tasks", route331],
  ["POST", "/work/tasks", route331],
  ["GET", "/work/tasks/:task", route330],
  ["DELETE", "/work/tasks/:task", route330],
  ["POST", "/work/tasks/:task/accept", route320],
  ["POST", "/work/tasks/:task/approve", route321],
  ["POST", "/work/tasks/:task/cancel", route322],
  ["GET", "/work/tasks/:task/evidence/:attachmentId", route323],
  ["POST", "/work/tasks/:task/handovers", route326],
  ["POST", "/work/tasks/:task/handovers/accept", route324],
  ["POST", "/work/tasks/:task/handovers/decline", route325],
  ["GET", "/work/tasks/:task/history", route327],
  ["POST", "/work/tasks/:task/results", route328],
  ["POST", "/work/tasks/:task/return", route329],
]

export function createRuntimeApp() {
  const app = createAppBase()
  for (const [method, path, load] of ROUTES) {
    app.on(method, path, lazyRouteHandlers(load, method, path))
  }
  return app
}
