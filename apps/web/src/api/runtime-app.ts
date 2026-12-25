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
const route43: RouteModuleLoader = () => import("@/routes/commerce.activities")
const route40: RouteModuleLoader = () => import("@/routes/commerce.activities.$activity")
const route41: RouteModuleLoader = () => import("@/routes/commerce.activities.counts")
const route42: RouteModuleLoader = () => import("@/routes/commerce.activities.summaries")
const route44: RouteModuleLoader = () => import("@/routes/commerce.contracts")
const route46: RouteModuleLoader = () => import("@/routes/commerce.inventory.items")
const route45: RouteModuleLoader = () => import("@/routes/commerce.inventory.items.$item")
const route48: RouteModuleLoader = () => import("@/routes/commerce.inventory.locations")
const route47: RouteModuleLoader = () => import("@/routes/commerce.inventory.locations.$location")
const route49: RouteModuleLoader = () => import("@/routes/commerce.inventory.movements")
const route50: RouteModuleLoader = () => import("@/routes/commerce.inventory.on-hand")
const route51: RouteModuleLoader = () => import("@/routes/commerce.inventory.stocktakes")
const route52: RouteModuleLoader = () => import("@/routes/commerce.inventory.valuation")
const route56: RouteModuleLoader = () => import("@/routes/commerce.opportunities")
const route53: RouteModuleLoader = () => import("@/routes/commerce.opportunities.$opportunity")
const route55: RouteModuleLoader = () => import("@/routes/commerce.opportunities.stages")
const route54: RouteModuleLoader = () => import("@/routes/commerce.opportunities.stages.$stage")
const route57: RouteModuleLoader = () => import("@/routes/commerce.orders")
const route58: RouteModuleLoader = () => import("@/routes/commerce.purchases")
const route59: RouteModuleLoader = () => import("@/routes/commerce.quotations")
const route64: RouteModuleLoader = () => import("@/routes/commerce.targets")
const route61: RouteModuleLoader = () => import("@/routes/commerce.targets.$target")
const route60: RouteModuleLoader = () => import("@/routes/commerce.targets.$target.outlook")
const route63: RouteModuleLoader = () => import("@/routes/commerce.targets.snapshots")
const route62: RouteModuleLoader = () => import("@/routes/commerce.targets.snapshots.$snapshot")
const route65: RouteModuleLoader = () => import("@/routes/company.account-directory")
const route66: RouteModuleLoader = () => import("@/routes/company.account-employee-links")
const route75: RouteModuleLoader = () => import("@/routes/company.application-requests")
const route71: RouteModuleLoader = () =>
  import("@/routes/company.application-requests.$applicationRequest")
const route67: RouteModuleLoader = () =>
  import("@/routes/company.application-requests.$applicationRequest.approve")
const route68: RouteModuleLoader = () =>
  import("@/routes/company.application-requests.$applicationRequest.reassign-workflow-step")
const route69: RouteModuleLoader = () =>
  import("@/routes/company.application-requests.$applicationRequest.reject")
const route70: RouteModuleLoader = () =>
  import("@/routes/company.application-requests.$applicationRequest.resubmit")
const route72: RouteModuleLoader = () => import("@/routes/company.application-requests.admin")
const route73: RouteModuleLoader = () => import("@/routes/company.application-requests.inbox")
const route74: RouteModuleLoader = () => import("@/routes/company.application-requests.me")
const route76: RouteModuleLoader = () =>
  import("@/routes/company.application-requests.workflow-repairs")
const route79: RouteModuleLoader = () => import("@/routes/company.application-templates")
const route77: RouteModuleLoader = () => import("@/routes/company.application-templates.$code")
const route78: RouteModuleLoader = () =>
  import("@/routes/company.application-templates.$code.workflow")
const route81: RouteModuleLoader = () => import("@/routes/company.approval-delegations")
const route80: RouteModuleLoader = () =>
  import("@/routes/company.approval-delegations.$approvalDelegation")
const route82: RouteModuleLoader = () => import("@/routes/company.audit-event-exports")
const route84: RouteModuleLoader = () => import("@/routes/company.audit-events")
const route83: RouteModuleLoader = () => import("@/routes/company.audit-events.$eventId")
const route85: RouteModuleLoader = () => import("@/routes/company.authority-resolutions")
const route86: RouteModuleLoader = () => import("@/routes/company.bootstrap")
const route87: RouteModuleLoader = () => import("@/routes/company.capabilities")
const route88: RouteModuleLoader = () => import("@/routes/company.changes")
const route89: RouteModuleLoader = () => import("@/routes/company.current-profile")
const route91: RouteModuleLoader = () => import("@/routes/company.dashboard")
const route90: RouteModuleLoader = () => import("@/routes/company.dashboard.management")
const route92: RouteModuleLoader = () => import("@/routes/company.definitions")
const route94: RouteModuleLoader = () => import("@/routes/company.employee-directory")
const route93: RouteModuleLoader = () => import("@/routes/company.employee-directory.$code")
const route95: RouteModuleLoader = () => import("@/routes/company.employee-lifecycle.$code.events")
const route96: RouteModuleLoader = () => import("@/routes/company.employee-lifecycle.$code.state")
const route97: RouteModuleLoader = () => import("@/routes/company.employee-registrations")
const route98: RouteModuleLoader = () => import("@/routes/company.employees")
const route99: RouteModuleLoader = () => import("@/routes/company.employment-start-corrections")
const route100: RouteModuleLoader = () => import("@/routes/company.employments")
const route101: RouteModuleLoader = () => import("@/routes/company.external-identity-imports")
const route102: RouteModuleLoader = () => import("@/routes/company.features")
const route103: RouteModuleLoader = () => import("@/routes/company.grade-assignment-history")
const route104: RouteModuleLoader = () => import("@/routes/company.inbox.counts")
const route105: RouteModuleLoader = () => import("@/routes/company.my-direct-reports")
const route106: RouteModuleLoader = () => import("@/routes/company.my-organization-units")
const route107: RouteModuleLoader = () => import("@/routes/company.my-profile")
const route108: RouteModuleLoader = () => import("@/routes/company.my-unit-access")
const route109: RouteModuleLoader = () => import("@/routes/company.notifications")
const route110: RouteModuleLoader = () => import("@/routes/company.officers")
const route111: RouteModuleLoader = () => import("@/routes/company.organization-changes")
const route112: RouteModuleLoader = () => import("@/routes/company.organization-profile")
const route113: RouteModuleLoader = () => import("@/routes/company.organization-snapshots")
const route114: RouteModuleLoader = () => import("@/routes/company.organization-tree")
const route117: RouteModuleLoader = () => import("@/routes/company.organization-units")
const route116: RouteModuleLoader = () => import("@/routes/company.organization-units.$code")
const route115: RouteModuleLoader = () =>
  import("@/routes/company.organization-units.$code.members")
const route118: RouteModuleLoader = () => import("@/routes/company.people")
const route119: RouteModuleLoader = () => import("@/routes/company.person-external-accounts")
const route121: RouteModuleLoader = () => import("@/routes/company.personal-data-erasure-requests")
const route120: RouteModuleLoader = () =>
  import("@/routes/company.personal-data-erasure-requests.$personalDataErasureRequest.execute")
const route122: RouteModuleLoader = () => import("@/routes/company.personnel-action-events")
const route123: RouteModuleLoader = () => import("@/routes/company.personnel-action-executions")
const route124: RouteModuleLoader = () => import("@/routes/company.personnel-action-requests")
const route125: RouteModuleLoader = () => import("@/routes/company.personnel-actions")
const route126: RouteModuleLoader = () => import("@/routes/company.personnel-annotations")
const route127: RouteModuleLoader = () => import("@/routes/company.profile")
const route128: RouteModuleLoader = () => import("@/routes/company.reporting-lines.$employeeCode")
const route129: RouteModuleLoader = () =>
  import("@/routes/company.resource-history.$type.$resource")
const route130: RouteModuleLoader = () => import("@/routes/company.unit-roles")
const route135: RouteModuleLoader = () => import("@/routes/company.units")
const route134: RouteModuleLoader = () => import("@/routes/company.units.$unit")
const route131: RouteModuleLoader = () => import("@/routes/company.units.$unit.members.$account")
const route132: RouteModuleLoader = () => import("@/routes/company.units.$unit.privacy")
const route133: RouteModuleLoader = () => import("@/routes/company.units.$unit.roles.$role")
const route136: RouteModuleLoader = () => import("@/routes/compliance.incident-deadlines")
const route142: RouteModuleLoader = () => import("@/routes/compliance.incidents")
const route141: RouteModuleLoader = () => import("@/routes/compliance.incidents.$incident")
const route137: RouteModuleLoader = () => import("@/routes/compliance.incidents.$incident.entries")
const route138: RouteModuleLoader = () =>
  import("@/routes/compliance.incidents.$incident.judgments")
const route139: RouteModuleLoader = () =>
  import("@/routes/compliance.incidents.$incident.reminders")
const route140: RouteModuleLoader = () => import("@/routes/compliance.incidents.$incident.reports")
const route143: RouteModuleLoader = () => import("@/routes/compliance.privacy-notices")
const route144: RouteModuleLoader = () => import("@/routes/compliance.privacy-provisions")
const route149: RouteModuleLoader = () => import("@/routes/compliance.privacy-requests")
const route145: RouteModuleLoader = () =>
  import("@/routes/compliance.privacy-requests.$privacyRequest.actions")
const route146: RouteModuleLoader = () =>
  import("@/routes/compliance.privacy-requests.$privacyRequest.disclosures")
const route147: RouteModuleLoader = () =>
  import("@/routes/compliance.privacy-requests.$privacyRequest.erasures")
const route148: RouteModuleLoader = () =>
  import("@/routes/compliance.privacy-requests.$privacyRequest.verifications")
const route150: RouteModuleLoader = () => import("@/routes/compliance.whistleblowing-access-events")
const route151: RouteModuleLoader = () => import("@/routes/compliance.whistleblowing-designations")
const route152: RouteModuleLoader = () => import("@/routes/compliance.whistleblowing-entries")
const route153: RouteModuleLoader = () => import("@/routes/compliance.whistleblowing-exclusions")
const route154: RouteModuleLoader = () => import("@/routes/compliance.whistleblowing-follow-ups")
const route155: RouteModuleLoader = () => import("@/routes/compliance.whistleblowing-handlers")
const route156: RouteModuleLoader = () => import("@/routes/compliance.whistleblowing-notices")
const route157: RouteModuleLoader = () =>
  import("@/routes/compliance.whistleblowing-report-contents")
const route158: RouteModuleLoader = () =>
  import("@/routes/compliance.whistleblowing-report-revisions")
const route159: RouteModuleLoader = () => import("@/routes/compliance.whistleblowing-reports")
const route160: RouteModuleLoader = () => import("@/routes/compliance.whistleblowing-submissions")
const route161: RouteModuleLoader = () => import("@/routes/compliance.whistleblowing-summaries")
const route167: RouteModuleLoader = () => import("@/routes/external.affiliations")
const route166: RouteModuleLoader = () => import("@/routes/external.affiliations.$affiliation")
const route163: RouteModuleLoader = () =>
  import("@/routes/external.affiliations.$affiliation.notes")
const route162: RouteModuleLoader = () =>
  import("@/routes/external.affiliations.$affiliation.notes.$note")
const route165: RouteModuleLoader = () =>
  import("@/routes/external.affiliations.$affiliation.roles")
const route164: RouteModuleLoader = () =>
  import("@/routes/external.affiliations.$affiliation.roles.$role")
const route169: RouteModuleLoader = () => import("@/routes/external.bank-accounts")
const route168: RouteModuleLoader = () => import("@/routes/external.bank-accounts.$bankAccount")
const route171: RouteModuleLoader = () => import("@/routes/external.contacts")
const route170: RouteModuleLoader = () => import("@/routes/external.contacts.$contact")
const route173: RouteModuleLoader = () => import("@/routes/external.counterparties")
const route172: RouteModuleLoader = () => import("@/routes/external.counterparties.$counterparty")
const route175: RouteModuleLoader = () => import("@/routes/external.credit-limits")
const route174: RouteModuleLoader = () => import("@/routes/external.credit-limits.effective")
const route183: RouteModuleLoader = () => import("@/routes/external.organizations")
const route181: RouteModuleLoader = () => import("@/routes/external.organizations.$organization")
const route176: RouteModuleLoader = () =>
  import("@/routes/external.organizations.$organization.chart")
const route178: RouteModuleLoader = () =>
  import("@/routes/external.organizations.$organization.departments")
const route177: RouteModuleLoader = () =>
  import("@/routes/external.organizations.$organization.departments.$department")
const route180: RouteModuleLoader = () =>
  import("@/routes/external.organizations.$organization.notes")
const route179: RouteModuleLoader = () =>
  import("@/routes/external.organizations.$organization.notes.$note")
const route182: RouteModuleLoader = () => import("@/routes/external.organizations.registrations")
const route188: RouteModuleLoader = () => import("@/routes/external.people")
const route186: RouteModuleLoader = () => import("@/routes/external.people.$person")
const route185: RouteModuleLoader = () => import("@/routes/external.people.$person.notes")
const route184: RouteModuleLoader = () => import("@/routes/external.people.$person.notes.$note")
const route187: RouteModuleLoader = () => import("@/routes/external.people.registrations")
const route190: RouteModuleLoader = () => import("@/routes/external.screenings")
const route189: RouteModuleLoader = () => import("@/routes/external.screenings.$screening")
const route196: RouteModuleLoader = () => import("@/routes/goal.objectives")
const route191: RouteModuleLoader = () => import("@/routes/goal.objectives.$objective")
const route193: RouteModuleLoader = () => import("@/routes/goal.objectives.indicators")
const route192: RouteModuleLoader = () => import("@/routes/goal.objectives.indicators.$indicator")
const route195: RouteModuleLoader = () => import("@/routes/goal.objectives.measurements")
const route194: RouteModuleLoader = () =>
  import("@/routes/goal.objectives.measurements.$measurement")
const route201: RouteModuleLoader = () => import("@/routes/governance.meetings")
const route200: RouteModuleLoader = () => import("@/routes/governance.meetings.$meeting")
const route197: RouteModuleLoader = () => import("@/routes/governance.meetings.$meeting.minutes")
const route198: RouteModuleLoader = () =>
  import("@/routes/governance.meetings.$meeting.resolutions")
const route199: RouteModuleLoader = () => import("@/routes/governance.meetings.$meeting.signatures")
const route205: RouteModuleLoader = () => import("@/routes/governance.regulations")
const route202: RouteModuleLoader = () =>
  import("@/routes/governance.regulations.$regulation.acknowledgments")
const route203: RouteModuleLoader = () =>
  import("@/routes/governance.regulations.$regulation.events")
const route204: RouteModuleLoader = () => import("@/routes/governance.regulations.effective")
const route206: RouteModuleLoader = () => import("@/routes/governance.resolution-articles")
const route207: RouteModuleLoader = () => import("@/routes/governance.resolution-inspections")
const route208: RouteModuleLoader = () => import("@/routes/governance.shareholder-classes")
const route209: RouteModuleLoader = () => import("@/routes/governance.shareholder-inspections")
const route210: RouteModuleLoader = () => import("@/routes/governance.shareholder-movements")
const route211: RouteModuleLoader = () => import("@/routes/governance.shareholder-register")
const route214: RouteModuleLoader = () => import("@/routes/governance.shareholders")
const route213: RouteModuleLoader = () => import("@/routes/governance.shareholders.$shareholder")
const route212: RouteModuleLoader = () =>
  import("@/routes/governance.shareholders.$shareholder.links")
const route217: RouteModuleLoader = () => import("@/routes/governance.written-resolutions")
const route216: RouteModuleLoader = () =>
  import("@/routes/governance.written-resolutions.$writtenResolution")
const route215: RouteModuleLoader = () =>
  import("@/routes/governance.written-resolutions.$writtenResolution.consents")
const route221: RouteModuleLoader = () => import("@/routes/knowledge.announcements")
const route220: RouteModuleLoader = () => import("@/routes/knowledge.announcements.$announcement")
const route218: RouteModuleLoader = () =>
  import("@/routes/knowledge.announcements.$announcement.acknowledgments")
const route219: RouteModuleLoader = () =>
  import("@/routes/knowledge.announcements.$announcement.reminders")
const route223: RouteModuleLoader = () => import("@/routes/knowledge.documents")
const route222: RouteModuleLoader = () => import("@/routes/knowledge.documents.$document")
const route229: RouteModuleLoader = () => import("@/routes/marketing.campaigns")
const route225: RouteModuleLoader = () => import("@/routes/marketing.campaigns.$campaign")
const route224: RouteModuleLoader = () =>
  import("@/routes/marketing.campaigns.$campaign.members.$type.$record")
const route227: RouteModuleLoader = () => import("@/routes/marketing.campaigns.members")
const route226: RouteModuleLoader = () => import("@/routes/marketing.campaigns.members.additions")
const route228: RouteModuleLoader = () => import("@/routes/marketing.campaigns.summaries")
const route231: RouteModuleLoader = () => import("@/routes/marketing.leads")
const route230: RouteModuleLoader = () => import("@/routes/marketing.leads.$lead")
const route233: RouteModuleLoader = () => import("@/routes/safety.accidents")
const route232: RouteModuleLoader = () => import("@/routes/safety.accidents.reports")
const route235: RouteModuleLoader = () => import("@/routes/safety.committees")
const route234: RouteModuleLoader = () => import("@/routes/safety.committees.meetings")
const route236: RouteModuleLoader = () => import("@/routes/safety.driving.alcohol-checks")
const route237: RouteModuleLoader = () => import("@/routes/safety.driving.detectors")
const route238: RouteModuleLoader = () => import("@/routes/safety.driving.logs")
const route239: RouteModuleLoader = () => import("@/routes/safety.driving.maintenances")
const route240: RouteModuleLoader = () => import("@/routes/safety.driving.managers")
const route241: RouteModuleLoader = () => import("@/routes/safety.health.access-events")
const route242: RouteModuleLoader = () => import("@/routes/safety.health.designations")
const route244: RouteModuleLoader = () => import("@/routes/safety.health.records")
const route243: RouteModuleLoader = () => import("@/routes/safety.health.records.$record")
const route250: RouteModuleLoader = () => import("@/routes/support.inquiries")
const route245: RouteModuleLoader = () => import("@/routes/support.inquiries.$inquiry.entries")
const route246: RouteModuleLoader = () => import("@/routes/support.inquiries.$inquiry.erasure")
const route247: RouteModuleLoader = () => import("@/routes/support.inquiries.$inquiry.harassment")
const route248: RouteModuleLoader = () => import("@/routes/support.inquiries.$inquiry.links")
const route249: RouteModuleLoader = () => import("@/routes/support.inquiries.disclosure")
const route258: RouteModuleLoader = () => import("@/routes/system.accounts")
const route257: RouteModuleLoader = () => import("@/routes/system.accounts.$accountId")
const route252: RouteModuleLoader = () => import("@/routes/system.accounts.$accountId.identities")
const route251: RouteModuleLoader = () =>
  import("@/routes/system.accounts.$accountId.identities.$identityId")
const route253: RouteModuleLoader = () =>
  import("@/routes/system.accounts.$accountId.passkey-enrollments")
const route254: RouteModuleLoader = () =>
  import("@/routes/system.accounts.$accountId.password-credentials")
const route256: RouteModuleLoader = () =>
  import("@/routes/system.accounts.$accountId.role-bindings")
const route255: RouteModuleLoader = () =>
  import("@/routes/system.accounts.$accountId.role-bindings.$bindingId")
const route263: RouteModuleLoader = () => import("@/routes/system.attachments")
const route261: RouteModuleLoader = () => import("@/routes/system.attachments.$attachmentId")
const route260: RouteModuleLoader = () =>
  import("@/routes/system.attachments.$attachmentId.preservations")
const route259: RouteModuleLoader = () =>
  import("@/routes/system.attachments.$attachmentId.preservations.$preservationId.release")
const route262: RouteModuleLoader = () => import("@/routes/system.attachments.purge-unlinked")
const route264: RouteModuleLoader = () => import("@/routes/system.audit-disclosure-policies")
const route266: RouteModuleLoader = () => import("@/routes/system.audit-events")
const route265: RouteModuleLoader = () => import("@/routes/system.audit-events.$eventId")
const route267: RouteModuleLoader = () => import("@/routes/system.auth.password.reset")
const route268: RouteModuleLoader = () => import("@/routes/system.batch-jobs")
const route269: RouteModuleLoader = () => import("@/routes/system.bootstrap")
const route271: RouteModuleLoader = () => import("@/routes/system.connectors")
const route270: RouteModuleLoader = () => import("@/routes/system.connectors.$connectorId")
const route272: RouteModuleLoader = () => import("@/routes/system.health")
const route273: RouteModuleLoader = () => import("@/routes/system.machine-sessions")
const route275: RouteModuleLoader = () => import("@/routes/system.notifications")
const route274: RouteModuleLoader = () => import("@/routes/system.notifications.$notification")
const route276: RouteModuleLoader = () => import("@/routes/system.notifications.unread-count")
const route277: RouteModuleLoader = () => import("@/routes/system.passkey-recoveries")
const route278: RouteModuleLoader = () => import("@/routes/system.permission-definitions")
const route282: RouteModuleLoader = () => import("@/routes/system.principals")
const route281: RouteModuleLoader = () => import("@/routes/system.principals.$principalId")
const route280: RouteModuleLoader = () =>
  import("@/routes/system.principals.$principalId.machine-credentials")
const route279: RouteModuleLoader = () =>
  import("@/routes/system.principals.$principalId.machine-credentials.$credentialId")
const route283: RouteModuleLoader = () =>
  import("@/routes/system.proposals.$number.versions.$version")
const route285: RouteModuleLoader = () => import("@/routes/system.roles")
const route284: RouteModuleLoader = () => import("@/routes/system.roles.$roleId")
const route286: RouteModuleLoader = () => import("@/routes/system.step-up-grants")
const route288: RouteModuleLoader = () => import("@/routes/talent.development")
const route287: RouteModuleLoader = () => import("@/routes/talent.development.$development")
const route290: RouteModuleLoader = () => import("@/routes/talent.meetings")
const route289: RouteModuleLoader = () => import("@/routes/talent.meetings.$meeting")
const route292: RouteModuleLoader = () => import("@/routes/talent.recognition")
const route291: RouteModuleLoader = () => import("@/routes/talent.recognition.$recognition")
const route293: RouteModuleLoader = () => import("@/routes/talent.recruitments.applications")
const route294: RouteModuleLoader = () => import("@/routes/talent.recruitments.erasures")
const route295: RouteModuleLoader = () => import("@/routes/talent.recruitments.postings")
const route297: RouteModuleLoader = () => import("@/routes/talent.responses")
const route296: RouteModuleLoader = () => import("@/routes/talent.responses.$response")
const route299: RouteModuleLoader = () => import("@/routes/talent.reviews.cycles")
const route298: RouteModuleLoader = () => import("@/routes/talent.reviews.cycles.$cycle")
const route303: RouteModuleLoader = () => import("@/routes/talent.reviews.sheets")
const route302: RouteModuleLoader = () => import("@/routes/talent.reviews.sheets.$sheet")
const route300: RouteModuleLoader = () => import("@/routes/talent.reviews.sheets.$sheet.commands")
const route301: RouteModuleLoader = () => import("@/routes/talent.reviews.sheets.$sheet.history")
const route305: RouteModuleLoader = () => import("@/routes/talent.surveys")
const route304: RouteModuleLoader = () => import("@/routes/talent.surveys.$survey")
const route308: RouteModuleLoader = () => import("@/routes/work.plans.phases")
const route307: RouteModuleLoader = () => import("@/routes/work.plans.phases.$phase")
const route306: RouteModuleLoader = () => import("@/routes/work.plans.phases.$phase.impact")
const route310: RouteModuleLoader = () => import("@/routes/work.plans.reports")
const route309: RouteModuleLoader = () => import("@/routes/work.plans.reports.$report")
const route312: RouteModuleLoader = () => import("@/routes/work.projects")
const route311: RouteModuleLoader = () => import("@/routes/work.projects.$record")
const route315: RouteModuleLoader = () => import("@/routes/work.routines.definitions")
const route314: RouteModuleLoader = () => import("@/routes/work.routines.definitions.$slug")
const route313: RouteModuleLoader = () =>
  import("@/routes/work.routines.definitions.$slug.replacement")
const route317: RouteModuleLoader = () => import("@/routes/work.routines.runs")
const route316: RouteModuleLoader = () => import("@/routes/work.routines.runs.$run")
const route329: RouteModuleLoader = () => import("@/routes/work.tasks")
const route328: RouteModuleLoader = () => import("@/routes/work.tasks.$task")
const route318: RouteModuleLoader = () => import("@/routes/work.tasks.$task.accept")
const route319: RouteModuleLoader = () => import("@/routes/work.tasks.$task.approve")
const route320: RouteModuleLoader = () => import("@/routes/work.tasks.$task.cancel")
const route321: RouteModuleLoader = () => import("@/routes/work.tasks.$task.evidence.$attachmentId")
const route324: RouteModuleLoader = () => import("@/routes/work.tasks.$task.handovers")
const route322: RouteModuleLoader = () => import("@/routes/work.tasks.$task.handovers.accept")
const route323: RouteModuleLoader = () => import("@/routes/work.tasks.$task.handovers.decline")
const route325: RouteModuleLoader = () => import("@/routes/work.tasks.$task.history")
const route326: RouteModuleLoader = () => import("@/routes/work.tasks.$task.results")
const route327: RouteModuleLoader = () => import("@/routes/work.tasks.$task.return")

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
  ["GET", "/commerce/activities", route43],
  ["POST", "/commerce/activities", route43],
  ["GET", "/commerce/activities/counts", route41],
  ["GET", "/commerce/activities/summaries", route42],
  ["DELETE", "/commerce/activities/:activity", route40],
  ["GET", "/commerce/contracts", route44],
  ["POST", "/commerce/contracts", route44],
  ["GET", "/commerce/inventory/items", route46],
  ["POST", "/commerce/inventory/items", route46],
  ["DELETE", "/commerce/inventory/items/:item", route45],
  ["GET", "/commerce/inventory/locations", route48],
  ["POST", "/commerce/inventory/locations", route48],
  ["DELETE", "/commerce/inventory/locations/:location", route47],
  ["GET", "/commerce/inventory/movements", route49],
  ["POST", "/commerce/inventory/movements", route49],
  ["GET", "/commerce/inventory/on-hand", route50],
  ["GET", "/commerce/inventory/stocktakes", route51],
  ["POST", "/commerce/inventory/stocktakes", route51],
  ["GET", "/commerce/inventory/valuation", route52],
  ["GET", "/commerce/opportunities", route56],
  ["POST", "/commerce/opportunities", route56],
  ["GET", "/commerce/opportunities/stages", route55],
  ["POST", "/commerce/opportunities/stages", route55],
  ["DELETE", "/commerce/opportunities/stages/:stage", route54],
  ["DELETE", "/commerce/opportunities/:opportunity", route53],
  ["GET", "/commerce/orders", route57],
  ["POST", "/commerce/orders", route57],
  ["GET", "/commerce/purchases", route58],
  ["POST", "/commerce/purchases", route58],
  ["GET", "/commerce/quotations", route59],
  ["POST", "/commerce/quotations", route59],
  ["GET", "/commerce/targets", route64],
  ["POST", "/commerce/targets", route64],
  ["GET", "/commerce/targets/snapshots", route63],
  ["POST", "/commerce/targets/snapshots", route63],
  ["DELETE", "/commerce/targets/snapshots/:snapshot", route62],
  ["DELETE", "/commerce/targets/:target", route61],
  ["GET", "/commerce/targets/:target/outlook", route60],
  ["GET", "/company/account-directory", route65],
  ["GET", "/company/account-employee-links", route66],
  ["POST", "/company/account-employee-links", route66],
  ["GET", "/company/application-requests", route75],
  ["POST", "/company/application-requests", route75],
  ["GET", "/company/application-requests/admin", route72],
  ["GET", "/company/application-requests/inbox", route73],
  ["GET", "/company/application-requests/me", route74],
  ["GET", "/company/application-requests/workflow-repairs", route76],
  ["GET", "/company/application-requests/:applicationRequest", route71],
  ["PUT", "/company/application-requests/:applicationRequest", route71],
  ["DELETE", "/company/application-requests/:applicationRequest", route71],
  ["POST", "/company/application-requests/:applicationRequest/approve", route67],
  ["POST", "/company/application-requests/:applicationRequest/reassign-workflow-step", route68],
  ["POST", "/company/application-requests/:applicationRequest/reject", route69],
  ["POST", "/company/application-requests/:applicationRequest/resubmit", route70],
  ["GET", "/company/application-templates", route79],
  ["POST", "/company/application-templates", route79],
  ["GET", "/company/application-templates/:code", route77],
  ["PUT", "/company/application-templates/:code", route77],
  ["DELETE", "/company/application-templates/:code", route77],
  ["GET", "/company/application-templates/:code/workflow", route78],
  ["PUT", "/company/application-templates/:code/workflow", route78],
  ["GET", "/company/approval-delegations", route81],
  ["POST", "/company/approval-delegations", route81],
  ["DELETE", "/company/approval-delegations/:approvalDelegation", route80],
  ["POST", "/company/audit-event-exports", route82],
  ["GET", "/company/audit-events", route84],
  ["GET", "/company/audit-events/:eventId", route83],
  ["POST", "/company/authority-resolutions", route85],
  ["POST", "/company/bootstrap", route86],
  ["GET", "/company/capabilities", route87],
  ["GET", "/company/changes", route88],
  ["GET", "/company/current-profile", route89],
  ["GET", "/company/dashboard", route91],
  ["GET", "/company/dashboard/management", route90],
  ["GET", "/company/definitions", route92],
  ["POST", "/company/definitions", route92],
  ["GET", "/company/employee-directory", route94],
  ["GET", "/company/employee-directory/:code", route93],
  ["PUT", "/company/employee-directory/:code", route93],
  ["GET", "/company/employee-lifecycle/:code/events", route95],
  ["GET", "/company/employee-lifecycle/:code/state", route96],
  ["POST", "/company/employee-registrations", route97],
  ["GET", "/company/employees", route98],
  ["POST", "/company/employees", route98],
  ["GET", "/company/employment-start-corrections", route99],
  ["POST", "/company/employment-start-corrections", route99],
  ["GET", "/company/employments", route100],
  ["POST", "/company/employments", route100],
  ["POST", "/company/external-identity-imports", route101],
  ["GET", "/company/features", route102],
  ["GET", "/company/grade-assignment-history", route103],
  ["GET", "/company/inbox/counts", route104],
  ["GET", "/company/my-direct-reports", route105],
  ["GET", "/company/my-organization-units", route106],
  ["GET", "/company/my-profile", route107],
  ["PUT", "/company/my-profile", route107],
  ["GET", "/company/my-unit-access", route108],
  ["POST", "/company/notifications", route109],
  ["GET", "/company/officers", route110],
  ["POST", "/company/officers", route110],
  ["POST", "/company/organization-changes", route111],
  ["GET", "/company/organization-profile", route112],
  ["PUT", "/company/organization-profile", route112],
  ["GET", "/company/organization-snapshots", route113],
  ["GET", "/company/organization-tree", route114],
  ["GET", "/company/organization-units", route117],
  ["POST", "/company/organization-units", route117],
  ["GET", "/company/organization-units/:code", route116],
  ["PUT", "/company/organization-units/:code", route116],
  ["DELETE", "/company/organization-units/:code", route116],
  ["GET", "/company/organization-units/:code/members", route115],
  ["GET", "/company/people", route118],
  ["POST", "/company/people", route118],
  ["GET", "/company/person-external-accounts", route119],
  ["POST", "/company/person-external-accounts", route119],
  ["POST", "/company/personal-data-erasure-requests", route121],
  ["POST", "/company/personal-data-erasure-requests/:personalDataErasureRequest/execute", route120],
  ["GET", "/company/personnel-action-events", route122],
  ["POST", "/company/personnel-action-executions", route123],
  ["GET", "/company/personnel-action-requests", route124],
  ["POST", "/company/personnel-action-requests", route124],
  ["GET", "/company/personnel-actions", route125],
  ["GET", "/company/personnel-annotations", route126],
  ["GET", "/company/profile", route127],
  ["POST", "/company/profile", route127],
  ["GET", "/company/reporting-lines/:employeeCode", route128],
  ["GET", "/company/resource-history/:type/:resource", route129],
  ["GET", "/company/unit-roles", route130],
  ["GET", "/company/units", route135],
  ["POST", "/company/units", route135],
  ["GET", "/company/units/:unit", route134],
  ["PUT", "/company/units/:unit", route134],
  ["PUT", "/company/units/:unit/members/:account", route131],
  ["DELETE", "/company/units/:unit/members/:account", route131],
  ["PUT", "/company/units/:unit/privacy", route132],
  ["PUT", "/company/units/:unit/roles/:role", route133],
  ["DELETE", "/company/units/:unit/roles/:role", route133],
  ["GET", "/compliance/incident-deadlines", route136],
  ["GET", "/compliance/incidents", route142],
  ["POST", "/compliance/incidents", route142],
  ["GET", "/compliance/incidents/:incident", route141],
  ["GET", "/compliance/incidents/:incident/entries", route137],
  ["POST", "/compliance/incidents/:incident/entries", route137],
  ["POST", "/compliance/incidents/:incident/judgments", route138],
  ["POST", "/compliance/incidents/:incident/reminders", route139],
  ["POST", "/compliance/incidents/:incident/reports", route140],
  ["GET", "/compliance/privacy-notices", route143],
  ["POST", "/compliance/privacy-notices", route143],
  ["GET", "/compliance/privacy-provisions", route144],
  ["POST", "/compliance/privacy-provisions", route144],
  ["GET", "/compliance/privacy-requests", route149],
  ["POST", "/compliance/privacy-requests", route149],
  ["GET", "/compliance/privacy-requests/:privacyRequest/actions", route145],
  ["POST", "/compliance/privacy-requests/:privacyRequest/actions", route145],
  ["POST", "/compliance/privacy-requests/:privacyRequest/disclosures", route146],
  ["POST", "/compliance/privacy-requests/:privacyRequest/erasures", route147],
  ["GET", "/compliance/privacy-requests/:privacyRequest/verifications", route148],
  ["POST", "/compliance/privacy-requests/:privacyRequest/verifications", route148],
  ["GET", "/compliance/whistleblowing-access-events", route150],
  ["GET", "/compliance/whistleblowing-designations", route151],
  ["POST", "/compliance/whistleblowing-designations", route151],
  ["POST", "/compliance/whistleblowing-entries", route152],
  ["GET", "/compliance/whistleblowing-exclusions", route153],
  ["POST", "/compliance/whistleblowing-exclusions", route153],
  ["POST", "/compliance/whistleblowing-follow-ups", route154],
  ["GET", "/compliance/whistleblowing-handlers", route155],
  ["GET", "/compliance/whistleblowing-notices", route156],
  ["POST", "/compliance/whistleblowing-notices", route156],
  ["GET", "/compliance/whistleblowing-report-contents", route157],
  ["POST", "/compliance/whistleblowing-report-revisions", route158],
  ["GET", "/compliance/whistleblowing-reports", route159],
  ["POST", "/compliance/whistleblowing-submissions", route160],
  ["GET", "/compliance/whistleblowing-summaries", route161],
  ["GET", "/external/affiliations", route167],
  ["POST", "/external/affiliations", route167],
  ["DELETE", "/external/affiliations/:affiliation", route166],
  ["GET", "/external/affiliations/:affiliation/notes", route163],
  ["POST", "/external/affiliations/:affiliation/notes", route163],
  ["DELETE", "/external/affiliations/:affiliation/notes/:note", route162],
  ["GET", "/external/affiliations/:affiliation/roles", route165],
  ["POST", "/external/affiliations/:affiliation/roles", route165],
  ["DELETE", "/external/affiliations/:affiliation/roles/:role", route164],
  ["GET", "/external/bank-accounts", route169],
  ["POST", "/external/bank-accounts", route169],
  ["DELETE", "/external/bank-accounts/:bankAccount", route168],
  ["GET", "/external/contacts", route171],
  ["POST", "/external/contacts", route171],
  ["DELETE", "/external/contacts/:contact", route170],
  ["GET", "/external/counterparties", route173],
  ["POST", "/external/counterparties", route173],
  ["DELETE", "/external/counterparties/:counterparty", route172],
  ["GET", "/external/credit-limits", route175],
  ["POST", "/external/credit-limits", route175],
  ["GET", "/external/credit-limits/effective", route174],
  ["GET", "/external/organizations", route183],
  ["POST", "/external/organizations", route183],
  ["POST", "/external/organizations/registrations", route182],
  ["DELETE", "/external/organizations/:organization", route181],
  ["GET", "/external/organizations/:organization/chart", route176],
  ["GET", "/external/organizations/:organization/departments", route178],
  ["POST", "/external/organizations/:organization/departments", route178],
  ["DELETE", "/external/organizations/:organization/departments/:department", route177],
  ["GET", "/external/organizations/:organization/notes", route180],
  ["POST", "/external/organizations/:organization/notes", route180],
  ["DELETE", "/external/organizations/:organization/notes/:note", route179],
  ["GET", "/external/people", route188],
  ["POST", "/external/people", route188],
  ["POST", "/external/people/registrations", route187],
  ["DELETE", "/external/people/:person", route186],
  ["GET", "/external/people/:person/notes", route185],
  ["POST", "/external/people/:person/notes", route185],
  ["DELETE", "/external/people/:person/notes/:note", route184],
  ["GET", "/external/screenings", route190],
  ["POST", "/external/screenings", route190],
  ["DELETE", "/external/screenings/:screening", route189],
  ["GET", "/goal/objectives", route196],
  ["POST", "/goal/objectives", route196],
  ["GET", "/goal/objectives/indicators", route193],
  ["POST", "/goal/objectives/indicators", route193],
  ["DELETE", "/goal/objectives/indicators/:indicator", route192],
  ["GET", "/goal/objectives/measurements", route195],
  ["POST", "/goal/objectives/measurements", route195],
  ["DELETE", "/goal/objectives/measurements/:measurement", route194],
  ["DELETE", "/goal/objectives/:objective", route191],
  ["GET", "/governance/meetings", route201],
  ["POST", "/governance/meetings", route201],
  ["GET", "/governance/meetings/:meeting", route200],
  ["POST", "/governance/meetings/:meeting/minutes", route197],
  ["POST", "/governance/meetings/:meeting/resolutions", route198],
  ["POST", "/governance/meetings/:meeting/signatures", route199],
  ["GET", "/governance/regulations", route205],
  ["POST", "/governance/regulations", route205],
  ["GET", "/governance/regulations/effective", route204],
  ["GET", "/governance/regulations/:regulation/acknowledgments", route202],
  ["POST", "/governance/regulations/:regulation/acknowledgments", route202],
  ["GET", "/governance/regulations/:regulation/events", route203],
  ["POST", "/governance/regulations/:regulation/events", route203],
  ["GET", "/governance/resolution-articles", route206],
  ["POST", "/governance/resolution-articles", route206],
  ["GET", "/governance/resolution-inspections", route207],
  ["POST", "/governance/resolution-inspections", route207],
  ["GET", "/governance/shareholder-classes", route208],
  ["POST", "/governance/shareholder-classes", route208],
  ["GET", "/governance/shareholder-inspections", route209],
  ["POST", "/governance/shareholder-inspections", route209],
  ["GET", "/governance/shareholder-movements", route210],
  ["POST", "/governance/shareholder-movements", route210],
  ["GET", "/governance/shareholder-register", route211],
  ["GET", "/governance/shareholders", route214],
  ["POST", "/governance/shareholders", route214],
  ["GET", "/governance/shareholders/:shareholder", route213],
  ["POST", "/governance/shareholders/:shareholder/links", route212],
  ["GET", "/governance/written-resolutions", route217],
  ["POST", "/governance/written-resolutions", route217],
  ["GET", "/governance/written-resolutions/:writtenResolution", route216],
  ["POST", "/governance/written-resolutions/:writtenResolution/consents", route215],
  ["GET", "/knowledge/announcements", route221],
  ["POST", "/knowledge/announcements", route221],
  ["DELETE", "/knowledge/announcements/:announcement", route220],
  ["GET", "/knowledge/announcements/:announcement/acknowledgments", route218],
  ["POST", "/knowledge/announcements/:announcement/acknowledgments", route218],
  ["POST", "/knowledge/announcements/:announcement/reminders", route219],
  ["GET", "/knowledge/documents", route223],
  ["POST", "/knowledge/documents", route223],
  ["DELETE", "/knowledge/documents/:document", route222],
  ["GET", "/marketing/campaigns", route229],
  ["POST", "/marketing/campaigns", route229],
  ["GET", "/marketing/campaigns/members", route227],
  ["POST", "/marketing/campaigns/members", route227],
  ["POST", "/marketing/campaigns/members/additions", route226],
  ["GET", "/marketing/campaigns/summaries", route228],
  ["DELETE", "/marketing/campaigns/:campaign", route225],
  ["DELETE", "/marketing/campaigns/:campaign/members/:type/:record", route224],
  ["GET", "/marketing/leads", route231],
  ["POST", "/marketing/leads", route231],
  ["DELETE", "/marketing/leads/:lead", route230],
  ["GET", "/safety/accidents", route233],
  ["POST", "/safety/accidents", route233],
  ["GET", "/safety/accidents/reports", route232],
  ["POST", "/safety/accidents/reports", route232],
  ["GET", "/safety/committees", route235],
  ["POST", "/safety/committees", route235],
  ["GET", "/safety/committees/meetings", route234],
  ["POST", "/safety/committees/meetings", route234],
  ["GET", "/safety/driving/alcohol-checks", route236],
  ["POST", "/safety/driving/alcohol-checks", route236],
  ["GET", "/safety/driving/detectors", route237],
  ["POST", "/safety/driving/detectors", route237],
  ["GET", "/safety/driving/logs", route238],
  ["POST", "/safety/driving/logs", route238],
  ["GET", "/safety/driving/maintenances", route239],
  ["POST", "/safety/driving/maintenances", route239],
  ["GET", "/safety/driving/managers", route240],
  ["POST", "/safety/driving/managers", route240],
  ["GET", "/safety/health/access-events", route241],
  ["GET", "/safety/health/designations", route242],
  ["POST", "/safety/health/designations", route242],
  ["GET", "/safety/health/records", route244],
  ["POST", "/safety/health/records", route244],
  ["GET", "/safety/health/records/:record", route243],
  ["GET", "/support/inquiries", route250],
  ["POST", "/support/inquiries", route250],
  ["GET", "/support/inquiries/disclosure", route249],
  ["GET", "/support/inquiries/:inquiry/entries", route245],
  ["POST", "/support/inquiries/:inquiry/entries", route245],
  ["POST", "/support/inquiries/:inquiry/erasure", route246],
  ["GET", "/support/inquiries/:inquiry/harassment", route247],
  ["POST", "/support/inquiries/:inquiry/harassment", route247],
  ["GET", "/support/inquiries/:inquiry/links", route248],
  ["POST", "/support/inquiries/:inquiry/links", route248],
  ["GET", "/system/accounts", route258],
  ["POST", "/system/accounts", route258],
  ["GET", "/system/accounts/:accountId", route257],
  ["PATCH", "/system/accounts/:accountId", route257],
  ["GET", "/system/accounts/:accountId/identities", route252],
  ["POST", "/system/accounts/:accountId/identities", route252],
  ["GET", "/system/accounts/:accountId/identities/:identityId", route251],
  ["DELETE", "/system/accounts/:accountId/identities/:identityId", route251],
  ["POST", "/system/accounts/:accountId/passkey-enrollments", route253],
  ["PATCH", "/system/accounts/:accountId/password-credentials", route254],
  ["GET", "/system/accounts/:accountId/role-bindings", route256],
  ["POST", "/system/accounts/:accountId/role-bindings", route256],
  ["DELETE", "/system/accounts/:accountId/role-bindings/:bindingId", route255],
  ["POST", "/system/attachments", route263],
  ["POST", "/system/attachments/purge-unlinked", route262],
  ["GET", "/system/attachments/:attachmentId", route261],
  ["GET", "/system/attachments/:attachmentId/preservations", route260],
  ["POST", "/system/attachments/:attachmentId/preservations", route260],
  ["POST", "/system/attachments/:attachmentId/preservations/:preservationId/release", route259],
  ["GET", "/system/audit-disclosure-policies", route264],
  ["POST", "/system/audit-disclosure-policies", route264],
  ["GET", "/system/audit-events", route266],
  ["GET", "/system/audit-events/:eventId", route265],
  ["POST", "/system/auth/password/reset", route267],
  ["PATCH", "/system/auth/password/reset", route267],
  ["GET", "/system/batch-jobs", route268],
  ["POST", "/system/bootstrap", route269],
  ["GET", "/system/connectors", route271],
  ["POST", "/system/connectors", route271],
  ["PATCH", "/system/connectors/:connectorId", route270],
  ["GET", "/system/health", route272],
  ["POST", "/system/machine-sessions", route273],
  ["GET", "/system/notifications", route275],
  ["POST", "/system/notifications", route275],
  ["PATCH", "/system/notifications", route275],
  ["GET", "/system/notifications/unread-count", route276],
  ["GET", "/system/notifications/:notification", route274],
  ["PATCH", "/system/notifications/:notification", route274],
  ["DELETE", "/system/notifications/:notification", route274],
  ["POST", "/system/passkey-recoveries", route277],
  ["GET", "/system/permission-definitions", route278],
  ["GET", "/system/principals", route282],
  ["POST", "/system/principals", route282],
  ["GET", "/system/principals/:principalId", route281],
  ["PATCH", "/system/principals/:principalId", route281],
  ["GET", "/system/principals/:principalId/machine-credentials", route280],
  ["POST", "/system/principals/:principalId/machine-credentials", route280],
  ["DELETE", "/system/principals/:principalId/machine-credentials/:credentialId", route279],
  ["GET", "/system/proposals/:number/versions/:version", route283],
  ["GET", "/system/roles", route285],
  ["POST", "/system/roles", route285],
  ["GET", "/system/roles/:roleId", route284],
  ["PATCH", "/system/roles/:roleId", route284],
  ["DELETE", "/system/roles/:roleId", route284],
  ["POST", "/system/step-up-grants", route286],
  ["GET", "/talent/development", route288],
  ["POST", "/talent/development", route288],
  ["DELETE", "/talent/development/:development", route287],
  ["GET", "/talent/meetings", route290],
  ["POST", "/talent/meetings", route290],
  ["DELETE", "/talent/meetings/:meeting", route289],
  ["GET", "/talent/recognition", route292],
  ["POST", "/talent/recognition", route292],
  ["DELETE", "/talent/recognition/:recognition", route291],
  ["GET", "/talent/recruitments/applications", route293],
  ["POST", "/talent/recruitments/applications", route293],
  ["GET", "/talent/recruitments/erasures", route294],
  ["POST", "/talent/recruitments/erasures", route294],
  ["GET", "/talent/recruitments/postings", route295],
  ["POST", "/talent/recruitments/postings", route295],
  ["GET", "/talent/responses", route297],
  ["POST", "/talent/responses", route297],
  ["DELETE", "/talent/responses/:response", route296],
  ["GET", "/talent/reviews/cycles", route299],
  ["POST", "/talent/reviews/cycles", route299],
  ["GET", "/talent/reviews/cycles/:cycle", route298],
  ["GET", "/talent/reviews/sheets", route303],
  ["POST", "/talent/reviews/sheets", route303],
  ["GET", "/talent/reviews/sheets/:sheet", route302],
  ["POST", "/talent/reviews/sheets/:sheet/commands", route300],
  ["GET", "/talent/reviews/sheets/:sheet/history", route301],
  ["GET", "/talent/surveys", route305],
  ["POST", "/talent/surveys", route305],
  ["DELETE", "/talent/surveys/:survey", route304],
  ["GET", "/work/plans/phases", route308],
  ["POST", "/work/plans/phases", route308],
  ["DELETE", "/work/plans/phases/:phase", route307],
  ["GET", "/work/plans/phases/:phase/impact", route306],
  ["GET", "/work/plans/reports", route310],
  ["POST", "/work/plans/reports", route310],
  ["DELETE", "/work/plans/reports/:report", route309],
  ["GET", "/work/projects", route312],
  ["POST", "/work/projects", route312],
  ["DELETE", "/work/projects/:record", route311],
  ["GET", "/work/routines/definitions", route315],
  ["POST", "/work/routines/definitions", route315],
  ["DELETE", "/work/routines/definitions/:slug", route314],
  ["POST", "/work/routines/definitions/:slug/replacement", route313],
  ["GET", "/work/routines/runs", route317],
  ["POST", "/work/routines/runs", route317],
  ["DELETE", "/work/routines/runs/:run", route316],
  ["GET", "/work/tasks", route329],
  ["POST", "/work/tasks", route329],
  ["GET", "/work/tasks/:task", route328],
  ["DELETE", "/work/tasks/:task", route328],
  ["POST", "/work/tasks/:task/accept", route318],
  ["POST", "/work/tasks/:task/approve", route319],
  ["POST", "/work/tasks/:task/cancel", route320],
  ["GET", "/work/tasks/:task/evidence/:attachmentId", route321],
  ["POST", "/work/tasks/:task/handovers", route324],
  ["POST", "/work/tasks/:task/handovers/accept", route322],
  ["POST", "/work/tasks/:task/handovers/decline", route323],
  ["GET", "/work/tasks/:task/history", route325],
  ["POST", "/work/tasks/:task/results", route326],
  ["POST", "/work/tasks/:task/return", route327],
]

export function createRuntimeApp() {
  const app = createAppBase()
  for (const [method, path, load] of ROUTES) {
    app.on(method, path, lazyRouteHandlers(load, method, path))
  }
  return app
}
