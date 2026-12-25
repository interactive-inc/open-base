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
const route41: RouteModuleLoader = () => import("@/routes/commerce.activities")
const route40: RouteModuleLoader = () => import("@/routes/commerce.activities.$activity")
const route42: RouteModuleLoader = () => import("@/routes/commerce.contracts")
const route44: RouteModuleLoader = () => import("@/routes/commerce.inventory.items")
const route43: RouteModuleLoader = () => import("@/routes/commerce.inventory.items.$item")
const route46: RouteModuleLoader = () => import("@/routes/commerce.inventory.locations")
const route45: RouteModuleLoader = () => import("@/routes/commerce.inventory.locations.$location")
const route47: RouteModuleLoader = () => import("@/routes/commerce.inventory.movements")
const route48: RouteModuleLoader = () => import("@/routes/commerce.inventory.on-hand")
const route49: RouteModuleLoader = () => import("@/routes/commerce.inventory.stocktakes")
const route50: RouteModuleLoader = () => import("@/routes/commerce.inventory.valuation")
const route54: RouteModuleLoader = () => import("@/routes/commerce.opportunities")
const route51: RouteModuleLoader = () => import("@/routes/commerce.opportunities.$opportunity")
const route53: RouteModuleLoader = () => import("@/routes/commerce.opportunities.stages")
const route52: RouteModuleLoader = () => import("@/routes/commerce.opportunities.stages.$stage")
const route55: RouteModuleLoader = () => import("@/routes/commerce.orders")
const route56: RouteModuleLoader = () => import("@/routes/commerce.purchases")
const route57: RouteModuleLoader = () => import("@/routes/commerce.quotations")
const route62: RouteModuleLoader = () => import("@/routes/commerce.targets")
const route59: RouteModuleLoader = () => import("@/routes/commerce.targets.$target")
const route58: RouteModuleLoader = () => import("@/routes/commerce.targets.$target.outlook")
const route61: RouteModuleLoader = () => import("@/routes/commerce.targets.snapshots")
const route60: RouteModuleLoader = () => import("@/routes/commerce.targets.snapshots.$snapshot")
const route63: RouteModuleLoader = () => import("@/routes/company.account-directory")
const route64: RouteModuleLoader = () => import("@/routes/company.account-employee-links")
const route73: RouteModuleLoader = () => import("@/routes/company.application-requests")
const route69: RouteModuleLoader = () =>
  import("@/routes/company.application-requests.$applicationRequest")
const route65: RouteModuleLoader = () =>
  import("@/routes/company.application-requests.$applicationRequest.approve")
const route66: RouteModuleLoader = () =>
  import("@/routes/company.application-requests.$applicationRequest.reassign-workflow-step")
const route67: RouteModuleLoader = () =>
  import("@/routes/company.application-requests.$applicationRequest.reject")
const route68: RouteModuleLoader = () =>
  import("@/routes/company.application-requests.$applicationRequest.resubmit")
const route70: RouteModuleLoader = () => import("@/routes/company.application-requests.admin")
const route71: RouteModuleLoader = () => import("@/routes/company.application-requests.inbox")
const route72: RouteModuleLoader = () => import("@/routes/company.application-requests.me")
const route74: RouteModuleLoader = () =>
  import("@/routes/company.application-requests.workflow-repairs")
const route77: RouteModuleLoader = () => import("@/routes/company.application-templates")
const route75: RouteModuleLoader = () => import("@/routes/company.application-templates.$code")
const route76: RouteModuleLoader = () =>
  import("@/routes/company.application-templates.$code.workflow")
const route79: RouteModuleLoader = () => import("@/routes/company.approval-delegations")
const route78: RouteModuleLoader = () =>
  import("@/routes/company.approval-delegations.$approvalDelegation")
const route80: RouteModuleLoader = () => import("@/routes/company.audit-event-exports")
const route82: RouteModuleLoader = () => import("@/routes/company.audit-events")
const route81: RouteModuleLoader = () => import("@/routes/company.audit-events.$eventId")
const route83: RouteModuleLoader = () => import("@/routes/company.authority-resolutions")
const route84: RouteModuleLoader = () => import("@/routes/company.bootstrap")
const route85: RouteModuleLoader = () => import("@/routes/company.capabilities")
const route86: RouteModuleLoader = () => import("@/routes/company.changes")
const route87: RouteModuleLoader = () => import("@/routes/company.current-profile")
const route89: RouteModuleLoader = () => import("@/routes/company.dashboard")
const route88: RouteModuleLoader = () => import("@/routes/company.dashboard.management")
const route90: RouteModuleLoader = () => import("@/routes/company.definitions")
const route92: RouteModuleLoader = () => import("@/routes/company.employee-directory")
const route91: RouteModuleLoader = () => import("@/routes/company.employee-directory.$code")
const route93: RouteModuleLoader = () => import("@/routes/company.employee-lifecycle.$code.events")
const route94: RouteModuleLoader = () => import("@/routes/company.employee-lifecycle.$code.state")
const route95: RouteModuleLoader = () => import("@/routes/company.employee-registrations")
const route96: RouteModuleLoader = () => import("@/routes/company.employees")
const route97: RouteModuleLoader = () => import("@/routes/company.employment-start-corrections")
const route98: RouteModuleLoader = () => import("@/routes/company.employments")
const route99: RouteModuleLoader = () => import("@/routes/company.external-identity-imports")
const route100: RouteModuleLoader = () => import("@/routes/company.features")
const route101: RouteModuleLoader = () => import("@/routes/company.grade-assignment-history")
const route102: RouteModuleLoader = () => import("@/routes/company.inbox.counts")
const route103: RouteModuleLoader = () => import("@/routes/company.my-direct-reports")
const route104: RouteModuleLoader = () => import("@/routes/company.my-organization-units")
const route105: RouteModuleLoader = () => import("@/routes/company.my-profile")
const route106: RouteModuleLoader = () => import("@/routes/company.my-unit-access")
const route107: RouteModuleLoader = () => import("@/routes/company.notifications")
const route108: RouteModuleLoader = () => import("@/routes/company.officers")
const route109: RouteModuleLoader = () => import("@/routes/company.organization-changes")
const route110: RouteModuleLoader = () => import("@/routes/company.organization-profile")
const route111: RouteModuleLoader = () => import("@/routes/company.organization-snapshots")
const route112: RouteModuleLoader = () => import("@/routes/company.organization-tree")
const route115: RouteModuleLoader = () => import("@/routes/company.organization-units")
const route114: RouteModuleLoader = () => import("@/routes/company.organization-units.$code")
const route113: RouteModuleLoader = () =>
  import("@/routes/company.organization-units.$code.members")
const route116: RouteModuleLoader = () => import("@/routes/company.people")
const route117: RouteModuleLoader = () => import("@/routes/company.person-external-accounts")
const route119: RouteModuleLoader = () => import("@/routes/company.personal-data-erasure-requests")
const route118: RouteModuleLoader = () =>
  import("@/routes/company.personal-data-erasure-requests.$personalDataErasureRequest.execute")
const route120: RouteModuleLoader = () => import("@/routes/company.personnel-action-events")
const route121: RouteModuleLoader = () => import("@/routes/company.personnel-action-executions")
const route122: RouteModuleLoader = () => import("@/routes/company.personnel-action-requests")
const route123: RouteModuleLoader = () => import("@/routes/company.personnel-actions")
const route124: RouteModuleLoader = () => import("@/routes/company.personnel-annotations")
const route125: RouteModuleLoader = () => import("@/routes/company.profile")
const route126: RouteModuleLoader = () => import("@/routes/company.reporting-lines.$employeeCode")
const route127: RouteModuleLoader = () =>
  import("@/routes/company.resource-history.$type.$resource")
const route128: RouteModuleLoader = () => import("@/routes/company.unit-roles")
const route133: RouteModuleLoader = () => import("@/routes/company.units")
const route132: RouteModuleLoader = () => import("@/routes/company.units.$unit")
const route129: RouteModuleLoader = () => import("@/routes/company.units.$unit.members.$account")
const route130: RouteModuleLoader = () => import("@/routes/company.units.$unit.privacy")
const route131: RouteModuleLoader = () => import("@/routes/company.units.$unit.roles.$role")
const route134: RouteModuleLoader = () => import("@/routes/compliance.incident-deadlines")
const route140: RouteModuleLoader = () => import("@/routes/compliance.incidents")
const route139: RouteModuleLoader = () => import("@/routes/compliance.incidents.$incident")
const route135: RouteModuleLoader = () => import("@/routes/compliance.incidents.$incident.entries")
const route136: RouteModuleLoader = () =>
  import("@/routes/compliance.incidents.$incident.judgments")
const route137: RouteModuleLoader = () =>
  import("@/routes/compliance.incidents.$incident.reminders")
const route138: RouteModuleLoader = () => import("@/routes/compliance.incidents.$incident.reports")
const route141: RouteModuleLoader = () => import("@/routes/compliance.privacy-notices")
const route142: RouteModuleLoader = () => import("@/routes/compliance.privacy-provisions")
const route147: RouteModuleLoader = () => import("@/routes/compliance.privacy-requests")
const route143: RouteModuleLoader = () =>
  import("@/routes/compliance.privacy-requests.$privacyRequest.actions")
const route144: RouteModuleLoader = () =>
  import("@/routes/compliance.privacy-requests.$privacyRequest.disclosures")
const route145: RouteModuleLoader = () =>
  import("@/routes/compliance.privacy-requests.$privacyRequest.erasures")
const route146: RouteModuleLoader = () =>
  import("@/routes/compliance.privacy-requests.$privacyRequest.verifications")
const route148: RouteModuleLoader = () => import("@/routes/compliance.whistleblowing-access-events")
const route149: RouteModuleLoader = () => import("@/routes/compliance.whistleblowing-designations")
const route150: RouteModuleLoader = () => import("@/routes/compliance.whistleblowing-entries")
const route151: RouteModuleLoader = () => import("@/routes/compliance.whistleblowing-exclusions")
const route152: RouteModuleLoader = () => import("@/routes/compliance.whistleblowing-follow-ups")
const route153: RouteModuleLoader = () => import("@/routes/compliance.whistleblowing-handlers")
const route154: RouteModuleLoader = () => import("@/routes/compliance.whistleblowing-notices")
const route155: RouteModuleLoader = () =>
  import("@/routes/compliance.whistleblowing-report-contents")
const route156: RouteModuleLoader = () =>
  import("@/routes/compliance.whistleblowing-report-revisions")
const route157: RouteModuleLoader = () => import("@/routes/compliance.whistleblowing-reports")
const route158: RouteModuleLoader = () => import("@/routes/compliance.whistleblowing-submissions")
const route159: RouteModuleLoader = () => import("@/routes/compliance.whistleblowing-summaries")
const route165: RouteModuleLoader = () => import("@/routes/external.affiliations")
const route164: RouteModuleLoader = () => import("@/routes/external.affiliations.$affiliation")
const route161: RouteModuleLoader = () =>
  import("@/routes/external.affiliations.$affiliation.notes")
const route160: RouteModuleLoader = () =>
  import("@/routes/external.affiliations.$affiliation.notes.$note")
const route163: RouteModuleLoader = () =>
  import("@/routes/external.affiliations.$affiliation.roles")
const route162: RouteModuleLoader = () =>
  import("@/routes/external.affiliations.$affiliation.roles.$role")
const route167: RouteModuleLoader = () => import("@/routes/external.contacts")
const route166: RouteModuleLoader = () => import("@/routes/external.contacts.$contact")
const route169: RouteModuleLoader = () => import("@/routes/external.counterparties")
const route168: RouteModuleLoader = () => import("@/routes/external.counterparties.$counterparty")
const route177: RouteModuleLoader = () => import("@/routes/external.organizations")
const route175: RouteModuleLoader = () => import("@/routes/external.organizations.$organization")
const route170: RouteModuleLoader = () =>
  import("@/routes/external.organizations.$organization.chart")
const route172: RouteModuleLoader = () =>
  import("@/routes/external.organizations.$organization.departments")
const route171: RouteModuleLoader = () =>
  import("@/routes/external.organizations.$organization.departments.$department")
const route174: RouteModuleLoader = () =>
  import("@/routes/external.organizations.$organization.notes")
const route173: RouteModuleLoader = () =>
  import("@/routes/external.organizations.$organization.notes.$note")
const route176: RouteModuleLoader = () => import("@/routes/external.organizations.registrations")
const route182: RouteModuleLoader = () => import("@/routes/external.people")
const route180: RouteModuleLoader = () => import("@/routes/external.people.$person")
const route179: RouteModuleLoader = () => import("@/routes/external.people.$person.notes")
const route178: RouteModuleLoader = () => import("@/routes/external.people.$person.notes.$note")
const route181: RouteModuleLoader = () => import("@/routes/external.people.registrations")
const route188: RouteModuleLoader = () => import("@/routes/goal.objectives")
const route183: RouteModuleLoader = () => import("@/routes/goal.objectives.$objective")
const route185: RouteModuleLoader = () => import("@/routes/goal.objectives.indicators")
const route184: RouteModuleLoader = () => import("@/routes/goal.objectives.indicators.$indicator")
const route187: RouteModuleLoader = () => import("@/routes/goal.objectives.measurements")
const route186: RouteModuleLoader = () =>
  import("@/routes/goal.objectives.measurements.$measurement")
const route193: RouteModuleLoader = () => import("@/routes/governance.meetings")
const route192: RouteModuleLoader = () => import("@/routes/governance.meetings.$meeting")
const route189: RouteModuleLoader = () => import("@/routes/governance.meetings.$meeting.minutes")
const route190: RouteModuleLoader = () =>
  import("@/routes/governance.meetings.$meeting.resolutions")
const route191: RouteModuleLoader = () => import("@/routes/governance.meetings.$meeting.signatures")
const route197: RouteModuleLoader = () => import("@/routes/governance.regulations")
const route194: RouteModuleLoader = () =>
  import("@/routes/governance.regulations.$regulation.acknowledgments")
const route195: RouteModuleLoader = () =>
  import("@/routes/governance.regulations.$regulation.events")
const route196: RouteModuleLoader = () => import("@/routes/governance.regulations.effective")
const route198: RouteModuleLoader = () => import("@/routes/governance.resolution-articles")
const route199: RouteModuleLoader = () => import("@/routes/governance.resolution-inspections")
const route200: RouteModuleLoader = () => import("@/routes/governance.shareholder-classes")
const route201: RouteModuleLoader = () => import("@/routes/governance.shareholder-inspections")
const route202: RouteModuleLoader = () => import("@/routes/governance.shareholder-movements")
const route203: RouteModuleLoader = () => import("@/routes/governance.shareholder-register")
const route206: RouteModuleLoader = () => import("@/routes/governance.shareholders")
const route205: RouteModuleLoader = () => import("@/routes/governance.shareholders.$shareholder")
const route204: RouteModuleLoader = () =>
  import("@/routes/governance.shareholders.$shareholder.links")
const route209: RouteModuleLoader = () => import("@/routes/governance.written-resolutions")
const route208: RouteModuleLoader = () =>
  import("@/routes/governance.written-resolutions.$writtenResolution")
const route207: RouteModuleLoader = () =>
  import("@/routes/governance.written-resolutions.$writtenResolution.consents")
const route213: RouteModuleLoader = () => import("@/routes/knowledge.announcements")
const route212: RouteModuleLoader = () => import("@/routes/knowledge.announcements.$announcement")
const route210: RouteModuleLoader = () =>
  import("@/routes/knowledge.announcements.$announcement.acknowledgments")
const route211: RouteModuleLoader = () =>
  import("@/routes/knowledge.announcements.$announcement.reminders")
const route215: RouteModuleLoader = () => import("@/routes/knowledge.documents")
const route214: RouteModuleLoader = () => import("@/routes/knowledge.documents.$document")
const route221: RouteModuleLoader = () => import("@/routes/marketing.campaigns")
const route217: RouteModuleLoader = () => import("@/routes/marketing.campaigns.$campaign")
const route216: RouteModuleLoader = () =>
  import("@/routes/marketing.campaigns.$campaign.members.$type.$record")
const route219: RouteModuleLoader = () => import("@/routes/marketing.campaigns.members")
const route218: RouteModuleLoader = () => import("@/routes/marketing.campaigns.members.additions")
const route220: RouteModuleLoader = () => import("@/routes/marketing.campaigns.summaries")
const route223: RouteModuleLoader = () => import("@/routes/marketing.leads")
const route222: RouteModuleLoader = () => import("@/routes/marketing.leads.$lead")
const route225: RouteModuleLoader = () => import("@/routes/safety.accidents")
const route224: RouteModuleLoader = () => import("@/routes/safety.accidents.reports")
const route227: RouteModuleLoader = () => import("@/routes/safety.committees")
const route226: RouteModuleLoader = () => import("@/routes/safety.committees.meetings")
const route228: RouteModuleLoader = () => import("@/routes/safety.driving.alcohol-checks")
const route229: RouteModuleLoader = () => import("@/routes/safety.driving.detectors")
const route230: RouteModuleLoader = () => import("@/routes/safety.driving.logs")
const route231: RouteModuleLoader = () => import("@/routes/safety.driving.maintenances")
const route232: RouteModuleLoader = () => import("@/routes/safety.driving.managers")
const route233: RouteModuleLoader = () => import("@/routes/safety.health.access-events")
const route234: RouteModuleLoader = () => import("@/routes/safety.health.designations")
const route236: RouteModuleLoader = () => import("@/routes/safety.health.records")
const route235: RouteModuleLoader = () => import("@/routes/safety.health.records.$record")
const route242: RouteModuleLoader = () => import("@/routes/support.inquiries")
const route237: RouteModuleLoader = () => import("@/routes/support.inquiries.$inquiry.entries")
const route238: RouteModuleLoader = () => import("@/routes/support.inquiries.$inquiry.erasure")
const route239: RouteModuleLoader = () => import("@/routes/support.inquiries.$inquiry.harassment")
const route240: RouteModuleLoader = () => import("@/routes/support.inquiries.$inquiry.links")
const route241: RouteModuleLoader = () => import("@/routes/support.inquiries.disclosure")
const route250: RouteModuleLoader = () => import("@/routes/system.accounts")
const route249: RouteModuleLoader = () => import("@/routes/system.accounts.$accountId")
const route244: RouteModuleLoader = () => import("@/routes/system.accounts.$accountId.identities")
const route243: RouteModuleLoader = () =>
  import("@/routes/system.accounts.$accountId.identities.$identityId")
const route245: RouteModuleLoader = () =>
  import("@/routes/system.accounts.$accountId.passkey-enrollments")
const route246: RouteModuleLoader = () =>
  import("@/routes/system.accounts.$accountId.password-credentials")
const route248: RouteModuleLoader = () =>
  import("@/routes/system.accounts.$accountId.role-bindings")
const route247: RouteModuleLoader = () =>
  import("@/routes/system.accounts.$accountId.role-bindings.$bindingId")
const route255: RouteModuleLoader = () => import("@/routes/system.attachments")
const route253: RouteModuleLoader = () => import("@/routes/system.attachments.$attachmentId")
const route252: RouteModuleLoader = () =>
  import("@/routes/system.attachments.$attachmentId.preservations")
const route251: RouteModuleLoader = () =>
  import("@/routes/system.attachments.$attachmentId.preservations.$preservationId.release")
const route254: RouteModuleLoader = () => import("@/routes/system.attachments.purge-unlinked")
const route256: RouteModuleLoader = () => import("@/routes/system.audit-disclosure-policies")
const route258: RouteModuleLoader = () => import("@/routes/system.audit-events")
const route257: RouteModuleLoader = () => import("@/routes/system.audit-events.$eventId")
const route259: RouteModuleLoader = () => import("@/routes/system.auth.password.reset")
const route260: RouteModuleLoader = () => import("@/routes/system.batch-jobs")
const route261: RouteModuleLoader = () => import("@/routes/system.bootstrap")
const route263: RouteModuleLoader = () => import("@/routes/system.connectors")
const route262: RouteModuleLoader = () => import("@/routes/system.connectors.$connectorId")
const route264: RouteModuleLoader = () => import("@/routes/system.health")
const route265: RouteModuleLoader = () => import("@/routes/system.machine-sessions")
const route267: RouteModuleLoader = () => import("@/routes/system.notifications")
const route266: RouteModuleLoader = () => import("@/routes/system.notifications.$notification")
const route268: RouteModuleLoader = () => import("@/routes/system.notifications.unread-count")
const route269: RouteModuleLoader = () => import("@/routes/system.passkey-recoveries")
const route270: RouteModuleLoader = () => import("@/routes/system.permission-definitions")
const route274: RouteModuleLoader = () => import("@/routes/system.principals")
const route273: RouteModuleLoader = () => import("@/routes/system.principals.$principalId")
const route272: RouteModuleLoader = () =>
  import("@/routes/system.principals.$principalId.machine-credentials")
const route271: RouteModuleLoader = () =>
  import("@/routes/system.principals.$principalId.machine-credentials.$credentialId")
const route275: RouteModuleLoader = () =>
  import("@/routes/system.proposals.$number.versions.$version")
const route277: RouteModuleLoader = () => import("@/routes/system.roles")
const route276: RouteModuleLoader = () => import("@/routes/system.roles.$roleId")
const route278: RouteModuleLoader = () => import("@/routes/system.step-up-grants")
const route280: RouteModuleLoader = () => import("@/routes/talent.development")
const route279: RouteModuleLoader = () => import("@/routes/talent.development.$development")
const route282: RouteModuleLoader = () => import("@/routes/talent.meetings")
const route281: RouteModuleLoader = () => import("@/routes/talent.meetings.$meeting")
const route284: RouteModuleLoader = () => import("@/routes/talent.recognition")
const route283: RouteModuleLoader = () => import("@/routes/talent.recognition.$recognition")
const route285: RouteModuleLoader = () => import("@/routes/talent.recruitments.applications")
const route286: RouteModuleLoader = () => import("@/routes/talent.recruitments.erasures")
const route287: RouteModuleLoader = () => import("@/routes/talent.recruitments.postings")
const route289: RouteModuleLoader = () => import("@/routes/talent.responses")
const route288: RouteModuleLoader = () => import("@/routes/talent.responses.$response")
const route291: RouteModuleLoader = () => import("@/routes/talent.reviews.cycles")
const route290: RouteModuleLoader = () => import("@/routes/talent.reviews.cycles.$cycle")
const route295: RouteModuleLoader = () => import("@/routes/talent.reviews.sheets")
const route294: RouteModuleLoader = () => import("@/routes/talent.reviews.sheets.$sheet")
const route292: RouteModuleLoader = () => import("@/routes/talent.reviews.sheets.$sheet.commands")
const route293: RouteModuleLoader = () => import("@/routes/talent.reviews.sheets.$sheet.history")
const route297: RouteModuleLoader = () => import("@/routes/talent.surveys")
const route296: RouteModuleLoader = () => import("@/routes/talent.surveys.$survey")
const route300: RouteModuleLoader = () => import("@/routes/work.plans.phases")
const route299: RouteModuleLoader = () => import("@/routes/work.plans.phases.$phase")
const route298: RouteModuleLoader = () => import("@/routes/work.plans.phases.$phase.impact")
const route302: RouteModuleLoader = () => import("@/routes/work.plans.reports")
const route301: RouteModuleLoader = () => import("@/routes/work.plans.reports.$report")
const route304: RouteModuleLoader = () => import("@/routes/work.projects")
const route303: RouteModuleLoader = () => import("@/routes/work.projects.$record")
const route307: RouteModuleLoader = () => import("@/routes/work.routines.definitions")
const route306: RouteModuleLoader = () => import("@/routes/work.routines.definitions.$slug")
const route305: RouteModuleLoader = () =>
  import("@/routes/work.routines.definitions.$slug.replacement")
const route309: RouteModuleLoader = () => import("@/routes/work.routines.runs")
const route308: RouteModuleLoader = () => import("@/routes/work.routines.runs.$run")
const route321: RouteModuleLoader = () => import("@/routes/work.tasks")
const route320: RouteModuleLoader = () => import("@/routes/work.tasks.$task")
const route310: RouteModuleLoader = () => import("@/routes/work.tasks.$task.accept")
const route311: RouteModuleLoader = () => import("@/routes/work.tasks.$task.approve")
const route312: RouteModuleLoader = () => import("@/routes/work.tasks.$task.cancel")
const route313: RouteModuleLoader = () => import("@/routes/work.tasks.$task.evidence.$attachmentId")
const route316: RouteModuleLoader = () => import("@/routes/work.tasks.$task.handovers")
const route314: RouteModuleLoader = () => import("@/routes/work.tasks.$task.handovers.accept")
const route315: RouteModuleLoader = () => import("@/routes/work.tasks.$task.handovers.decline")
const route317: RouteModuleLoader = () => import("@/routes/work.tasks.$task.history")
const route318: RouteModuleLoader = () => import("@/routes/work.tasks.$task.results")
const route319: RouteModuleLoader = () => import("@/routes/work.tasks.$task.return")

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
  ["GET", "/commerce/activities", route41],
  ["POST", "/commerce/activities", route41],
  ["DELETE", "/commerce/activities/:activity", route40],
  ["GET", "/commerce/contracts", route42],
  ["POST", "/commerce/contracts", route42],
  ["GET", "/commerce/inventory/items", route44],
  ["POST", "/commerce/inventory/items", route44],
  ["DELETE", "/commerce/inventory/items/:item", route43],
  ["GET", "/commerce/inventory/locations", route46],
  ["POST", "/commerce/inventory/locations", route46],
  ["DELETE", "/commerce/inventory/locations/:location", route45],
  ["GET", "/commerce/inventory/movements", route47],
  ["POST", "/commerce/inventory/movements", route47],
  ["GET", "/commerce/inventory/on-hand", route48],
  ["GET", "/commerce/inventory/stocktakes", route49],
  ["POST", "/commerce/inventory/stocktakes", route49],
  ["GET", "/commerce/inventory/valuation", route50],
  ["GET", "/commerce/opportunities", route54],
  ["POST", "/commerce/opportunities", route54],
  ["GET", "/commerce/opportunities/stages", route53],
  ["POST", "/commerce/opportunities/stages", route53],
  ["DELETE", "/commerce/opportunities/stages/:stage", route52],
  ["DELETE", "/commerce/opportunities/:opportunity", route51],
  ["GET", "/commerce/orders", route55],
  ["POST", "/commerce/orders", route55],
  ["GET", "/commerce/purchases", route56],
  ["POST", "/commerce/purchases", route56],
  ["GET", "/commerce/quotations", route57],
  ["POST", "/commerce/quotations", route57],
  ["GET", "/commerce/targets", route62],
  ["POST", "/commerce/targets", route62],
  ["GET", "/commerce/targets/snapshots", route61],
  ["POST", "/commerce/targets/snapshots", route61],
  ["DELETE", "/commerce/targets/snapshots/:snapshot", route60],
  ["DELETE", "/commerce/targets/:target", route59],
  ["GET", "/commerce/targets/:target/outlook", route58],
  ["GET", "/company/account-directory", route63],
  ["GET", "/company/account-employee-links", route64],
  ["POST", "/company/account-employee-links", route64],
  ["GET", "/company/application-requests", route73],
  ["POST", "/company/application-requests", route73],
  ["GET", "/company/application-requests/admin", route70],
  ["GET", "/company/application-requests/inbox", route71],
  ["GET", "/company/application-requests/me", route72],
  ["GET", "/company/application-requests/workflow-repairs", route74],
  ["GET", "/company/application-requests/:applicationRequest", route69],
  ["PUT", "/company/application-requests/:applicationRequest", route69],
  ["DELETE", "/company/application-requests/:applicationRequest", route69],
  ["POST", "/company/application-requests/:applicationRequest/approve", route65],
  ["POST", "/company/application-requests/:applicationRequest/reassign-workflow-step", route66],
  ["POST", "/company/application-requests/:applicationRequest/reject", route67],
  ["POST", "/company/application-requests/:applicationRequest/resubmit", route68],
  ["GET", "/company/application-templates", route77],
  ["POST", "/company/application-templates", route77],
  ["GET", "/company/application-templates/:code", route75],
  ["PUT", "/company/application-templates/:code", route75],
  ["DELETE", "/company/application-templates/:code", route75],
  ["GET", "/company/application-templates/:code/workflow", route76],
  ["PUT", "/company/application-templates/:code/workflow", route76],
  ["GET", "/company/approval-delegations", route79],
  ["POST", "/company/approval-delegations", route79],
  ["DELETE", "/company/approval-delegations/:approvalDelegation", route78],
  ["POST", "/company/audit-event-exports", route80],
  ["GET", "/company/audit-events", route82],
  ["GET", "/company/audit-events/:eventId", route81],
  ["POST", "/company/authority-resolutions", route83],
  ["POST", "/company/bootstrap", route84],
  ["GET", "/company/capabilities", route85],
  ["GET", "/company/changes", route86],
  ["GET", "/company/current-profile", route87],
  ["GET", "/company/dashboard", route89],
  ["GET", "/company/dashboard/management", route88],
  ["GET", "/company/definitions", route90],
  ["POST", "/company/definitions", route90],
  ["GET", "/company/employee-directory", route92],
  ["GET", "/company/employee-directory/:code", route91],
  ["PUT", "/company/employee-directory/:code", route91],
  ["GET", "/company/employee-lifecycle/:code/events", route93],
  ["GET", "/company/employee-lifecycle/:code/state", route94],
  ["POST", "/company/employee-registrations", route95],
  ["GET", "/company/employees", route96],
  ["POST", "/company/employees", route96],
  ["GET", "/company/employment-start-corrections", route97],
  ["POST", "/company/employment-start-corrections", route97],
  ["GET", "/company/employments", route98],
  ["POST", "/company/employments", route98],
  ["POST", "/company/external-identity-imports", route99],
  ["GET", "/company/features", route100],
  ["GET", "/company/grade-assignment-history", route101],
  ["GET", "/company/inbox/counts", route102],
  ["GET", "/company/my-direct-reports", route103],
  ["GET", "/company/my-organization-units", route104],
  ["GET", "/company/my-profile", route105],
  ["PUT", "/company/my-profile", route105],
  ["GET", "/company/my-unit-access", route106],
  ["POST", "/company/notifications", route107],
  ["GET", "/company/officers", route108],
  ["POST", "/company/officers", route108],
  ["POST", "/company/organization-changes", route109],
  ["GET", "/company/organization-profile", route110],
  ["PUT", "/company/organization-profile", route110],
  ["GET", "/company/organization-snapshots", route111],
  ["GET", "/company/organization-tree", route112],
  ["GET", "/company/organization-units", route115],
  ["POST", "/company/organization-units", route115],
  ["GET", "/company/organization-units/:code", route114],
  ["PUT", "/company/organization-units/:code", route114],
  ["DELETE", "/company/organization-units/:code", route114],
  ["GET", "/company/organization-units/:code/members", route113],
  ["GET", "/company/people", route116],
  ["POST", "/company/people", route116],
  ["GET", "/company/person-external-accounts", route117],
  ["POST", "/company/person-external-accounts", route117],
  ["POST", "/company/personal-data-erasure-requests", route119],
  ["POST", "/company/personal-data-erasure-requests/:personalDataErasureRequest/execute", route118],
  ["GET", "/company/personnel-action-events", route120],
  ["POST", "/company/personnel-action-executions", route121],
  ["GET", "/company/personnel-action-requests", route122],
  ["POST", "/company/personnel-action-requests", route122],
  ["GET", "/company/personnel-actions", route123],
  ["GET", "/company/personnel-annotations", route124],
  ["GET", "/company/profile", route125],
  ["POST", "/company/profile", route125],
  ["GET", "/company/reporting-lines/:employeeCode", route126],
  ["GET", "/company/resource-history/:type/:resource", route127],
  ["GET", "/company/unit-roles", route128],
  ["GET", "/company/units", route133],
  ["POST", "/company/units", route133],
  ["GET", "/company/units/:unit", route132],
  ["PUT", "/company/units/:unit", route132],
  ["PUT", "/company/units/:unit/members/:account", route129],
  ["DELETE", "/company/units/:unit/members/:account", route129],
  ["PUT", "/company/units/:unit/privacy", route130],
  ["PUT", "/company/units/:unit/roles/:role", route131],
  ["DELETE", "/company/units/:unit/roles/:role", route131],
  ["GET", "/compliance/incident-deadlines", route134],
  ["GET", "/compliance/incidents", route140],
  ["POST", "/compliance/incidents", route140],
  ["GET", "/compliance/incidents/:incident", route139],
  ["GET", "/compliance/incidents/:incident/entries", route135],
  ["POST", "/compliance/incidents/:incident/entries", route135],
  ["POST", "/compliance/incidents/:incident/judgments", route136],
  ["POST", "/compliance/incidents/:incident/reminders", route137],
  ["POST", "/compliance/incidents/:incident/reports", route138],
  ["GET", "/compliance/privacy-notices", route141],
  ["POST", "/compliance/privacy-notices", route141],
  ["GET", "/compliance/privacy-provisions", route142],
  ["POST", "/compliance/privacy-provisions", route142],
  ["GET", "/compliance/privacy-requests", route147],
  ["POST", "/compliance/privacy-requests", route147],
  ["GET", "/compliance/privacy-requests/:privacyRequest/actions", route143],
  ["POST", "/compliance/privacy-requests/:privacyRequest/actions", route143],
  ["POST", "/compliance/privacy-requests/:privacyRequest/disclosures", route144],
  ["POST", "/compliance/privacy-requests/:privacyRequest/erasures", route145],
  ["GET", "/compliance/privacy-requests/:privacyRequest/verifications", route146],
  ["POST", "/compliance/privacy-requests/:privacyRequest/verifications", route146],
  ["GET", "/compliance/whistleblowing-access-events", route148],
  ["GET", "/compliance/whistleblowing-designations", route149],
  ["POST", "/compliance/whistleblowing-designations", route149],
  ["POST", "/compliance/whistleblowing-entries", route150],
  ["GET", "/compliance/whistleblowing-exclusions", route151],
  ["POST", "/compliance/whistleblowing-exclusions", route151],
  ["POST", "/compliance/whistleblowing-follow-ups", route152],
  ["GET", "/compliance/whistleblowing-handlers", route153],
  ["GET", "/compliance/whistleblowing-notices", route154],
  ["POST", "/compliance/whistleblowing-notices", route154],
  ["GET", "/compliance/whistleblowing-report-contents", route155],
  ["POST", "/compliance/whistleblowing-report-revisions", route156],
  ["GET", "/compliance/whistleblowing-reports", route157],
  ["POST", "/compliance/whistleblowing-submissions", route158],
  ["GET", "/compliance/whistleblowing-summaries", route159],
  ["GET", "/external/affiliations", route165],
  ["POST", "/external/affiliations", route165],
  ["DELETE", "/external/affiliations/:affiliation", route164],
  ["GET", "/external/affiliations/:affiliation/notes", route161],
  ["POST", "/external/affiliations/:affiliation/notes", route161],
  ["DELETE", "/external/affiliations/:affiliation/notes/:note", route160],
  ["GET", "/external/affiliations/:affiliation/roles", route163],
  ["POST", "/external/affiliations/:affiliation/roles", route163],
  ["DELETE", "/external/affiliations/:affiliation/roles/:role", route162],
  ["GET", "/external/contacts", route167],
  ["POST", "/external/contacts", route167],
  ["DELETE", "/external/contacts/:contact", route166],
  ["GET", "/external/counterparties", route169],
  ["POST", "/external/counterparties", route169],
  ["DELETE", "/external/counterparties/:counterparty", route168],
  ["GET", "/external/organizations", route177],
  ["POST", "/external/organizations", route177],
  ["POST", "/external/organizations/registrations", route176],
  ["DELETE", "/external/organizations/:organization", route175],
  ["GET", "/external/organizations/:organization/chart", route170],
  ["GET", "/external/organizations/:organization/departments", route172],
  ["POST", "/external/organizations/:organization/departments", route172],
  ["DELETE", "/external/organizations/:organization/departments/:department", route171],
  ["GET", "/external/organizations/:organization/notes", route174],
  ["POST", "/external/organizations/:organization/notes", route174],
  ["DELETE", "/external/organizations/:organization/notes/:note", route173],
  ["GET", "/external/people", route182],
  ["POST", "/external/people", route182],
  ["POST", "/external/people/registrations", route181],
  ["DELETE", "/external/people/:person", route180],
  ["GET", "/external/people/:person/notes", route179],
  ["POST", "/external/people/:person/notes", route179],
  ["DELETE", "/external/people/:person/notes/:note", route178],
  ["GET", "/goal/objectives", route188],
  ["POST", "/goal/objectives", route188],
  ["GET", "/goal/objectives/indicators", route185],
  ["POST", "/goal/objectives/indicators", route185],
  ["DELETE", "/goal/objectives/indicators/:indicator", route184],
  ["GET", "/goal/objectives/measurements", route187],
  ["POST", "/goal/objectives/measurements", route187],
  ["DELETE", "/goal/objectives/measurements/:measurement", route186],
  ["DELETE", "/goal/objectives/:objective", route183],
  ["GET", "/governance/meetings", route193],
  ["POST", "/governance/meetings", route193],
  ["GET", "/governance/meetings/:meeting", route192],
  ["POST", "/governance/meetings/:meeting/minutes", route189],
  ["POST", "/governance/meetings/:meeting/resolutions", route190],
  ["POST", "/governance/meetings/:meeting/signatures", route191],
  ["GET", "/governance/regulations", route197],
  ["POST", "/governance/regulations", route197],
  ["GET", "/governance/regulations/effective", route196],
  ["GET", "/governance/regulations/:regulation/acknowledgments", route194],
  ["POST", "/governance/regulations/:regulation/acknowledgments", route194],
  ["GET", "/governance/regulations/:regulation/events", route195],
  ["POST", "/governance/regulations/:regulation/events", route195],
  ["GET", "/governance/resolution-articles", route198],
  ["POST", "/governance/resolution-articles", route198],
  ["GET", "/governance/resolution-inspections", route199],
  ["POST", "/governance/resolution-inspections", route199],
  ["GET", "/governance/shareholder-classes", route200],
  ["POST", "/governance/shareholder-classes", route200],
  ["GET", "/governance/shareholder-inspections", route201],
  ["POST", "/governance/shareholder-inspections", route201],
  ["GET", "/governance/shareholder-movements", route202],
  ["POST", "/governance/shareholder-movements", route202],
  ["GET", "/governance/shareholder-register", route203],
  ["GET", "/governance/shareholders", route206],
  ["POST", "/governance/shareholders", route206],
  ["GET", "/governance/shareholders/:shareholder", route205],
  ["POST", "/governance/shareholders/:shareholder/links", route204],
  ["GET", "/governance/written-resolutions", route209],
  ["POST", "/governance/written-resolutions", route209],
  ["GET", "/governance/written-resolutions/:writtenResolution", route208],
  ["POST", "/governance/written-resolutions/:writtenResolution/consents", route207],
  ["GET", "/knowledge/announcements", route213],
  ["POST", "/knowledge/announcements", route213],
  ["DELETE", "/knowledge/announcements/:announcement", route212],
  ["GET", "/knowledge/announcements/:announcement/acknowledgments", route210],
  ["POST", "/knowledge/announcements/:announcement/acknowledgments", route210],
  ["POST", "/knowledge/announcements/:announcement/reminders", route211],
  ["GET", "/knowledge/documents", route215],
  ["POST", "/knowledge/documents", route215],
  ["DELETE", "/knowledge/documents/:document", route214],
  ["GET", "/marketing/campaigns", route221],
  ["POST", "/marketing/campaigns", route221],
  ["GET", "/marketing/campaigns/members", route219],
  ["POST", "/marketing/campaigns/members", route219],
  ["POST", "/marketing/campaigns/members/additions", route218],
  ["GET", "/marketing/campaigns/summaries", route220],
  ["DELETE", "/marketing/campaigns/:campaign", route217],
  ["DELETE", "/marketing/campaigns/:campaign/members/:type/:record", route216],
  ["GET", "/marketing/leads", route223],
  ["POST", "/marketing/leads", route223],
  ["DELETE", "/marketing/leads/:lead", route222],
  ["GET", "/safety/accidents", route225],
  ["POST", "/safety/accidents", route225],
  ["GET", "/safety/accidents/reports", route224],
  ["POST", "/safety/accidents/reports", route224],
  ["GET", "/safety/committees", route227],
  ["POST", "/safety/committees", route227],
  ["GET", "/safety/committees/meetings", route226],
  ["POST", "/safety/committees/meetings", route226],
  ["GET", "/safety/driving/alcohol-checks", route228],
  ["POST", "/safety/driving/alcohol-checks", route228],
  ["GET", "/safety/driving/detectors", route229],
  ["POST", "/safety/driving/detectors", route229],
  ["GET", "/safety/driving/logs", route230],
  ["POST", "/safety/driving/logs", route230],
  ["GET", "/safety/driving/maintenances", route231],
  ["POST", "/safety/driving/maintenances", route231],
  ["GET", "/safety/driving/managers", route232],
  ["POST", "/safety/driving/managers", route232],
  ["GET", "/safety/health/access-events", route233],
  ["GET", "/safety/health/designations", route234],
  ["POST", "/safety/health/designations", route234],
  ["GET", "/safety/health/records", route236],
  ["POST", "/safety/health/records", route236],
  ["GET", "/safety/health/records/:record", route235],
  ["GET", "/support/inquiries", route242],
  ["POST", "/support/inquiries", route242],
  ["GET", "/support/inquiries/disclosure", route241],
  ["GET", "/support/inquiries/:inquiry/entries", route237],
  ["POST", "/support/inquiries/:inquiry/entries", route237],
  ["POST", "/support/inquiries/:inquiry/erasure", route238],
  ["GET", "/support/inquiries/:inquiry/harassment", route239],
  ["POST", "/support/inquiries/:inquiry/harassment", route239],
  ["GET", "/support/inquiries/:inquiry/links", route240],
  ["POST", "/support/inquiries/:inquiry/links", route240],
  ["GET", "/system/accounts", route250],
  ["POST", "/system/accounts", route250],
  ["GET", "/system/accounts/:accountId", route249],
  ["PATCH", "/system/accounts/:accountId", route249],
  ["GET", "/system/accounts/:accountId/identities", route244],
  ["POST", "/system/accounts/:accountId/identities", route244],
  ["GET", "/system/accounts/:accountId/identities/:identityId", route243],
  ["DELETE", "/system/accounts/:accountId/identities/:identityId", route243],
  ["POST", "/system/accounts/:accountId/passkey-enrollments", route245],
  ["PATCH", "/system/accounts/:accountId/password-credentials", route246],
  ["GET", "/system/accounts/:accountId/role-bindings", route248],
  ["POST", "/system/accounts/:accountId/role-bindings", route248],
  ["DELETE", "/system/accounts/:accountId/role-bindings/:bindingId", route247],
  ["POST", "/system/attachments", route255],
  ["POST", "/system/attachments/purge-unlinked", route254],
  ["GET", "/system/attachments/:attachmentId", route253],
  ["GET", "/system/attachments/:attachmentId/preservations", route252],
  ["POST", "/system/attachments/:attachmentId/preservations", route252],
  ["POST", "/system/attachments/:attachmentId/preservations/:preservationId/release", route251],
  ["GET", "/system/audit-disclosure-policies", route256],
  ["POST", "/system/audit-disclosure-policies", route256],
  ["GET", "/system/audit-events", route258],
  ["GET", "/system/audit-events/:eventId", route257],
  ["POST", "/system/auth/password/reset", route259],
  ["PATCH", "/system/auth/password/reset", route259],
  ["GET", "/system/batch-jobs", route260],
  ["POST", "/system/bootstrap", route261],
  ["GET", "/system/connectors", route263],
  ["POST", "/system/connectors", route263],
  ["PATCH", "/system/connectors/:connectorId", route262],
  ["GET", "/system/health", route264],
  ["POST", "/system/machine-sessions", route265],
  ["GET", "/system/notifications", route267],
  ["POST", "/system/notifications", route267],
  ["PATCH", "/system/notifications", route267],
  ["GET", "/system/notifications/unread-count", route268],
  ["GET", "/system/notifications/:notification", route266],
  ["PATCH", "/system/notifications/:notification", route266],
  ["DELETE", "/system/notifications/:notification", route266],
  ["POST", "/system/passkey-recoveries", route269],
  ["GET", "/system/permission-definitions", route270],
  ["GET", "/system/principals", route274],
  ["POST", "/system/principals", route274],
  ["GET", "/system/principals/:principalId", route273],
  ["PATCH", "/system/principals/:principalId", route273],
  ["GET", "/system/principals/:principalId/machine-credentials", route272],
  ["POST", "/system/principals/:principalId/machine-credentials", route272],
  ["DELETE", "/system/principals/:principalId/machine-credentials/:credentialId", route271],
  ["GET", "/system/proposals/:number/versions/:version", route275],
  ["GET", "/system/roles", route277],
  ["POST", "/system/roles", route277],
  ["GET", "/system/roles/:roleId", route276],
  ["PATCH", "/system/roles/:roleId", route276],
  ["DELETE", "/system/roles/:roleId", route276],
  ["POST", "/system/step-up-grants", route278],
  ["GET", "/talent/development", route280],
  ["POST", "/talent/development", route280],
  ["DELETE", "/talent/development/:development", route279],
  ["GET", "/talent/meetings", route282],
  ["POST", "/talent/meetings", route282],
  ["DELETE", "/talent/meetings/:meeting", route281],
  ["GET", "/talent/recognition", route284],
  ["POST", "/talent/recognition", route284],
  ["DELETE", "/talent/recognition/:recognition", route283],
  ["GET", "/talent/recruitments/applications", route285],
  ["POST", "/talent/recruitments/applications", route285],
  ["GET", "/talent/recruitments/erasures", route286],
  ["POST", "/talent/recruitments/erasures", route286],
  ["GET", "/talent/recruitments/postings", route287],
  ["POST", "/talent/recruitments/postings", route287],
  ["GET", "/talent/responses", route289],
  ["POST", "/talent/responses", route289],
  ["DELETE", "/talent/responses/:response", route288],
  ["GET", "/talent/reviews/cycles", route291],
  ["POST", "/talent/reviews/cycles", route291],
  ["GET", "/talent/reviews/cycles/:cycle", route290],
  ["GET", "/talent/reviews/sheets", route295],
  ["POST", "/talent/reviews/sheets", route295],
  ["GET", "/talent/reviews/sheets/:sheet", route294],
  ["POST", "/talent/reviews/sheets/:sheet/commands", route292],
  ["GET", "/talent/reviews/sheets/:sheet/history", route293],
  ["GET", "/talent/surveys", route297],
  ["POST", "/talent/surveys", route297],
  ["DELETE", "/talent/surveys/:survey", route296],
  ["GET", "/work/plans/phases", route300],
  ["POST", "/work/plans/phases", route300],
  ["DELETE", "/work/plans/phases/:phase", route299],
  ["GET", "/work/plans/phases/:phase/impact", route298],
  ["GET", "/work/plans/reports", route302],
  ["POST", "/work/plans/reports", route302],
  ["DELETE", "/work/plans/reports/:report", route301],
  ["GET", "/work/projects", route304],
  ["POST", "/work/projects", route304],
  ["DELETE", "/work/projects/:record", route303],
  ["GET", "/work/routines/definitions", route307],
  ["POST", "/work/routines/definitions", route307],
  ["DELETE", "/work/routines/definitions/:slug", route306],
  ["POST", "/work/routines/definitions/:slug/replacement", route305],
  ["GET", "/work/routines/runs", route309],
  ["POST", "/work/routines/runs", route309],
  ["DELETE", "/work/routines/runs/:run", route308],
  ["GET", "/work/tasks", route321],
  ["POST", "/work/tasks", route321],
  ["GET", "/work/tasks/:task", route320],
  ["DELETE", "/work/tasks/:task", route320],
  ["POST", "/work/tasks/:task/accept", route310],
  ["POST", "/work/tasks/:task/approve", route311],
  ["POST", "/work/tasks/:task/cancel", route312],
  ["GET", "/work/tasks/:task/evidence/:attachmentId", route313],
  ["POST", "/work/tasks/:task/handovers", route316],
  ["POST", "/work/tasks/:task/handovers/accept", route314],
  ["POST", "/work/tasks/:task/handovers/decline", route315],
  ["GET", "/work/tasks/:task/history", route317],
  ["POST", "/work/tasks/:task/results", route318],
  ["POST", "/work/tasks/:task/return", route319],
]

export function createRuntimeApp() {
  const app = createAppBase()
  for (const [method, path, load] of ROUTES) {
    app.on(method, path, lazyRouteHandlers(load, method, path))
  }
  return app
}
