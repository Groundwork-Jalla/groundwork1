-- =========================================================
-- 20261210000100 — Invited Homeowner Protection & Post-Project Completion Nudge
--
-- Aligned in the Dec 10, 2026 Product Working Session:
--   1. Homeowners invited to an existing project by a contractor must NEVER be
--      prompted by `cl_signup` ("Create your first project") while they belong
--      to that project:
--        - Add `invitation_accepted` to `cl_signup.exit_events`.
--        - Remove the `e.emails_sent > 0` loophole in `lifecycle_action_state()`
--          so `cl_signup` exits immediately (even before Step 1) whenever the user
--          owns a project or has an accepted `project_viewers` membership.
--        - Check `project_viewers.user_id = v_uid` in addition to email matching in
--          both `lifecycle_enrollment_state()` and `communication_invitation_changed()`.
--   2. Once any project transitions to `status = 'completed'`, automatically enroll
--      its homeowner(s) (both self-signup owners and contractor-invited clients)
--      into `cl_project_completed`:
--        - CL14 (0h): Congratulations on completing {{project_name}}
--        - CL15 (+72h / Day 3): Gentle nudge to start a next build when ready
--        - CL16 (+96h / Day 7): Final check-in to start another project
--      Automatically exits if the homeowner creates or joins a newer project.
-- =========================================================

BEGIN;

-- 1. Ensure `cl_signup` and `cs_onboarded` explicitly stop on `invitation_accepted`
--    so neither invited homeowners nor invited contractors get "create your first project" prompts.
UPDATE public.lifecycle_sequences
   SET exit_events = ARRAY['project_created', 'invitation_accepted']::text[],
       updated_at = now()
 WHERE key = 'cl_signup';

UPDATE public.lifecycle_sequences
   SET exit_events = ARRAY['project_created', 'no_active_project_selected', 'invitation_accepted']::text[],
       updated_at = now()
 WHERE key = 'cs_onboarded';

-- 2. Seed the post-project completion congratulations & next-build sequence (EN + FR).
INSERT INTO public.lifecycle_sequences (
  key, name, description, journey, trigger_event, exit_events,
  audience, recipient, match, awaiting_action, followup_after_days, skip_if_active_in, enabled
) VALUES (
  'cl_project_completed',
  'Client — project completed & next build',
  'CL14, CL15, CL16',
  'Client invited by a contractor',
  'project_completed',
  ARRAY['project_created']::text[],
  'client',
  'self',
  '{}'::jsonb,
  'Start a new project',
  NULL,
  '{}'::text[],
  true
) ON CONFLICT (key) DO NOTHING;

INSERT INTO public.lifecycle_sequence_steps (
  sequence_key, position, delay_hours, channel, code,
  subject_en, subject_fr, body_en, body_fr, cta_key, cta_label_en, cta_label_fr
) VALUES
(
  'cl_project_completed', 1, 0, 'email', 'CL14',
  'Congratulations on completing {{project_name}}!',
  'Félicitations pour la fin de {{project_name}} !',
  $en$Hi {{first_name}},

Congratulations on completing {{project_name}} on Groundwork by Jalla.

Your completed stages, progress photos, documents, and payment records remain saved in your Groundwork project archive whenever you need them.$en$,
  $fr$Bonjour {{first_name}},

Félicitations pour l’achèvement de {{project_name}} sur Groundwork par Jalla.

Toutes les étapes terminées, photos d’avancement, documents et justificatifs restent conservés dans vos archives Groundwork dès que vous en avez besoin.$fr$,
  'open_project',
  'View completed project',
  'Voir le projet terminé'
),
(
  'cl_project_completed', 2, 72, 'email', 'CL15',
  'Planning your next build after {{project_name}}?',
  'Un nouveau projet après {{project_name}} ?',
  $en$Hi {{first_name}},

Now that {{project_name}} is complete, Groundwork is ready whenever you start your next construction, renovation, or extension project.

Create a new project in minutes to organize stages, documents, progress updates, and contractor collaboration from day one.$en$,
  $fr$Bonjour {{first_name}},

Maintenant que {{project_name}} est terminé, Groundwork est prêt dès que vous lancerez votre prochain projet de construction, de rénovation ou d’extension.

Créez un nouveau projet en quelques minutes pour suivre les étapes, documents, mises à jour et échanges avec votre entrepreneur dès le premier jour.$fr$,
  'create_project',
  'Start a new project',
  'Créer un nouveau projet'
),
(
  'cl_project_completed', 3, 96, 'email', 'CL16',
  'Ready to start another project on Groundwork?',
  'Prêt(e) à lancer un autre projet sur Groundwork ?',
  $en$Hi {{first_name}},

Whenever you are ready for your next project, you can set it up directly in your Groundwork account.

If you would like help organizing a new project or setting up stages, reply to this email and our team will be glad to assist.$en$,
  $fr$Bonjour {{first_name}},

Dès que vous êtes prêt(e) pour votre prochain projet, vous pouvez le créer directement depuis votre compte Groundwork.

Si vous souhaitez de l’aide pour organiser un nouveau chantier ou structurer les étapes, répondez simplement à cet e-mail et notre équipe vous accompagnera.$fr$,
  'create_project',
  'Create a new project',
  'Créer un nouveau projet'
) ON CONFLICT (sequence_key, position) DO NOTHING;

-- 3. Seal `lifecycle_action_state`:
--    - Remove `e.emails_sent > 0` loophole on `cl_signup` so an invited/owning homeowner
--      never receives even Step 1 (`CL01`) once they already have a project.
--    - Support `cl_project_completed` on completed projects and exit it once the homeowner
--      creates or joins a newer project.
CREATE OR REPLACE FUNCTION public.lifecycle_action_state(p_enrollment uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public AS $$
DECLARE
  e public.lifecycle_enrollments%ROWTYPE;
  v_uid uuid; v_signup_intent text; v_project uuid;
  v_owner uuid; v_status text; v_intent text; v_token uuid; v_invite record;
  v_reason text := 'ready'; v_kind text := 'ready';
  v_qualified boolean := false; v_path text; v_seq text;
BEGIN
  SELECT * INTO e FROM public.lifecycle_enrollments WHERE id = p_enrollment;
  IF NOT FOUND THEN RETURN jsonb_build_object('kind', 'suppress', 'reason', 'enrollment_missing'); END IF;
  v_seq := e.sequence_key;
  SELECT id, raw_user_meta_data->>'signup_intent'
    INTO v_uid, v_signup_intent
    FROM auth.users
   WHERE lower(btrim(email)) = lower(btrim(e.email))
   LIMIT 1;
  IF coalesce(e.context->>'project_id', '') ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN
    v_project := (e.context->>'project_id')::uuid;
    SELECT user_id, status::text INTO v_owner, v_status FROM public.projects WHERE id = v_project;
    IF NOT FOUND THEN RETURN jsonb_build_object('kind', 'suppress', 'reason', 'project_unavailable', 'operational', true); END IF;
    IF v_seq = 'cl_project_completed' THEN
      IF v_status <> 'completed' THEN
        RETURN jsonb_build_object('kind', 'suppress', 'reason', 'project_not_completed');
      END IF;
    ELSE
      IF v_status IN ('paused', 'on_hold') THEN RETURN jsonb_build_object('kind', 'hold', 'reason', 'project_paused'); END IF;
      IF v_status NOT IN ('active', 'draft') THEN RETURN jsonb_build_object('kind', 'suppress', 'reason', 'project_inactive'); END IF;
    END IF;
    v_qualified := true;
  END IF;
  v_qualified := v_qualified OR coalesce(e.context->>'entry_source', '') IN ('referral', 'direct_outreach');
  IF v_uid IS NULL AND v_seq IN ('cs_signup','cs_onboarded','cl_signup','cs_project','cl_project','cl_project_completed','ci_onboarding','ci_connected_existing','ci_connected_new','cl_connected','cs_connected','iv_connected','cl_contractor_pending','cs_client_pending') THEN
    RETURN jsonb_build_object('kind', 'suppress', 'reason', 'account_unavailable');
  END IF;
  IF v_seq IN ('cs_signup', 'cs_onboarded')
     AND NOT EXISTS(SELECT 1 FROM public.user_roles WHERE user_id = v_uid AND role::text = 'contractor')
     AND coalesce(v_signup_intent, '') <> 'contractor' THEN
    RETURN jsonb_build_object('kind', 'suppress', 'reason', 'account_role_changed');
  END IF;
  IF v_seq IN ('cl_signup', 'cl_project_completed')
     AND EXISTS(SELECT 1 FROM public.user_roles WHERE user_id = v_uid AND role::text IN ('contractor', 'admin', 'verifier')) THEN
    RETURN jsonb_build_object('kind', 'suppress', 'reason', 'account_role_changed');
  END IF;
  IF v_uid IS NOT NULL THEN
    SELECT client_intent INTO v_intent FROM public.contractor_onboarding WHERE user_id = v_uid;
  END IF;
  IF v_seq IN ('cs_signup', 'ci_onboarding') THEN
    IF v_uid IS NULL THEN v_kind := 'suppress'; v_reason := 'account_unavailable';
    ELSIF v_intent IS NOT NULL THEN v_kind := 'complete'; v_reason := 'onboarding_completed'; END IF;
  ELSIF v_seq = 'cs_onboarded' THEN
    IF EXISTS(SELECT 1 FROM public.projects WHERE user_id = v_uid)
      OR EXISTS(SELECT 1 FROM public.contractor_invites WHERE contractor_user_id = v_uid AND status = 'accepted')
    THEN v_kind := 'complete'; v_reason := 'project_created';
    ELSIF v_intent = 'no_client' THEN v_kind := 'suppress'; v_reason := 'no_active_project_selected'; END IF;
  ELSIF v_seq = 'cl_signup' THEN
    -- Exit immediately (even before Step 1) if the homeowner already owns a project
    -- OR belongs to an active/completed project invited by a contractor.
    IF EXISTS(SELECT 1 FROM public.projects WHERE user_id = v_uid)
      OR EXISTS(SELECT 1 FROM public.project_viewers WHERE user_id = v_uid AND accepted_at IS NOT NULL AND revoked_at IS NULL)
      OR EXISTS(SELECT 1 FROM public.contractor_invites WHERE contractor_user_id = v_uid AND status = 'accepted')
    THEN
      v_kind := 'complete'; v_reason := 'project_available';
    END IF;
  ELSIF v_seq = 'cl_project_completed' THEN
    IF v_project IS NULL THEN
      v_kind := 'suppress'; v_reason := 'project_missing';
    ELSIF NOT (
      (v_owner = v_uid AND NOT EXISTS(SELECT 1 FROM public.contractor_invites WHERE project_id = v_project AND contractor_user_id = v_uid AND status = 'accepted'))
      OR EXISTS(SELECT 1 FROM public.project_viewers WHERE project_id = v_project AND user_id = v_uid AND is_client AND accepted_at IS NOT NULL AND revoked_at IS NULL)
    ) THEN
      v_kind := 'suppress'; v_reason := 'project_role_changed';
    ELSIF EXISTS(
      SELECT 1 FROM public.projects
       WHERE user_id = v_uid
         AND id <> v_project
         AND created_at > e.enrolled_at
         AND status IN ('active', 'draft')
    ) OR EXISTS(
      SELECT 1 FROM public.project_viewers pv
       JOIN public.projects p2 ON p2.id = pv.project_id
       WHERE pv.user_id = v_uid
         AND pv.project_id <> v_project
         AND pv.accepted_at IS NOT NULL
         AND pv.revoked_at IS NULL
         AND pv.accepted_at > e.enrolled_at
         AND p2.status IN ('active', 'draft')
    ) THEN
      v_kind := 'complete'; v_reason := 'next_project_started';
    END IF;
  ELSIF v_seq IN ('cs_project', 'cl_project') THEN
    IF v_project IS NULL THEN v_kind := 'suppress'; v_reason := 'project_missing';
    ELSIF v_seq = 'cs_project' THEN
      IF NOT EXISTS(SELECT 1 FROM public.contractor_invites WHERE project_id = v_project AND contractor_user_id = v_uid AND status = 'accepted' AND is_primary) THEN
        v_kind := 'suppress'; v_reason := 'project_role_changed';
      ELSIF EXISTS(SELECT 1 FROM public.project_viewers WHERE project_id = v_project AND is_client AND revoked_at IS NULL) THEN
        v_kind := 'complete'; v_reason := 'client_invited';
      END IF;
    ELSE
      IF NOT ((v_owner = v_uid AND NOT EXISTS(SELECT 1 FROM public.contractor_invites WHERE project_id = v_project AND contractor_user_id = v_uid AND status = 'accepted') AND NOT EXISTS(SELECT 1 FROM public.project_viewers WHERE project_id = v_project AND is_client AND revoked_at IS NULL))
        OR EXISTS(SELECT 1 FROM public.project_viewers WHERE project_id = v_project AND user_id = v_uid AND is_client AND accepted_at IS NOT NULL AND revoked_at IS NULL)) THEN
        v_kind := 'suppress'; v_reason := 'project_role_changed';
      ELSIF EXISTS(SELECT 1 FROM public.contractor_invites WHERE project_id = v_project AND (status = 'accepted' OR status = 'pending')) THEN
        v_kind := 'complete'; v_reason := 'contractor_invited';
      ELSIF EXISTS(SELECT 1 FROM public.lifecycle_enrollments WHERE sequence_key = 'cl_support' AND email = e.email AND ref = e.ref AND status NOT IN ('exited', 'suppressed')) THEN
        v_kind := 'complete'; v_reason := 'contractor_support_requested';
      END IF;
    END IF;
  END IF;

  IF v_seq IN ('ci_invited','cl_contractor_pending','iv_invited','cs_client_pending','ci_onboarding','ci_connected_existing','ci_connected_new','iv_connected','cl_connected','cs_connected') THEN
    v_path := coalesce(e.context->>'invite_path', '');
    IF v_path ~* '^/(invite|share)/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN v_token := split_part(v_path, '/', 3)::uuid; END IF;
    IF v_project IS NULL THEN v_kind := 'suppress'; v_reason := 'project_missing';
    ELSIF v_seq IN ('ci_invited','cl_contractor_pending','ci_onboarding','ci_connected_existing','ci_connected_new','cl_connected') THEN
      SELECT status = 'accepted' AS accepted, status = 'rejected' AS revoked,
             email_status::text AS delivery,
             contractor_user_id AS member, invited_by AS inviter, token
        INTO v_invite FROM public.contractor_invites
       WHERE project_id = v_project AND ((v_token IS NOT NULL AND token = v_token) OR (v_token IS NULL AND lower(email) = lower(coalesce(e.subject_email, e.email))))
       ORDER BY created_at DESC LIMIT 1;
      IF NOT FOUND THEN v_kind := 'suppress'; v_reason := 'invitation_unavailable';
      ELSIF v_invite.revoked THEN v_kind := 'suppress'; v_reason := 'invitation_unavailable';
      ELSIF NOT v_invite.accepted AND v_invite.delivery IN ('failed', 'bounced', 'complained') THEN v_kind := 'suppress'; v_reason := 'invitation_delivery_failed';
      ELSIF v_seq IN ('ci_invited', 'cl_contractor_pending') AND v_invite.accepted THEN v_kind := 'complete'; v_reason := 'invitation_accepted';
      ELSIF v_seq = 'cl_connected' AND (NOT v_invite.accepted OR v_invite.inviter IS DISTINCT FROM v_uid) THEN v_kind := 'suppress'; v_reason := 'membership_unavailable';
      ELSIF v_seq NOT IN ('ci_invited', 'cl_contractor_pending', 'cl_connected') AND (NOT v_invite.accepted OR v_invite.member IS DISTINCT FROM v_uid) THEN v_kind := 'suppress'; v_reason := 'membership_unavailable';
      END IF;
    ELSE
      SELECT accepted_at IS NOT NULL AS accepted, revoked_at IS NOT NULL AS revoked,
             email_status::text AS delivery,
             user_id AS member, invited_by AS inviter, token
        INTO v_invite FROM public.project_viewers
       WHERE project_id = v_project AND is_client AND ((v_token IS NOT NULL AND token = v_token) OR (v_token IS NULL AND lower(email) = lower(coalesce(e.subject_email, e.email))))
       ORDER BY invited_at DESC LIMIT 1;
      IF NOT FOUND THEN v_kind := 'suppress'; v_reason := 'invitation_unavailable';
      ELSIF v_invite.revoked THEN v_kind := 'suppress'; v_reason := 'invitation_unavailable';
      ELSIF NOT v_invite.accepted AND v_invite.delivery IN ('failed', 'bounced', 'complained') THEN v_kind := 'suppress'; v_reason := 'invitation_delivery_failed';
      ELSIF v_seq IN ('iv_invited', 'cs_client_pending') AND v_invite.accepted THEN v_kind := 'complete'; v_reason := 'invitation_accepted';
      ELSIF v_seq = 'cs_connected' AND (NOT v_invite.accepted OR v_invite.inviter IS DISTINCT FROM v_uid) THEN v_kind := 'suppress'; v_reason := 'membership_unavailable';
      ELSIF v_seq NOT IN ('iv_invited', 'cs_client_pending', 'cs_connected') AND (NOT v_invite.accepted OR v_invite.member IS DISTINCT FROM v_uid) THEN v_kind := 'suppress'; v_reason := 'membership_unavailable';
      END IF;
    END IF;
  END IF;
  IF v_kind = 'ready' AND v_seq IN ('cl_contractor_pending', 'cl_connected') AND NOT (
    (v_owner = v_uid AND NOT EXISTS(SELECT 1 FROM public.contractor_invites WHERE project_id = v_project AND contractor_user_id = v_uid AND status = 'accepted')
      AND NOT EXISTS(SELECT 1 FROM public.project_viewers WHERE project_id = v_project AND is_client AND revoked_at IS NULL))
    OR EXISTS(SELECT 1 FROM public.project_viewers WHERE project_id = v_project AND user_id = v_uid AND is_client AND accepted_at IS NOT NULL AND revoked_at IS NULL)
  ) THEN v_kind := 'suppress'; v_reason := 'project_role_changed'; END IF;
  IF v_kind = 'ready' AND v_seq IN ('cs_client_pending', 'cs_connected') AND NOT EXISTS(
    SELECT 1 FROM public.contractor_invites WHERE project_id = v_project AND contractor_user_id = v_uid AND is_primary AND status = 'accepted'
  ) THEN v_kind := 'suppress'; v_reason := 'project_role_changed'; END IF;
  RETURN jsonb_build_object('kind', v_kind, 'reason', v_reason, 'qualified', v_qualified,
    'operational', v_kind = 'suppress' AND v_reason IN ('invitation_unavailable', 'invitation_delivery_failed', 'membership_unavailable'));
END $$;

-- 4. Match `project_viewers` & `contractor_invites` by BOTH email and user_id in `lifecycle_enrollment_state`.
CREATE OR REPLACE FUNCTION public.lifecycle_enrollment_state(p_enrollment uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
DECLARE
  v_state jsonb;
  e public.lifecycle_enrollments%ROWTYPE;
  s public.communication_settings%ROWTYPE;
  p public.communication_preferences%ROWTYPE;
  v_progress jsonb;
  v_uid uuid;
BEGIN
  v_state := public.lifecycle_action_state(p_enrollment);
  IF v_state->>'kind' <> 'ready' THEN RETURN v_state; END IF;
  SELECT * INTO e FROM public.lifecycle_enrollments WHERE id = p_enrollment;
  SELECT id INTO v_uid FROM auth.users WHERE lower(btrim(email)) = lower(btrim(e.email)) LIMIT 1;
  IF e.sequence_key IN ('cs_signup', 'ci_onboarding') AND v_uid IS NOT NULL THEN
    SELECT public.contractor_onboarding_status(v_uid) INTO v_progress;
  END IF;
  v_state := v_state || jsonb_build_object('qualified', coalesce((v_state->>'qualified')::boolean, false)
    OR EXISTS(SELECT 1 FROM public.lifecycle_deliveries WHERE enrollment_id = e.id AND (opened_at IS NOT NULL OR clicked_at IS NOT NULL))
    OR EXISTS(SELECT 1 FROM public.communication_threads t JOIN public.communication_messages m ON m.thread_id = t.id WHERE t.enrollment_id = e.id AND m.direction = 'inbound' AND m.authenticated)
    OR (SELECT count(*) >= 3 FROM jsonb_each(coalesce(v_progress->'steps', '{}')) WHERE key IN ('identity', 'professional', 'payout', 'emergency', 'agreements') AND value = 'true'::jsonb));
  SELECT * INTO p FROM public.communication_preferences WHERE email = lower(btrim(e.email));
  IF p.activation_unsubscribed OR p.blocked_reason IS NOT NULL THEN
    RETURN jsonb_build_object('kind', 'suppress', 'reason', coalesce(p.blocked_reason, 'unsubscribed'));
  END IF;
  IF e.sequence_key = 'cs_onboarded' AND p.project_creation_paused THEN
    RETURN jsonb_build_object('kind', 'suppress', 'reason', 'no_active_project_selected');
  END IF;
  -- An existing invitation (matched by email OR accepted user_id) always outranks
  -- generic signup / first-project creation prompts.
  IF e.sequence_key IN ('cs_signup', 'cs_onboarded', 'cl_signup') AND (
    EXISTS(SELECT 1 FROM public.contractor_invites WHERE (lower(btrim(email)) = lower(btrim(e.email)) OR (v_uid IS NOT NULL AND contractor_user_id = v_uid)) AND status IN ('pending', 'accepted'))
    OR EXISTS(SELECT 1 FROM public.project_viewers WHERE revoked_at IS NULL AND ((lower(btrim(email)) = lower(btrim(e.email)) AND is_client) OR (v_uid IS NOT NULL AND user_id = v_uid AND accepted_at IS NOT NULL)))
  ) THEN
    RETURN jsonb_build_object('kind', 'suppress', 'reason', 'invitation_context');
  END IF;
  IF EXISTS(SELECT 1 FROM public.communication_threads WHERE enrollment_id = e.id AND automation_paused) THEN
    RETURN jsonb_build_object('kind', 'hold', 'reason', 'awaiting_staff_response');
  END IF;
  SELECT * INTO s FROM public.communication_settings WHERE id;
  IF NOT coalesce(s.delivery_enabled, false) THEN
    RETURN jsonb_build_object('kind', 'hold', 'reason', 'communications_paused');
  END IF;
  IF cardinality(s.test_recipients) > 0 AND NOT lower(btrim(e.email)) = ANY(s.test_recipients) THEN
    RETURN jsonb_build_object('kind', 'hold', 'reason', 'outside_test_group');
  END IF;
  RETURN v_state;
END $$;

-- 5. Suppress `cl_signup` on invitation acceptance even when `project_viewers.email`
--    differs from `auth.users.email` (e.g., anonymous share link or alternate email).
CREATE OR REPLACE FUNCTION public.communication_invitation_changed()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE
  j jsonb := to_jsonb(NEW);
  v_project uuid := (j->>'project_id')::uuid;
  v_inviter uuid := (j->>'invited_by')::uuid;
  v_token uuid := (j->>'token')::uuid;
  v_email text := lower(btrim(j->>'email'));
  v_member_uid uuid;
  v_member_email text;
  v_accepted boolean;
  v_seq text;
  v_inviter_email text; v_name text; v_project_name text; v_lang text; v_position int; v_hours int;
BEGIN
  IF TG_TABLE_NAME = 'project_viewers' THEN
    IF j->>'revoked_at' IS NOT NULL THEN RETURN NULL; END IF;
    v_accepted := j->>'accepted_at' IS NOT NULL;
    v_seq := 'cs_client_pending';
    v_member_uid := nullif(j->>'user_id', '')::uuid;
    -- Even a non-client accepted viewer has a live project and should leave `cl_signup`.
    IF NOT coalesce((j->>'is_client')::boolean, false) AND NOT v_accepted THEN RETURN NULL; END IF;
  ELSE
    IF j->>'status' NOT IN ('pending', 'accepted') THEN RETURN NULL; END IF;
    v_accepted := j->>'status' = 'accepted';
    v_seq := 'cl_contractor_pending';
    v_member_uid := nullif(j->>'contractor_user_id', '')::uuid;
  END IF;

  IF v_member_uid IS NOT NULL THEN
    SELECT lower(btrim(email)) INTO v_member_email FROM auth.users WHERE id = v_member_uid LIMIT 1;
  END IF;

  IF v_email IS NOT NULL OR v_member_email IS NOT NULL THEN
    WITH closed AS (
      UPDATE public.lifecycle_enrollments
         SET status = CASE WHEN v_accepted THEN 'exited' ELSE 'suppressed' END,
             exit_reason = CASE WHEN v_accepted THEN 'invitation_accepted' ELSE 'invitation_context' END,
             next_send_at = NULL,
             processing_token = NULL,
             processing_until = NULL
       WHERE lower(btrim(email)) IN (v_email, v_member_email)
         AND sequence_key IN ('cs_signup', 'cs_onboarded', 'cl_signup')
         AND status IN ('active', 'completed')
       RETURNING id
    ) UPDATE public.followup_queue
         SET status = 'done', resolved_at = now(),
             note = concat_ws(E'\n', nullif(note, ''), CASE WHEN v_accepted THEN 'Invitation accepted' ELSE 'Invitation takes priority' END)
       WHERE enrollment_id IN (SELECT id FROM closed) AND status = 'open' AND kind = 'activation';
  END IF;

  IF TG_TABLE_NAME = 'project_viewers' AND NOT coalesce((j->>'is_client')::boolean, false) THEN
    RETURN NULL;
  END IF;

  IF v_accepted THEN
    WITH closed AS (
      UPDATE public.lifecycle_enrollments
         SET status = 'exited', exit_reason = 'invitation_accepted', next_send_at = NULL, processing_token = NULL, processing_until = NULL
       WHERE context->>'project_id' = v_project::text
         AND context->>'invite_path' IN ('/invite/' || v_token, '/share/' || v_token)
         AND sequence_key IN ('ci_invited', 'iv_invited', 'cs_client_pending', 'cl_contractor_pending')
         AND status IN ('active', 'completed')
       RETURNING id
    ) UPDATE public.followup_queue
         SET status = 'done', resolved_at = now(), note = concat_ws(E'\n', nullif(note, ''), 'Invitation accepted')
       WHERE enrollment_id IN (SELECT id FROM closed) AND status = 'open' AND kind = 'activation';
    RETURN NULL;
  END IF;

  IF NOT coalesce((j->>'is_share_link')::boolean, false) THEN RETURN NULL; END IF;
  IF v_seq = 'cs_client_pending' AND NOT EXISTS(SELECT 1 FROM public.contractor_invites WHERE project_id = v_project AND contractor_user_id = v_inviter AND status = 'accepted' AND is_primary) THEN RETURN NULL; END IF;
  IF v_seq = 'cl_contractor_pending' AND NOT (
    EXISTS(SELECT 1 FROM public.projects WHERE id = v_project AND user_id = v_inviter)
    OR EXISTS(SELECT 1 FROM public.project_viewers WHERE project_id = v_project AND user_id = v_inviter AND is_client AND accepted_at IS NOT NULL AND revoked_at IS NULL)
  ) THEN RETURN NULL; END IF;
  SELECT lower(btrim(u.email)), p.full_name, CASE WHEN p.preferred_lang = 'fr' THEN 'fr' ELSE 'en' END
    INTO v_inviter_email, v_name, v_lang
    FROM auth.users u LEFT JOIN public.profiles p ON p.id = u.id WHERE u.id = v_inviter;
  SELECT name INTO v_project_name FROM public.projects WHERE id = v_project;
  WITH closed AS (
    UPDATE public.lifecycle_enrollments
       SET status = 'exited', exit_reason = 'invitation_created', next_send_at = NULL, processing_token = NULL, processing_until = NULL
     WHERE lower(btrim(email)) = v_inviter_email AND context->>'project_id' = v_project::text
       AND sequence_key IN ('cs_project', 'cl_project') AND status IN ('active', 'completed')
     RETURNING id
  ) UPDATE public.followup_queue
       SET status = 'done', resolved_at = now(), note = concat_ws(E'\n', nullif(note, ''), 'Invitation link created')
     WHERE enrollment_id IN (SELECT id FROM closed) AND status = 'open' AND kind = 'activation';
  IF v_inviter_email IS NULL OR NOT EXISTS(SELECT 1 FROM public.lifecycle_sequences WHERE key = v_seq AND enabled) THEN RETURN NULL; END IF;
  SELECT min(position) INTO v_position FROM public.lifecycle_sequence_steps WHERE sequence_key = v_seq AND position > 1;
  IF v_position IS NULL THEN RETURN NULL; END IF;
  SELECT sum(delay_hours) INTO v_hours FROM public.lifecycle_sequence_steps WHERE sequence_key = v_seq AND position <= v_position;
  INSERT INTO public.lifecycle_enrollments(sequence_key, email, full_name, lang, user_role, ref, context, next_position, next_send_at)
  VALUES(
    v_seq, v_inviter_email, v_name, v_lang,
    CASE WHEN v_seq = 'cs_client_pending' THEN 'contractor' ELSE 'client' END,
    v_project || ':link:' || v_token,
    jsonb_build_object(
      'project_id', v_project,
      'project_name', v_project_name,
      'invite_path', CASE WHEN v_seq = 'cs_client_pending' THEN '/share/' ELSE '/invite/' END || v_token,
      'recipient_role', CASE WHEN v_seq = 'cs_client_pending' THEN 'contractor' ELSE 'client' END,
      'anonymous_invitation', true
    ),
    v_position,
    now() + v_hours * interval '1 hour'
  ) ON CONFLICT (sequence_key, email, ref) DO NOTHING;
  RETURN NULL;
END $$;

-- 6. Automatically enroll homeowner(s) into `cl_project_completed` when a project completes.
CREATE OR REPLACE FUNCTION public.enqueue_project_completed_lifecycle()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE
  v_seq_enabled boolean := false;
  v_first_pos int := 1;
  v_first_delay int := 0;
  rec record;
BEGIN
  IF NEW.status <> 'completed' OR OLD.status IS NOT DISTINCT FROM 'completed' THEN
    RETURN NEW;
  END IF;

  SELECT enabled INTO v_seq_enabled
    FROM public.lifecycle_sequences
   WHERE key = 'cl_project_completed';

  IF NOT coalesce(v_seq_enabled, false) THEN
    RETURN NEW;
  END IF;

  SELECT position, delay_hours
    INTO v_first_pos, v_first_delay
    FROM public.lifecycle_sequence_steps
   WHERE sequence_key = 'cl_project_completed'
   ORDER BY position ASC
   LIMIT 1;

  IF v_first_pos IS NULL THEN
    RETURN NEW;
  END IF;

  -- Enroll every client homeowner on the completed project (accepted client viewers
  -- AND self-signup homeowner owners, excluding staff/contractors).
  FOR rec IN
    WITH candidates AS (
      SELECT pv.user_id AS uid
        FROM public.project_viewers pv
       WHERE pv.project_id = NEW.id
         AND pv.is_client = true
         AND pv.accepted_at IS NOT NULL
         AND pv.revoked_at IS NULL
         AND pv.user_id IS NOT NULL
      UNION
      SELECT NEW.user_id AS uid
       WHERE NEW.user_id IS NOT NULL
         AND NOT EXISTS (
           SELECT 1 FROM public.contractor_invites ci
            WHERE ci.project_id = NEW.id
              AND ci.contractor_user_id = NEW.user_id
              AND ci.status = 'accepted'
         )
         AND NOT EXISTS (
           SELECT 1 FROM public.project_viewers pv2
            WHERE pv2.project_id = NEW.id
              AND pv2.is_client = true
              AND pv2.revoked_at IS NULL
         )
    )
    SELECT DISTINCT
      lower(btrim(u.email)) AS email,
      p.full_name,
      p.phone,
      CASE WHEN p.preferred_lang = 'fr' THEN 'fr' ELSE 'en' END AS lang
    FROM candidates c
    JOIN auth.users u ON u.id = c.uid
    LEFT JOIN public.profiles p ON p.id = u.id
    WHERE u.email IS NOT NULL
      AND btrim(u.email) <> ''
      AND NOT EXISTS (
        SELECT 1 FROM public.user_roles ur
         WHERE ur.user_id = c.uid
           AND ur.role::text IN ('contractor', 'admin', 'verifier')
      )
  LOOP
    INSERT INTO public.lifecycle_enrollments (
      sequence_key, email, full_name, phone, lang, user_role,
      ref, context, next_position, next_send_at, status, enrolled_at
    ) VALUES (
      'cl_project_completed',
      rec.email,
      rec.full_name,
      rec.phone,
      rec.lang,
      'client',
      NEW.id::text,
      jsonb_build_object(
        'project_id', NEW.id,
        'project_name', NEW.name,
        'recipient_role', 'client'
      ),
      v_first_pos,
      now() + v_first_delay * interval '1 hour',
      'active',
      now()
    ) ON CONFLICT (sequence_key, email, ref) DO NOTHING;
  END LOOP;

  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS trg_project_completed_lifecycle ON public.projects;
CREATE TRIGGER trg_project_completed_lifecycle
  AFTER UPDATE OF status ON public.projects
  FOR EACH ROW
  WHEN (NEW.status = 'completed' AND OLD.status IS DISTINCT FROM 'completed')
  EXECUTE FUNCTION public.enqueue_project_completed_lifecycle();

REVOKE ALL ON FUNCTION public.enqueue_project_completed_lifecycle() FROM PUBLIC, anon, authenticated;

NOTIFY pgrst, 'reload schema';
COMMIT;
