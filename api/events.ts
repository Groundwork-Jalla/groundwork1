import { handler as crmUser }     from './_handlers/user.js';
import { handler as crmProject }  from './_handlers/project.js';
import { handler as crmResync }   from './_handlers/resync-application.js';
import { handler as crmRetry }    from './_handlers/retry.js';
import { handler as crmInbound }  from './_handlers/inbound.js';
import { handler as profileGeo }  from './_handlers/profile-geo.js';
import { handler as adminSettings } from './_handlers/admin-settings.js';
import { handler as projectWhatsApp } from './_handlers/project-whatsapp.js';
import { handler as personWhatsApp } from './_handlers/person-whatsapp.js';
import { handler as swychrCallback } from './_handlers/swychr-callback.js';
import { handler as lifecycleRun } from './_handlers/lifecycle-run.js';
import { handler as communicationReply } from './_handlers/communication-reply.js';
import { handler as communicationStatus } from './_handlers/communication-status.js';
import { handler as communicationUnsubscribe } from './_handlers/communication-unsubscribe.js';
import { handler as swychrPoll } from './_handlers/swychr-poll.js';
import { handler as swychrAttach } from './_handlers/swychr-attach.js';
import { handler as crmStatus }   from './_handlers/crm-status.js';
import { handler as crmDiagnose } from './_handlers/crm-diagnose.js';
import { handler as crmFields } from './_handlers/crm-fields.js';
import { handler as crmAudit } from './_handlers/crm-audit.js';
import { handler as crmDelivery } from './_handlers/conversation-delivery.js';
import { handler as crmOauth } from './_handlers/crm-oauth.js';
import { handler as crmBackfill } from './_handlers/crm-backfill.js';
import { handler as crmLinkContacts } from './_handlers/crm-link-contacts.js';
import { handler as conversationDeliver } from './_handlers/conversation-deliver.js';
import { handler as crmEmailTest } from './_handlers/crm-email-test.js';
import { handler as crmChatMirror } from './_handlers/project-message.js';
import { handler as messageFanout } from './_handlers/message-fanout.js';
import { handler as crmLifecycle } from './_handlers/crm-lifecycle.js';
import { handler as emailReceipt } from './_handlers/email-receipt.js';
import { handler as certPurge } from './_handlers/certificate-purge.js';
import { handler as mfaEmail } from './_handlers/mfa-email.js';
import { handler as adminProvisionUser } from './_handlers/admin-provision-user.js';
import { handler as adminMessageUsers } from './_handlers/admin-message-users.js';
import { handler as inviteVerifier } from './_handlers/invite-verifier.js';
import { handler as contractorInviteClient } from './_handlers/contractor-invite-client.js';
import { handler as adminDeleteContractor } from './_handlers/admin-delete-contractor.js';
import { handler as crmEmailSync } from './_handlers/crm-email-sync.js';
import { handler as readFloorPlan } from './_handlers/read-floor-plan.js';
import { handler as sendShareInvite } from './_handlers/send-share-invite.js';
import { handler as readPaymentReceipt } from './_handlers/read-payment-receipt.js';
import { attachBody } from './_lib/body.js';
import { handleCors } from './_lib/cors.js';
import { handler as whatsappAdmin } from './_handlers/whatsapp-admin.js';
import { handler as whatsappProfile } from './_handlers/whatsapp-profile.js';
import { handler as whatsappWebhook } from './_handlers/whatsapp-webhook.js';
import { handler as paymentRequestNotify } from './_handlers/payment-request-notify.js';
import { handler as liveChat } from './_handlers/live-chat.js';
import { handler as webinarRegister } from './_handlers/webinar-register.js';
import { handler as adminWebinarImport } from './_handlers/admin-webinar-import.js';

/**
 * One endpoint, several actions.
 *
 * ── Why this exists, so nobody "tidies" it back apart ────────────────────────────────
 * Groundwork uses Vercel Pro, recorded in package.json. This dispatcher originated
 * when the project used Hobby and separate entrypoints exceeded that plan's limit.
 * Keeping the shared routes preserves webhook URLs and scheduled-job paths. The
 * handlers still live one per file under `_handlers/`; this file is a switchboard.
 * Do not apply the former twelve-function Hobby budget to the current Pro project.
 *
 * ── Auth ─────────────────────────────────────────────────────────────────────────────
 * Deliberately none at this layer. Each action authenticates differently — a bearer
 * token, an admin check, a shared secret for GHL's inbound calls — and collapsing that
 * into one gate here would be how the weakest one becomes everyone's. The dispatcher
 * routes; the handlers decide.
 *
 * ── Body ─────────────────────────────────────────────────────────────────────────────
 * Vercel's body parser is off for this function (Phase 6.2 A.0): a signed webhook can
 * only be verified against the exact bytes that were signed. `attachBody` reads them once
 * and sets `req.rawBody` for the actions that verify a signature (`crm-inbound`,
 * `email-receipt`) and `req.body`
 * parsed exactly as before for everyone else. See `_lib/body.ts`.
 */

export const config = { api: { bodyParser: false } };
// The Node function's Pro execution budget is configured in vercel.json.

type Action =
  | 'crm-user' | 'crm-project' | 'crm-resync' | 'crm-retry' | 'crm-inbound'
  | 'crm-status' | 'crm-diagnose' | 'crm-fields' | 'crm-audit' | 'crm-email-test' | 'crm-delivery' | 'crm-oauth' | 'crm-backfill' | 'crm-link-contacts' | 'conversation-deliver'
  | 'crm-chat-mirror' | 'certificate-purge' | 'mfa-email' | 'admin-provision-user' | 'admin-message-users' | 'invite-verifier' | 'contractor-invite-client' | 'admin-delete-contractor' | 'crm-email-sync'
  | 'profile-geo' | 'admin-settings' | 'project-whatsapp' | 'person-whatsapp' | 'swychr-callback' | 'swychr-poll' | 'swychr-attach' | 'lifecycle-run'
  | 'read-payment-receipt' | 'message-fanout' | 'read-floor-plan' | 'send-share-invite' | 'crm-lifecycle' | 'email-receipt'
  | 'communication-reply' | 'communication-unsubscribe' | 'communication-status'
  | 'whatsapp-admin' | 'whatsapp-profile' | 'whatsapp-webhook' | 'payment-request-notify' | 'live-chat' | 'webinar-register' | 'admin-webinar-import';

const ROUTES: Record<Action, (req: any, res: any) => Promise<void>> = {
  'whatsapp-admin': whatsappAdmin,
  'whatsapp-profile': whatsappProfile,
  'whatsapp-webhook': whatsappWebhook,
  'payment-request-notify': paymentRequestNotify,
  'live-chat': liveChat,
  'webinar-register': webinarRegister,
  'admin-webinar-import': adminWebinarImport,
  'crm-user':    crmUser,
  'crm-project': crmProject,
  'crm-resync':  crmResync,
  'crm-retry':   crmRetry,
  'crm-inbound': crmInbound,
  'crm-status':  crmStatus,
  'crm-diagnose': crmDiagnose,
  'crm-fields': crmFields,
  'crm-audit': crmAudit,
  'crm-delivery': crmDelivery,
  'crm-oauth': crmOauth,
  'crm-backfill': crmBackfill,
  'crm-link-contacts': crmLinkContacts,
  'conversation-deliver': conversationDeliver,
  'crm-email-test': crmEmailTest,
  'crm-chat-mirror': crmChatMirror,
  // Called by the database (126), not the browser: it proves itself with the shared
  // secret rather than a user token.
  'message-fanout': messageFanout,
  'certificate-purge': certPurge,
  'mfa-email': mfaEmail,
  'admin-provision-user': adminProvisionUser,
  'admin-message-users': adminMessageUsers,
  'invite-verifier': inviteVerifier,
  'contractor-invite-client': contractorInviteClient,
  'admin-delete-contractor': adminDeleteContractor,
  'crm-email-sync': crmEmailSync,
  'profile-geo': profileGeo,
  'admin-settings': adminSettings,
  'project-whatsapp': projectWhatsApp,
  // The WhatsApp CRM's New chat, choosing a contractor or any user directly (18 Nov).
  'person-whatsapp': personWhatsApp,
  'swychr-callback': swychrCallback,
  'swychr-poll': swychrPoll,
  'swychr-attach': swychrAttach,
  'lifecycle-run': lifecycleRun,
  'communication-reply': communicationReply,
  'communication-status': communicationStatus,
  'communication-unsubscribe': communicationUnsubscribe,
  // Reads an uploaded floor plan with a vision model. Costs money per call, so it
  // authenticates the caller rather than trusting the browser that asked.
  'read-floor-plan': readFloorPlan,
  'read-payment-receipt': readPaymentReceipt,
  // Invites somebody to FOLLOW a build (112). The viewer token is the
  // capability, so this needs no session — see the handler's header.
  'send-share-invite': sendShareInvite,
  // The activation milestones a signed-in person reaches about themselves
  // (Communication Flow §9.1). One action rather than five handlers: the Hobby plan
  // caps this project at twelve functions and every one of them is spoken for.
  'crm-lifecycle': crmLifecycle,
  // Resend reporting what became of a message (178). Signed with Svix headers and
  // verified against the raw bytes, like crm-inbound.
  'email-receipt': emailReceipt,
};

export default async function handler(req: any, res: any) {
  if (handleCors(req, res)) return;
  if (!(await attachBody(req, res))) return;

  // Accepted from the query as well as the body: GHL's outbound webhook builder can set
  // a URL but not always a body field, and its calls have to reach `crm-inbound`.
  const fromQuery = typeof req.query?.action === 'string' ? req.query.action : undefined;
  const fromBody  = typeof req.body?.action === 'string' ? req.body.action : undefined;
  const action = (fromQuery ?? fromBody) as Action | undefined;

  if (!action || !(action in ROUTES)) {
    res.status(400).json({ error: 'Unknown action' });
    return;
  }

  return ROUTES[action](req, res);
}
