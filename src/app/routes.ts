import { route, layout } from "@react-router/dev/routes";
import type { RouteConfig } from "@react-router/dev/routes";

export default [
  route("communication/preferences/:token", "routes/communication-preferences.tsx"),
  // Public 2-step bilingual (EN/FR) contractor webinar registration page.
  route("webinar", "routes/webinar.tsx"),
  route("webinars", "routes/webinar.tsx", { id: "webinars" }),
  // Public pages — all share the site navbar and footer
  layout("routes/_public-layout.tsx", [
    route("/",                 "routes/landing.tsx"),
    route("contractor-apply",  "routes/contractor-apply.tsx"),
    // Jalla Management enquiry. Owns the call-then-form order so the
    // questionnaire is reachable regardless of Google Calendar settings.
    route("jalla-management",  "routes/jalla-management.tsx"),
    route("verify/:id",        "routes/verify.tsx"),
    // Required by Google OAuth verification and Stripe before going live.
    route("privacy",           "routes/privacy.tsx"),
    route("terms",             "routes/terms.tsx"),
    // The exact Contractor Platform Terms of Service signed during onboarding — public so
    // prospective contractors can review before creating an account.
    route("contractor-terms",  "routes/contractor-terms.tsx"),
    // The instrument a contractor signs at /work/onboarding (116). Public, because
    // a signature on a document somebody could not read is not a signature.
    route("partner-agreement", "routes/partner-agreement.tsx"),
  ]),

  // Auth routes (public) — shared architectural layout
  layout("routes/_auth-layout.tsx", [
    route("auth/login",          "routes/auth/login.tsx"),
    route("auth/signup",         "routes/auth/signup.tsx"),
    route("auth/reset-password", "routes/auth/reset-password.tsx"),
    route("auth/new-password",   "routes/auth/new-password.tsx"),
    route("auth/callback",       "routes/auth/callback.tsx"),
    route("onboarding",          "routes/onboarding.tsx"),
    route("invite/:token",       "routes/invite.tsx"),
    // An approved applicant turning their application into a contractor account (100).
    route("claim/:token",        "routes/claim.tsx"),
    // The two role front doors. One page each, saying what they are: an approved
    // contractor (100) and an invited verifier (105) create their account here rather
    // than on the client signup, which greeted them with the wrong heading and a
    // question they had already answered.
    route("contractor-signup",   "routes/contractor-signup.tsx"),
    route("verifier-signup",     "routes/verifier-signup.tsx"),
    // Somebody the owner invited to watch their build (112). Read-only, and readable
    // before sign-in so the page can name the project rather than looking like a trap.
    route("share/:token",        "routes/share.tsx"),
  ]),

  // Project wizard — full-screen, no sidebar (WizardShell owns the viewport)
  route("projects/new",          "routes/projects/new.tsx"),

  // Protected app routes — all share the sidebar shell
  layout("routes/_layout.tsx", [
    route("dashboard",           "routes/dashboard.tsx"),
    route("documents",           "routes/documents.tsx"),
    route("projects",            "routes/projects/index.tsx"),
    route("projects/:id",        "routes/projects/detail.tsx"),
    // Contractor take-off. Its own routes rather than a tab on projects/detail — that
    // page is 7 tabs at max-w-5xl and a 30-row editable grid does not fit. Deep-linkable
    // because "here's my BQ" is a URL a contractor sends.
    route("projects/:id/takeoff",             "routes/projects/takeoff.tsx"),
    route("projects/:id/takeoff/:takeoffId",  "routes/projects/takeoff.detail.tsx"),
    route("projects/:id/materials",           "routes/materials.tsx", { id: "project-materials" }),
    route("materials",                        "routes/materials.tsx"),
    route("materials/:requestId",             "routes/materials.detail.tsx"),
    route("resources",           "routes/resources.tsx"),
    route("resources/:slug",     "routes/resources.detail.tsx"),
    route("contractors",         "routes/contractors.tsx"),
    // Every conversation in one place. `destinationFor` has pointed a project-less
    // thread here for a while; until now it was a dead link.
    route("messages",            "routes/messages.tsx"),
    route("notifications",       "routes/notifications.tsx"),
    route("profile",             "routes/profile.tsx"),
    route("help",                "routes/help.tsx"),
  ]),

  // Free public planning tools — no auth, no sidebar
  layout("routes/tools/_tools-layout.tsx", [
    route("tools",              "routes/tools/index.tsx"),
    route("tools/budget",       "routes/tools/budget.tsx"),
    route("tools/stages",       "routes/tools/stages.tsx"),
    route("tools/milestones",   "routes/tools/milestones.tsx"),
    route("tools/tracker",      "routes/tools/tracker.tsx"),
  ]),

  // Staff sign-in. Outside the admin layout: that layout sends unauthenticated
  // visitors here, so nesting it inside would redirect to itself forever.
  route("admin/login",           "routes/admin/login.tsx"),

  // Admin panel (role-guarded inside its own layout)
  // ── /work — the contractor's execution surface ──
  //
  // NOT /contractors: that path is the client-facing directory of contractors to browse
  // and request quotes from, and renaming it would break the client nav and every link
  // already pointing at it. /work says what the surface is for — "what am I expected to
  // do now" — and deliberately avoids /jobs, since Jalla is not a job board.
  layout("routes/work/_layout.tsx", [
    route("work",                   "routes/work/index.tsx"),
    route("work/projects",          "routes/work/projects.tsx"),
    route("work/projects/:projectId","routes/work/projects.detail.tsx"),
    route("work/projects/:id/takeoff", "routes/work/projects.takeoff.tsx"),
    route("work/projects/:id/takeoff/:takeoffId", "routes/work/projects.takeoff.detail.tsx"),
    route("work/projects/:projectId/materials", "routes/work/materials.tsx", { id: "work-project-materials" }),
    route("work/materials",         "routes/work/materials.tsx"),
    route("work/materials/:requestId", "routes/work/materials.detail.tsx"),
    // Where this contractor is paid. On the account, not on an assignment (099) — given
    // once, used on every project.
    route("work/payouts",           "routes/work/payouts.tsx"),
    // The one onboarding sequence every contractor completes (116) — the same for an
    // approved applicant, an open signup and a contractor invited onto one project.
    route("work/onboarding",        "routes/work/onboarding.tsx"),
    // Step four of the partner funnel, which had no door: the application existed
    // only on the public marketing page, so an onboarded contractor could not apply.
    route("work/partner",           "routes/work/partner.tsx"),
    // The contractor's own profile. Separate from /profile, which renders in the
    // CLIENT shell — opening that one dropped a contractor into another app's
    // sidebar (30 Oct 2026).
    route("work/profile",           "routes/work/profile.tsx"),
    // Help is per ROLE and per SHELL. `/help` sits under the client layout, so
    // pointing a contractor at it put them inside the client sidebar — 30 Oct 2026:
    // "on no account should a contractor account see a client dashboard view".
    route("work/help",              "routes/work/help.tsx"),
    // A partner contractor bringing their own client (109). The same wizard an admin
    // runs — what differs is who may run it, and for whom.
    route("work/clients/new",       "routes/work/clients.new.tsx"),
  ]),

  // ── /verifiers — the independent verifier's surface (06 §22) ──
  // A separate product from /admin: the same core data, a different actor, a different
  // authority. The gate is the role; the isolation is RLS (086/087).
  layout("routes/verifiers/_layout.tsx", [
    route("verifiers",     "routes/verifiers/index.tsx"),
    route("verifiers/deliveries", "routes/verifiers/deliveries.tsx"),
    route("verifiers/:id", "routes/verifiers/detail.tsx"),
    // `:id` above is a VERIFICATION. A message notification names a PROJECT, and
    // 123/125 have been building /verifiers/projects/<id> for one — a dead link
    // until this route existed.
    route("verifiers/projects/:projectId", "routes/verifiers/projects.detail.tsx"),
    route("verifiers/settings", "routes/verifiers/settings.tsx"),
  ]),

  layout("routes/admin/_admin-layout.tsx", [
    route("admin",               "routes/admin/index.tsx"),
    // Both are what the Overview's "See all" opens onto: the full Action Center queue and
    // the full activity log. They ship with the Overview because a five-row preview whose
    // See all lands on a placeholder is the dead end the Overview must not have.
    route("admin/action-center", "routes/admin/action-center.tsx"),
    route("admin/analytics",     "routes/admin/analytics.tsx"),
    route("admin/team",          "routes/admin/team.tsx"),
    route("admin/audit-log",     "routes/admin/audit-log.tsx"),
    route("admin/reviews",       "routes/admin/reviews.tsx"),
    route("admin/site-updates",  "routes/admin/site-updates.tsx"),
    route("admin/budgets",       "routes/admin/budgets.tsx"),
    route("admin/finance",                "routes/admin/finance.tsx"),
    route("admin/finance/inflows",        "routes/admin/finance.inflows.tsx"),
    route("admin/finance/disbursements",  "routes/admin/finance.disbursements.tsx"),
    route("admin/projects",      "routes/admin/projects.tsx"),
    route("admin/procurement",   "routes/admin/procurement.tsx"),
    route("admin/projects/new",  "routes/admin/projects.new.tsx"),
    // The Project Workspace (Phase 5). Declared after /new so the literal segment wins;
    // tab, stage and conversation are search params, never nested routes (05 §5).
    route("admin/projects/:id",   "routes/admin/projects.detail.tsx"),
    route("admin/projects/:id/takeoff", "routes/admin/projects.takeoff.tsx"),
    route("admin/projects/:id/takeoff/:takeoffId", "routes/admin/projects.takeoff.detail.tsx"),
    route("admin/users",         "routes/admin/users.tsx"),
    route("admin/users/new",     "routes/admin/users.new.tsx"),
    route("admin/clients",       "routes/admin/clients.tsx"),
    route("admin/contractors",   "routes/admin/contractors.tsx"),
    // What each contractor FILLED IN (116-118) — emergency contacts, payout account,
    // licence, signature. Separate from the directory above, which is only the
    // published list clients browse; most records here belong to contractors who are
    // not published, which is exactly who staff need to look at.
    route("admin/contractors/records", "routes/admin/contractor-records.tsx"),
    // The partner worklist (145). Separate from the counters on the records page:
    // one says where the funnel leaks, the other says who to ring.
    route("admin/partners",      "routes/admin/partner-pipeline.tsx"),
    route("admin/suppliers",     "routes/admin/suppliers.tsx"),
    route("admin/verifiers",     "routes/admin/verifiers.tsx"),
    // Path is fixed: api/ghl/contractor.ts writes /admin/applications/:id into
    // every CRM record as `application_url`.
    route("admin/applications",     "routes/admin/applications.tsx"),
    route("admin/applications/:id", "routes/admin/applications.detail.tsx"),
    route("admin/crm",              "routes/admin/crm.tsx"),
    route("admin/integrations",     "routes/admin/integrations.tsx"),
    route("admin/waitlist",         "routes/admin/waitlist.tsx"),
    route("admin/webinar",          "routes/admin/webinar.tsx"),
    route("admin/sequences",        "routes/admin/sequences.tsx"),
    route("admin/drafts",           "routes/admin/drafts.tsx"),
    route("admin/requests",         "routes/admin/requests.tsx"),
    route("admin/inbox",            "routes/admin/inbox.tsx"),
    route("admin/notifications",    "routes/admin/notifications.tsx"),
    route("admin/support",          "routes/admin/support.tsx"),
    route("admin/inquiries",        "routes/admin/inquiries.tsx"),
    // TEMPORARY: sidebar items with no page yet (ADMIN_PLACEHOLDERS in nav-config.ts). A
    // static route above always wins over this dynamic one; anything not in the list 404s.
    route("admin/settings",         "routes/admin/settings.tsx"),
    route("admin/:section",         "routes/admin/placeholder.tsx"),
  ]),
] satisfies RouteConfig;
