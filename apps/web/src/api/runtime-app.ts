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
const route194: RouteModuleLoader = () => import("@/routes/goal.objectives")
const route189: RouteModuleLoader = () => import("@/routes/goal.objectives.$objective")
const route191: RouteModuleLoader = () => import("@/routes/goal.objectives.indicators")
const route190: RouteModuleLoader = () => import("@/routes/goal.objectives.indicators.$indicator")
const route193: RouteModuleLoader = () => import("@/routes/goal.objectives.measurements")
const route192: RouteModuleLoader = () =>
  import("@/routes/goal.objectives.measurements.$measurement")
const route199: RouteModuleLoader = () => import("@/routes/governance.meetings")
const route198: RouteModuleLoader = () => import("@/routes/governance.meetings.$meeting")
const route195: RouteModuleLoader = () => import("@/routes/governance.meetings.$meeting.minutes")
const route196: RouteModuleLoader = () =>
  import("@/routes/governance.meetings.$meeting.resolutions")
const route197: RouteModuleLoader = () => import("@/routes/governance.meetings.$meeting.signatures")
const route203: RouteModuleLoader = () => import("@/routes/governance.regulations")
const route200: RouteModuleLoader = () =>
  import("@/routes/governance.regulations.$regulation.acknowledgments")
const route201: RouteModuleLoader = () =>
  import("@/routes/governance.regulations.$regulation.events")
const route202: RouteModuleLoader = () => import("@/routes/governance.regulations.effective")
const route204: RouteModuleLoader = () => import("@/routes/governance.resolution-articles")
const route205: RouteModuleLoader = () => import("@/routes/governance.resolution-inspections")
const route206: RouteModuleLoader = () => import("@/routes/governance.shareholder-classes")
const route207: RouteModuleLoader = () => import("@/routes/governance.shareholder-inspections")
const route208: RouteModuleLoader = () => import("@/routes/governance.shareholder-movements")
const route209: RouteModuleLoader = () => import("@/routes/governance.shareholder-register")
const route212: RouteModuleLoader = () => import("@/routes/governance.shareholders")
const route211: RouteModuleLoader = () => import("@/routes/governance.shareholders.$shareholder")
const route210: RouteModuleLoader = () =>
  import("@/routes/governance.shareholders.$shareholder.links")
const route215: RouteModuleLoader = () => import("@/routes/governance.written-resolutions")
const route214: RouteModuleLoader = () =>
  import("@/routes/governance.written-resolutions.$writtenResolution")
const route213: RouteModuleLoader = () =>
  import("@/routes/governance.written-resolutions.$writtenResolution.consents")
const route219: RouteModuleLoader = () => import("@/routes/knowledge.announcements")
const route218: RouteModuleLoader = () => import("@/routes/knowledge.announcements.$announcement")
const route216: RouteModuleLoader = () =>
  import("@/routes/knowledge.announcements.$announcement.acknowledgments")
const route217: RouteModuleLoader = () =>
  import("@/routes/knowledge.announcements.$announcement.reminders")
const route221: RouteModuleLoader = () => import("@/routes/knowledge.documents")
const route220: RouteModuleLoader = () => import("@/routes/knowledge.documents.$document")
const route227: RouteModuleLoader = () => import("@/routes/marketing.campaigns")
const route223: RouteModuleLoader = () => import("@/routes/marketing.campaigns.$campaign")
const route222: RouteModuleLoader = () =>
  import("@/routes/marketing.campaigns.$campaign.members.$type.$record")
const route225: RouteModuleLoader = () => import("@/routes/marketing.campaigns.members")
const route224: RouteModuleLoader = () => import("@/routes/marketing.campaigns.members.additions")
const route226: RouteModuleLoader = () => import("@/routes/marketing.campaigns.summaries")
const route229: RouteModuleLoader = () => import("@/routes/marketing.leads")
const route228: RouteModuleLoader = () => import("@/routes/marketing.leads.$lead")
const route231: RouteModuleLoader = () => import("@/routes/safety.accidents")
const route230: RouteModuleLoader = () => import("@/routes/safety.accidents.reports")
const route233: RouteModuleLoader = () => import("@/routes/safety.committees")
const route232: RouteModuleLoader = () => import("@/routes/safety.committees.meetings")
const route234: RouteModuleLoader = () => import("@/routes/safety.driving.alcohol-checks")
const route235: RouteModuleLoader = () => import("@/routes/safety.driving.detectors")
const route236: RouteModuleLoader = () => import("@/routes/safety.driving.logs")
const route237: RouteModuleLoader = () => import("@/routes/safety.driving.maintenances")
const route238: RouteModuleLoader = () => import("@/routes/safety.driving.managers")
const route239: RouteModuleLoader = () => import("@/routes/safety.health.access-events")
const route240: RouteModuleLoader = () => import("@/routes/safety.health.designations")
const route242: RouteModuleLoader = () => import("@/routes/safety.health.records")
const route241: RouteModuleLoader = () => import("@/routes/safety.health.records.$record")
const route248: RouteModuleLoader = () => import("@/routes/support.inquiries")
const route243: RouteModuleLoader = () => import("@/routes/support.inquiries.$inquiry.entries")
const route244: RouteModuleLoader = () => import("@/routes/support.inquiries.$inquiry.erasure")
const route245: RouteModuleLoader = () => import("@/routes/support.inquiries.$inquiry.harassment")
const route246: RouteModuleLoader = () => import("@/routes/support.inquiries.$inquiry.links")
const route247: RouteModuleLoader = () => import("@/routes/support.inquiries.disclosure")
const route256: RouteModuleLoader = () => import("@/routes/system.accounts")
const route255: RouteModuleLoader = () => import("@/routes/system.accounts.$accountId")
const route250: RouteModuleLoader = () => import("@/routes/system.accounts.$accountId.identities")
const route249: RouteModuleLoader = () =>
  import("@/routes/system.accounts.$accountId.identities.$identityId")
const route251: RouteModuleLoader = () =>
  import("@/routes/system.accounts.$accountId.passkey-enrollments")
const route252: RouteModuleLoader = () =>
  import("@/routes/system.accounts.$accountId.password-credentials")
const route254: RouteModuleLoader = () =>
  import("@/routes/system.accounts.$accountId.role-bindings")
const route253: RouteModuleLoader = () =>
  import("@/routes/system.accounts.$accountId.role-bindings.$bindingId")
const route261: RouteModuleLoader = () => import("@/routes/system.attachments")
const route259: RouteModuleLoader = () => import("@/routes/system.attachments.$attachmentId")
const route258: RouteModuleLoader = () =>
  import("@/routes/system.attachments.$attachmentId.preservations")
const route257: RouteModuleLoader = () =>
  import("@/routes/system.attachments.$attachmentId.preservations.$preservationId.release")
const route260: RouteModuleLoader = () => import("@/routes/system.attachments.purge-unlinked")
const route262: RouteModuleLoader = () => import("@/routes/system.audit-disclosure-policies")
const route264: RouteModuleLoader = () => import("@/routes/system.audit-events")
const route263: RouteModuleLoader = () => import("@/routes/system.audit-events.$eventId")
const route265: RouteModuleLoader = () => import("@/routes/system.auth.password.reset")
const route266: RouteModuleLoader = () => import("@/routes/system.batch-jobs")
const route267: RouteModuleLoader = () => import("@/routes/system.bootstrap")
const route269: RouteModuleLoader = () => import("@/routes/system.connectors")
const route268: RouteModuleLoader = () => import("@/routes/system.connectors.$connectorId")
const route270: RouteModuleLoader = () => import("@/routes/system.health")
const route271: RouteModuleLoader = () => import("@/routes/system.machine-sessions")
const route273: RouteModuleLoader = () => import("@/routes/system.notifications")
const route272: RouteModuleLoader = () => import("@/routes/system.notifications.$notification")
const route274: RouteModuleLoader = () => import("@/routes/system.notifications.unread-count")
const route275: RouteModuleLoader = () => import("@/routes/system.passkey-recoveries")
const route276: RouteModuleLoader = () => import("@/routes/system.permission-definitions")
const route280: RouteModuleLoader = () => import("@/routes/system.principals")
const route279: RouteModuleLoader = () => import("@/routes/system.principals.$principalId")
const route278: RouteModuleLoader = () =>
  import("@/routes/system.principals.$principalId.machine-credentials")
const route277: RouteModuleLoader = () =>
  import("@/routes/system.principals.$principalId.machine-credentials.$credentialId")
const route281: RouteModuleLoader = () =>
  import("@/routes/system.proposals.$number.versions.$version")
const route283: RouteModuleLoader = () => import("@/routes/system.roles")
const route282: RouteModuleLoader = () => import("@/routes/system.roles.$roleId")
const route284: RouteModuleLoader = () => import("@/routes/system.step-up-grants")
const route286: RouteModuleLoader = () => import("@/routes/talent.development")
const route285: RouteModuleLoader = () => import("@/routes/talent.development.$development")
const route288: RouteModuleLoader = () => import("@/routes/talent.meetings")
const route287: RouteModuleLoader = () => import("@/routes/talent.meetings.$meeting")
const route290: RouteModuleLoader = () => import("@/routes/talent.recognition")
const route289: RouteModuleLoader = () => import("@/routes/talent.recognition.$recognition")
const route291: RouteModuleLoader = () => import("@/routes/talent.recruitments.applications")
const route292: RouteModuleLoader = () => import("@/routes/talent.recruitments.erasures")
const route293: RouteModuleLoader = () => import("@/routes/talent.recruitments.postings")
const route295: RouteModuleLoader = () => import("@/routes/talent.responses")
const route294: RouteModuleLoader = () => import("@/routes/talent.responses.$response")
const route297: RouteModuleLoader = () => import("@/routes/talent.reviews.cycles")
const route296: RouteModuleLoader = () => import("@/routes/talent.reviews.cycles.$cycle")
const route301: RouteModuleLoader = () => import("@/routes/talent.reviews.sheets")
const route300: RouteModuleLoader = () => import("@/routes/talent.reviews.sheets.$sheet")
const route298: RouteModuleLoader = () => import("@/routes/talent.reviews.sheets.$sheet.commands")
const route299: RouteModuleLoader = () => import("@/routes/talent.reviews.sheets.$sheet.history")
const route303: RouteModuleLoader = () => import("@/routes/talent.surveys")
const route302: RouteModuleLoader = () => import("@/routes/talent.surveys.$survey")
const route306: RouteModuleLoader = () => import("@/routes/work.plans.phases")
const route305: RouteModuleLoader = () => import("@/routes/work.plans.phases.$phase")
const route304: RouteModuleLoader = () => import("@/routes/work.plans.phases.$phase.impact")
const route308: RouteModuleLoader = () => import("@/routes/work.plans.reports")
const route307: RouteModuleLoader = () => import("@/routes/work.plans.reports.$report")
const route310: RouteModuleLoader = () => import("@/routes/work.projects")
const route309: RouteModuleLoader = () => import("@/routes/work.projects.$record")
const route313: RouteModuleLoader = () => import("@/routes/work.routines.definitions")
const route312: RouteModuleLoader = () => import("@/routes/work.routines.definitions.$slug")
const route311: RouteModuleLoader = () =>
  import("@/routes/work.routines.definitions.$slug.replacement")
const route315: RouteModuleLoader = () => import("@/routes/work.routines.runs")
const route314: RouteModuleLoader = () => import("@/routes/work.routines.runs.$run")
const route327: RouteModuleLoader = () => import("@/routes/work.tasks")
const route326: RouteModuleLoader = () => import("@/routes/work.tasks.$task")
const route316: RouteModuleLoader = () => import("@/routes/work.tasks.$task.accept")
const route317: RouteModuleLoader = () => import("@/routes/work.tasks.$task.approve")
const route318: RouteModuleLoader = () => import("@/routes/work.tasks.$task.cancel")
const route319: RouteModuleLoader = () => import("@/routes/work.tasks.$task.evidence.$attachmentId")
const route322: RouteModuleLoader = () => import("@/routes/work.tasks.$task.handovers")
const route320: RouteModuleLoader = () => import("@/routes/work.tasks.$task.handovers.accept")
const route321: RouteModuleLoader = () => import("@/routes/work.tasks.$task.handovers.decline")
const route323: RouteModuleLoader = () => import("@/routes/work.tasks.$task.history")
const route324: RouteModuleLoader = () => import("@/routes/work.tasks.$task.results")
const route325: RouteModuleLoader = () => import("@/routes/work.tasks.$task.return")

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
  ["GET", "/goal/objectives", route194],
  ["POST", "/goal/objectives", route194],
  ["GET", "/goal/objectives/indicators", route191],
  ["POST", "/goal/objectives/indicators", route191],
  ["DELETE", "/goal/objectives/indicators/:indicator", route190],
  ["GET", "/goal/objectives/measurements", route193],
  ["POST", "/goal/objectives/measurements", route193],
  ["DELETE", "/goal/objectives/measurements/:measurement", route192],
  ["DELETE", "/goal/objectives/:objective", route189],
  ["GET", "/governance/meetings", route199],
  ["POST", "/governance/meetings", route199],
  ["GET", "/governance/meetings/:meeting", route198],
  ["POST", "/governance/meetings/:meeting/minutes", route195],
  ["POST", "/governance/meetings/:meeting/resolutions", route196],
  ["POST", "/governance/meetings/:meeting/signatures", route197],
  ["GET", "/governance/regulations", route203],
  ["POST", "/governance/regulations", route203],
  ["GET", "/governance/regulations/effective", route202],
  ["GET", "/governance/regulations/:regulation/acknowledgments", route200],
  ["POST", "/governance/regulations/:regulation/acknowledgments", route200],
  ["GET", "/governance/regulations/:regulation/events", route201],
  ["POST", "/governance/regulations/:regulation/events", route201],
  ["GET", "/governance/resolution-articles", route204],
  ["POST", "/governance/resolution-articles", route204],
  ["GET", "/governance/resolution-inspections", route205],
  ["POST", "/governance/resolution-inspections", route205],
  ["GET", "/governance/shareholder-classes", route206],
  ["POST", "/governance/shareholder-classes", route206],
  ["GET", "/governance/shareholder-inspections", route207],
  ["POST", "/governance/shareholder-inspections", route207],
  ["GET", "/governance/shareholder-movements", route208],
  ["POST", "/governance/shareholder-movements", route208],
  ["GET", "/governance/shareholder-register", route209],
  ["GET", "/governance/shareholders", route212],
  ["POST", "/governance/shareholders", route212],
  ["GET", "/governance/shareholders/:shareholder", route211],
  ["POST", "/governance/shareholders/:shareholder/links", route210],
  ["GET", "/governance/written-resolutions", route215],
  ["POST", "/governance/written-resolutions", route215],
  ["GET", "/governance/written-resolutions/:writtenResolution", route214],
  ["POST", "/governance/written-resolutions/:writtenResolution/consents", route213],
  ["GET", "/knowledge/announcements", route219],
  ["POST", "/knowledge/announcements", route219],
  ["DELETE", "/knowledge/announcements/:announcement", route218],
  ["GET", "/knowledge/announcements/:announcement/acknowledgments", route216],
  ["POST", "/knowledge/announcements/:announcement/acknowledgments", route216],
  ["POST", "/knowledge/announcements/:announcement/reminders", route217],
  ["GET", "/knowledge/documents", route221],
  ["POST", "/knowledge/documents", route221],
  ["DELETE", "/knowledge/documents/:document", route220],
  ["GET", "/marketing/campaigns", route227],
  ["POST", "/marketing/campaigns", route227],
  ["GET", "/marketing/campaigns/members", route225],
  ["POST", "/marketing/campaigns/members", route225],
  ["POST", "/marketing/campaigns/members/additions", route224],
  ["GET", "/marketing/campaigns/summaries", route226],
  ["DELETE", "/marketing/campaigns/:campaign", route223],
  ["DELETE", "/marketing/campaigns/:campaign/members/:type/:record", route222],
  ["GET", "/marketing/leads", route229],
  ["POST", "/marketing/leads", route229],
  ["DELETE", "/marketing/leads/:lead", route228],
  ["GET", "/safety/accidents", route231],
  ["POST", "/safety/accidents", route231],
  ["GET", "/safety/accidents/reports", route230],
  ["POST", "/safety/accidents/reports", route230],
  ["GET", "/safety/committees", route233],
  ["POST", "/safety/committees", route233],
  ["GET", "/safety/committees/meetings", route232],
  ["POST", "/safety/committees/meetings", route232],
  ["GET", "/safety/driving/alcohol-checks", route234],
  ["POST", "/safety/driving/alcohol-checks", route234],
  ["GET", "/safety/driving/detectors", route235],
  ["POST", "/safety/driving/detectors", route235],
  ["GET", "/safety/driving/logs", route236],
  ["POST", "/safety/driving/logs", route236],
  ["GET", "/safety/driving/maintenances", route237],
  ["POST", "/safety/driving/maintenances", route237],
  ["GET", "/safety/driving/managers", route238],
  ["POST", "/safety/driving/managers", route238],
  ["GET", "/safety/health/access-events", route239],
  ["GET", "/safety/health/designations", route240],
  ["POST", "/safety/health/designations", route240],
  ["GET", "/safety/health/records", route242],
  ["POST", "/safety/health/records", route242],
  ["GET", "/safety/health/records/:record", route241],
  ["GET", "/support/inquiries", route248],
  ["POST", "/support/inquiries", route248],
  ["GET", "/support/inquiries/disclosure", route247],
  ["GET", "/support/inquiries/:inquiry/entries", route243],
  ["POST", "/support/inquiries/:inquiry/entries", route243],
  ["POST", "/support/inquiries/:inquiry/erasure", route244],
  ["GET", "/support/inquiries/:inquiry/harassment", route245],
  ["POST", "/support/inquiries/:inquiry/harassment", route245],
  ["GET", "/support/inquiries/:inquiry/links", route246],
  ["POST", "/support/inquiries/:inquiry/links", route246],
  ["GET", "/system/accounts", route256],
  ["POST", "/system/accounts", route256],
  ["GET", "/system/accounts/:accountId", route255],
  ["PATCH", "/system/accounts/:accountId", route255],
  ["GET", "/system/accounts/:accountId/identities", route250],
  ["POST", "/system/accounts/:accountId/identities", route250],
  ["GET", "/system/accounts/:accountId/identities/:identityId", route249],
  ["DELETE", "/system/accounts/:accountId/identities/:identityId", route249],
  ["POST", "/system/accounts/:accountId/passkey-enrollments", route251],
  ["PATCH", "/system/accounts/:accountId/password-credentials", route252],
  ["GET", "/system/accounts/:accountId/role-bindings", route254],
  ["POST", "/system/accounts/:accountId/role-bindings", route254],
  ["DELETE", "/system/accounts/:accountId/role-bindings/:bindingId", route253],
  ["POST", "/system/attachments", route261],
  ["POST", "/system/attachments/purge-unlinked", route260],
  ["GET", "/system/attachments/:attachmentId", route259],
  ["GET", "/system/attachments/:attachmentId/preservations", route258],
  ["POST", "/system/attachments/:attachmentId/preservations", route258],
  ["POST", "/system/attachments/:attachmentId/preservations/:preservationId/release", route257],
  ["GET", "/system/audit-disclosure-policies", route262],
  ["POST", "/system/audit-disclosure-policies", route262],
  ["GET", "/system/audit-events", route264],
  ["GET", "/system/audit-events/:eventId", route263],
  ["POST", "/system/auth/password/reset", route265],
  ["PATCH", "/system/auth/password/reset", route265],
  ["GET", "/system/batch-jobs", route266],
  ["POST", "/system/bootstrap", route267],
  ["GET", "/system/connectors", route269],
  ["POST", "/system/connectors", route269],
  ["PATCH", "/system/connectors/:connectorId", route268],
  ["GET", "/system/health", route270],
  ["POST", "/system/machine-sessions", route271],
  ["GET", "/system/notifications", route273],
  ["POST", "/system/notifications", route273],
  ["PATCH", "/system/notifications", route273],
  ["GET", "/system/notifications/unread-count", route274],
  ["GET", "/system/notifications/:notification", route272],
  ["PATCH", "/system/notifications/:notification", route272],
  ["DELETE", "/system/notifications/:notification", route272],
  ["POST", "/system/passkey-recoveries", route275],
  ["GET", "/system/permission-definitions", route276],
  ["GET", "/system/principals", route280],
  ["POST", "/system/principals", route280],
  ["GET", "/system/principals/:principalId", route279],
  ["PATCH", "/system/principals/:principalId", route279],
  ["GET", "/system/principals/:principalId/machine-credentials", route278],
  ["POST", "/system/principals/:principalId/machine-credentials", route278],
  ["DELETE", "/system/principals/:principalId/machine-credentials/:credentialId", route277],
  ["GET", "/system/proposals/:number/versions/:version", route281],
  ["GET", "/system/roles", route283],
  ["POST", "/system/roles", route283],
  ["GET", "/system/roles/:roleId", route282],
  ["PATCH", "/system/roles/:roleId", route282],
  ["DELETE", "/system/roles/:roleId", route282],
  ["POST", "/system/step-up-grants", route284],
  ["GET", "/talent/development", route286],
  ["POST", "/talent/development", route286],
  ["DELETE", "/talent/development/:development", route285],
  ["GET", "/talent/meetings", route288],
  ["POST", "/talent/meetings", route288],
  ["DELETE", "/talent/meetings/:meeting", route287],
  ["GET", "/talent/recognition", route290],
  ["POST", "/talent/recognition", route290],
  ["DELETE", "/talent/recognition/:recognition", route289],
  ["GET", "/talent/recruitments/applications", route291],
  ["POST", "/talent/recruitments/applications", route291],
  ["GET", "/talent/recruitments/erasures", route292],
  ["POST", "/talent/recruitments/erasures", route292],
  ["GET", "/talent/recruitments/postings", route293],
  ["POST", "/talent/recruitments/postings", route293],
  ["GET", "/talent/responses", route295],
  ["POST", "/talent/responses", route295],
  ["DELETE", "/talent/responses/:response", route294],
  ["GET", "/talent/reviews/cycles", route297],
  ["POST", "/talent/reviews/cycles", route297],
  ["GET", "/talent/reviews/cycles/:cycle", route296],
  ["GET", "/talent/reviews/sheets", route301],
  ["POST", "/talent/reviews/sheets", route301],
  ["GET", "/talent/reviews/sheets/:sheet", route300],
  ["POST", "/talent/reviews/sheets/:sheet/commands", route298],
  ["GET", "/talent/reviews/sheets/:sheet/history", route299],
  ["GET", "/talent/surveys", route303],
  ["POST", "/talent/surveys", route303],
  ["DELETE", "/talent/surveys/:survey", route302],
  ["GET", "/work/plans/phases", route306],
  ["POST", "/work/plans/phases", route306],
  ["DELETE", "/work/plans/phases/:phase", route305],
  ["GET", "/work/plans/phases/:phase/impact", route304],
  ["GET", "/work/plans/reports", route308],
  ["POST", "/work/plans/reports", route308],
  ["DELETE", "/work/plans/reports/:report", route307],
  ["GET", "/work/projects", route310],
  ["POST", "/work/projects", route310],
  ["DELETE", "/work/projects/:record", route309],
  ["GET", "/work/routines/definitions", route313],
  ["POST", "/work/routines/definitions", route313],
  ["DELETE", "/work/routines/definitions/:slug", route312],
  ["POST", "/work/routines/definitions/:slug/replacement", route311],
  ["GET", "/work/routines/runs", route315],
  ["POST", "/work/routines/runs", route315],
  ["DELETE", "/work/routines/runs/:run", route314],
  ["GET", "/work/tasks", route327],
  ["POST", "/work/tasks", route327],
  ["GET", "/work/tasks/:task", route326],
  ["DELETE", "/work/tasks/:task", route326],
  ["POST", "/work/tasks/:task/accept", route316],
  ["POST", "/work/tasks/:task/approve", route317],
  ["POST", "/work/tasks/:task/cancel", route318],
  ["GET", "/work/tasks/:task/evidence/:attachmentId", route319],
  ["POST", "/work/tasks/:task/handovers", route322],
  ["POST", "/work/tasks/:task/handovers/accept", route320],
  ["POST", "/work/tasks/:task/handovers/decline", route321],
  ["GET", "/work/tasks/:task/history", route323],
  ["POST", "/work/tasks/:task/results", route324],
  ["POST", "/work/tasks/:task/return", route325],
]

export function createRuntimeApp() {
  const app = createAppBase()
  for (const [method, path, load] of ROUTES) {
    app.on(method, path, lazyRouteHandlers(load, method, path))
  }
  return app
}
