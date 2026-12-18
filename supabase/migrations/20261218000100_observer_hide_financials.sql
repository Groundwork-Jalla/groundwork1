-- Per-observer financial privacy toggle.
-- Allows a project owner / primary client / primary contractor to invite an Observer
-- (e.g. an external communications agency or family member) with financial figures
-- (budgets, costing, stage prices, and payment receipts) hidden, or toggle financial
-- visibility for an existing Observer at any time.
--
-- Primary clients (is_client = true), contractors, verifiers, and staff always retain
-- their normal access; hide_financials applies strictly to non-client Observers.
BEGIN;

ALTER TABLE public.project_viewers
  ADD COLUMN IF NOT EXISTS hide_financials boolean NOT NULL DEFAULT false;

-- Replace the 4-argument overload with a backwards-compatible 5-argument signature
-- (p_hide_financials defaults to false so existing 4-argument callers continue working).
DROP FUNCTION IF EXISTS public.invite_project_viewer(uuid, text, text, boolean);

CREATE OR REPLACE FUNCTION public.invite_project_viewer(
  p_project uuid,
  p_email text,
  p_relationship text DEFAULT NULL,
  p_is_client boolean DEFAULT false,
  p_hide_financials boolean DEFAULT false
) RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_owner uuid;
  v_email text := lower(btrim(coalesce(p_email, '')));
  v_existing public.project_viewers%ROWTYPE;
  v_token uuid;
  v_access jsonb;
  v_hide_financials boolean := CASE WHEN coalesce(p_is_client, false) THEN false ELSE coalesce(p_hide_financials, false) END;
BEGIN
  IF v_actor IS NULL THEN RAISE EXCEPTION 'not_signed_in'; END IF;
  SELECT user_id INTO v_owner FROM public.projects WHERE id = p_project FOR UPDATE;
  IF NOT FOUND OR NOT public.can_invite_project_people(p_project) THEN
    RAISE EXCEPTION 'not_permitted: only the primary client or primary contractor may invite people';
  END IF;
  PERFORM public.expire_project_invitation_links(p_project);
  IF length(v_email) > 320 OR v_email !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' THEN RAISE EXCEPTION 'invalid_email'; END IF;
  IF EXISTS(SELECT 1 FROM auth.users WHERE id = v_actor AND lower(btrim(email)) = v_email) THEN RAISE EXCEPTION 'self_invite'; END IF;

  SELECT * INTO v_existing
    FROM public.project_viewers
   WHERE project_id = p_project AND lower(email) = v_email AND revoked_at IS NULL
   FOR UPDATE;

  IF FOUND THEN
    IF coalesce(p_is_client, false) AND NOT v_existing.is_client THEN
      RAISE EXCEPTION 'role_change_requires_admin: ask Groundwork to change an existing participant role';
    END IF;
    IF v_existing.accepted_at IS NOT NULL THEN RAISE EXCEPTION 'already_member'; END IF;
    IF NOT v_existing.is_client AND v_existing.hide_financials IS DISTINCT FROM v_hide_financials THEN
      UPDATE public.project_viewers
         SET hide_financials = v_hide_financials
       WHERE id = v_existing.id;
    END IF;
    RETURN v_existing.token;
  END IF;

  IF coalesce(p_is_client, false) THEN
    v_access := public.project_team_access(p_project);
    IF NOT coalesce((v_access->>'can_invite_client')::boolean, false) THEN
      RAISE EXCEPTION 'not_permitted: this project already has its client';
    END IF;
  END IF;

  -- Primary people already have access; inviting them as observers is misleading.
  IF EXISTS(
    SELECT 1 FROM auth.users u
     WHERE lower(btrim(u.email)) = v_email AND (
       u.id = v_owner OR EXISTS(
         SELECT 1 FROM public.contractor_invites ci
          WHERE ci.project_id = p_project
            AND ci.contractor_user_id = u.id
            AND ci.status = 'accepted'
            AND ci.is_primary
       )
     )
  ) THEN
    RAISE EXCEPTION 'already_member: this person already has a primary role';
  END IF;

  INSERT INTO public.project_viewers(project_id, email, relationship, invited_by, is_client, hide_financials)
    VALUES(p_project, v_email, nullif(btrim(coalesce(p_relationship, '')), ''), v_actor, coalesce(p_is_client, false), v_hide_financials)
    RETURNING token INTO v_token;

  PERFORM public.log_activity(
    p_project,
    'project.viewer_invited',
    NULL,
    NULL,
    v_actor,
    jsonb_build_object(
      'email', v_email,
      'is_client', coalesce(p_is_client, false),
      'hide_financials', v_hide_financials
    )
  );
  RETURN v_token;
END $$;

REVOKE ALL ON FUNCTION public.invite_project_viewer(uuid, text, text, boolean, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.invite_project_viewer(uuid, text, text, boolean, boolean) TO authenticated;

-- Toggle financial visibility for an existing observer invitation or active observer.
CREATE OR REPLACE FUNCTION public.set_project_viewer_financials(
  p_viewer uuid,
  p_hide_financials boolean
) RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_actor uuid := auth.uid();
  v public.project_viewers%ROWTYPE;
  v_next boolean := coalesce(p_hide_financials, false);
BEGIN
  IF v_actor IS NULL THEN RAISE EXCEPTION 'not_signed_in'; END IF;

  SELECT * INTO v FROM public.project_viewers WHERE id = p_viewer AND revoked_at IS NULL;
  IF NOT FOUND THEN RAISE EXCEPTION 'not_found'; END IF;

  PERFORM 1 FROM public.projects WHERE id = v.project_id FOR UPDATE;
  IF NOT (public.can_invite_project_people(v.project_id) OR public.is_admin()) THEN
    RAISE EXCEPTION 'not_permitted: only the primary client or primary contractor may change observer permissions';
  END IF;

  IF v.is_client THEN
    RAISE EXCEPTION 'not_permitted: financial visibility can only be restricted for observers';
  END IF;

  UPDATE public.project_viewers
     SET hide_financials = v_next
   WHERE id = v.id;

  PERFORM public.log_activity(
    v.project_id,
    'project.viewer_financials_updated',
    'project_viewer',
    v.id,
    v_actor,
    jsonb_build_object('viewer_id', v.id, 'email', v.email, 'hide_financials', v_next)
  );

  RETURN v_next;
END $$;

REVOKE ALL ON FUNCTION public.set_project_viewer_financials(uuid, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_project_viewer_financials(uuid, boolean) TO authenticated;

-- Extend project_team_access with hide_financials for restricted observers.
CREATE OR REPLACE FUNCTION public.project_team_access(p_project uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_owner uuid;
  v_primary boolean;
  v_client boolean;
  v_owner_contractor boolean;
  v_named_client boolean;
  v_contractor boolean;
  v_pending boolean;
  v_role text;
  v_hide_financials boolean := false;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'not_signed_in'; END IF;
  SELECT user_id INTO v_owner FROM public.projects WHERE id = p_project;
  IF NOT FOUND OR NOT (public.is_admin() OR public.project_member(p_project)) THEN
    RAISE EXCEPTION 'not_permitted: this project is not available';
  END IF;
  v_primary := public.is_primary_project_contractor(p_project);
  v_client := public.is_project_client(p_project);
  SELECT EXISTS(SELECT 1 FROM public.contractor_invites WHERE project_id = p_project
    AND status = 'accepted' AND is_primary AND contractor_user_id = v_owner) INTO v_owner_contractor;
  SELECT EXISTS(SELECT 1 FROM public.project_viewers WHERE project_id = p_project AND is_client AND revoked_at IS NULL) INTO v_named_client;
  SELECT EXISTS(SELECT 1 FROM public.contractor_invites WHERE project_id = p_project AND status = 'accepted') INTO v_contractor;
  SELECT EXISTS(SELECT 1 FROM public.contractor_invites WHERE project_id = p_project AND status = 'pending') INTO v_pending;

  v_role := CASE
    WHEN v_primary THEN 'primary_contractor'
    WHEN v_client THEN 'primary_client'
    WHEN public.is_contractor_on(p_project, auth.uid()) THEN 'contractor'
    WHEN EXISTS(SELECT 1 FROM public.project_verifiers WHERE project_id = p_project AND user_id = auth.uid() AND status = 'active') THEN 'verifier'
    WHEN EXISTS(SELECT 1 FROM public.project_viewers WHERE project_id = p_project AND user_id = auth.uid() AND accepted_at IS NOT NULL AND revoked_at IS NULL) THEN 'observer'
    WHEN public.is_admin() THEN 'staff'
    ELSE NULL
  END;

  IF v_role = 'observer' AND NOT public.is_admin() THEN
    SELECT coalesce(pv.hide_financials, false)
      INTO v_hide_financials
      FROM public.project_viewers pv
     WHERE pv.project_id = p_project
       AND pv.user_id = auth.uid()
       AND pv.accepted_at IS NOT NULL
       AND pv.revoked_at IS NULL
       AND NOT pv.is_client
     ORDER BY pv.invited_at DESC
     LIMIT 1;
    v_hide_financials := coalesce(v_hide_financials, false);
  END IF;

  RETURN jsonb_build_object(
    'project_role', v_role,
    'hide_financials', v_hide_financials,
    'can_invite', v_primary OR v_client,
    'can_edit_boq', public.can_edit_project_boq(p_project),
    'assigned_contractor', public.is_contractor_on(p_project, auth.uid()),
    'primary_client', v_client AND NOT v_primary,
    'primary_contractor', v_primary,
    'can_invite_client', v_primary AND v_owner_contractor AND NOT v_named_client,
    'can_invite_contractor', v_client AND NOT v_primary AND NOT v_contractor AND NOT v_pending,
    'can_invite_additional_contractor', (v_primary OR v_client) AND EXISTS(SELECT 1 FROM public.contractor_invites WHERE project_id = p_project AND status = 'accepted' AND is_primary),
    'has_client_invitation', v_named_client,
    'has_contractor', v_contractor,
    'has_pending_contractor', v_pending,
    'has_primary_contractor', public.project_has_primary_contractor(p_project),
    'contractor_request_status', CASE WHEN v_client AND NOT v_primary THEN (
      SELECT status FROM public.support_tickets WHERE project_id = p_project AND request_topic = 'contractor_matching'
      ORDER BY created_at DESC, id DESC LIMIT 1) END,
    'can_change_roles', public.is_admin(),
    'needs_primary_review', v_contractor AND NOT EXISTS(SELECT 1 FROM public.contractor_invites
      WHERE project_id = p_project AND status = 'accepted' AND is_primary)
  );
END $$;

COMMIT;
