-- Notify Admin/Ops (and the inviting contractor/owner) whenever a homeowner
-- or observer accepts a project invitation (`project_viewers.accepted_at`).
--
-- Triggered at the database layer so every acceptance path (web /share/:token,
-- mobile app deep link, OAuth callback, or RPC) produces an instant in-app
-- bell notification routed directly to `/admin/projects/:id?tab=team` for staff
-- and `/work/projects/:id?tab=people` for contractors.
BEGIN;

CREATE OR REPLACE FUNCTION public.notify_on_project_viewer_accepted()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_project_name text;
  v_viewer_name  text;
  v_inviter_name text;
  v_is_client    boolean := coalesce(NEW.is_client, false);
  v_type         text;
  v_title_key    text;
  v_body_key     text;
  v_title        text;
  v_body         text;
  v_params       jsonb;
  v_data         jsonb;
  v_recipient    RECORD;
BEGIN
  IF NEW.accepted_at IS NULL OR NEW.revoked_at IS NOT NULL THEN
    RETURN NEW;
  END IF;
  IF TG_OP = 'UPDATE' AND OLD.accepted_at IS NOT NULL THEN
    RETURN NEW;
  END IF;

  SELECT coalesce(NULLIF(btrim(p.name), ''), 'Project')
    INTO v_project_name
  FROM public.projects p
  WHERE p.id = NEW.project_id;

  v_viewer_name := coalesce(
    (SELECT NULLIF(btrim(pr.full_name), '') FROM public.profiles pr WHERE pr.id = NEW.user_id),
    NULLIF(btrim(NEW.email), ''),
    CASE WHEN v_is_client THEN 'A homeowner' ELSE 'A viewer' END
  );

  IF NEW.invited_by IS NOT NULL THEN
    SELECT NULLIF(btrim(pr.full_name), '')
      INTO v_inviter_name
    FROM public.profiles pr
    WHERE pr.id = NEW.invited_by;
  END IF;

  v_type      := CASE WHEN v_is_client THEN 'client_invitation_accepted' ELSE 'viewer_invitation_accepted' END;
  v_title_key := CASE WHEN v_is_client THEN 'notifications.item.clientInviteAccepted' ELSE 'notifications.item.viewerInviteAccepted' END;
  v_body_key  := CASE WHEN v_is_client THEN 'notifications.item.clientInviteAcceptedBody' ELSE 'notifications.item.viewerInviteAcceptedBody' END;

  v_title := CASE
    WHEN v_is_client THEN 'Client joined · ' || left(v_project_name, 60)
    ELSE 'Observer joined · ' || left(v_project_name, 60)
  END;

  v_body := CASE
    WHEN v_is_client THEN
      v_viewer_name || ' accepted the project invitation for "' || v_project_name || '"' ||
      CASE WHEN v_inviter_name IS NOT NULL THEN ' (invited by ' || v_inviter_name || ').' ELSE '.' END
    ELSE
      v_viewer_name || ' accepted the viewer link to follow "' || v_project_name || '".'
  END;

  v_params := jsonb_build_object(
    'name', v_viewer_name,
    'project', v_project_name
  );

  v_data := jsonb_strip_nulls(jsonb_build_object(
    'project_id', NEW.project_id,
    'project_tab', 'team',
    'project_event', v_type,
    'viewer_id', NEW.id,
    'viewer_user_id', NEW.user_id,
    'viewer_email', NEW.email,
    'is_client', v_is_client
  ));

  FOR v_recipient IN
    SELECT DISTINCT recipient_id AS user_id
    FROM (
      SELECT ur.user_id AS recipient_id
      FROM public.user_roles ur
      WHERE ur.role IN ('admin', 'ops')
      UNION
      SELECT NEW.invited_by AS recipient_id
      WHERE NEW.invited_by IS NOT NULL
    ) recipients
    WHERE recipient_id IS NOT NULL
      AND (NEW.user_id IS NULL OR recipient_id <> NEW.user_id)
  LOOP
    BEGIN
      INSERT INTO public.notifications (
        user_id,
        project_id,
        type,
        title,
        body,
        data,
        title_key,
        body_key,
        params,
        event_key
      )
      VALUES (
        v_recipient.user_id,
        NEW.project_id,
        v_type,
        v_title,
        v_body,
        v_data,
        v_title_key,
        v_body_key,
        v_params,
        'viewer_accepted:' || NEW.id::text || ':' || v_recipient.user_id::text
      )
      ON CONFLICT DO NOTHING;
    EXCEPTION WHEN OTHERS THEN
      RAISE WARNING 'viewer_accepted bell failed for viewer % user %: %', NEW.id, v_recipient.user_id, SQLERRM;
    END;
  END LOOP;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_notify_project_viewer_accepted ON public.project_viewers;
CREATE TRIGGER trg_notify_project_viewer_accepted
  AFTER INSERT OR UPDATE OF accepted_at
  ON public.project_viewers
  FOR EACH ROW
  EXECUTE FUNCTION public.notify_on_project_viewer_accepted();

NOTIFY pgrst, 'reload schema';
COMMIT;
