
ALTER TABLE public.tasks ADD COLUMN IF NOT EXISTS task_config jsonb NOT NULL DEFAULT '{}'::jsonb;
ALTER TABLE public.tasks DROP CONSTRAINT IF EXISTS tasks_verification_type_check;
ALTER TABLE public.tasks ADD CONSTRAINT tasks_verification_type_check CHECK (verification_type IN
  ('article','url','screenshot','photo','voice','gps','image_recognition','quiz','timed_quiz','tracking','feedback','survey',
   'instant','data','timer','ai_survey'));

-- AI verification records (written only by the server)
CREATE TABLE IF NOT EXISTS public.task_verifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  task_id uuid NOT NULL REFERENCES public.tasks(id) ON DELETE CASCADE,
  kind text NOT NULL,
  passed boolean NOT NULL DEFAULT false,
  details jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.task_verifications TO authenticated;
GRANT ALL ON public.task_verifications TO service_role;
ALTER TABLE public.task_verifications ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Users view own verifications" ON public.task_verifications FOR SELECT TO authenticated USING (auth.uid() = user_id OR public.is_admin(auth.uid()));
CREATE INDEX IF NOT EXISTS idx_task_verifications_lookup ON public.task_verifications(user_id, task_id, created_at DESC);

-- Survey bank
CREATE TABLE IF NOT EXISTS public.survey_bank (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title text NOT NULL,
  title_key text NOT NULL UNIQUE,
  description text,
  category text NOT NULL DEFAULT 'general',
  questions jsonb NOT NULL DEFAULT '[]'::jsonb,
  estimated_minutes integer NOT NULL DEFAULT 3,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL DEFAULT (now() + interval '7 days')
);
GRANT SELECT ON public.survey_bank TO authenticated;
GRANT ALL ON public.survey_bank TO service_role;
ALTER TABLE public.survey_bank ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Signed-in users read active surveys" ON public.survey_bank FOR SELECT TO authenticated USING ((is_active AND expires_at > now()) OR public.is_admin(auth.uid()));
CREATE POLICY "Admins manage surveys" ON public.survey_bank FOR ALL TO authenticated USING (public.is_admin(auth.uid())) WITH CHECK (public.is_admin(auth.uid()));

CREATE UNIQUE INDEX IF NOT EXISTS survey_responses_user_survey_uniq ON public.survey_responses(user_id, survey_id);

-- Allowed task types
CREATE OR REPLACE FUNCTION public.tg_tasks_normalize_verification()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF NEW.category IN ('survey','market_research','feedback','research') AND NEW.verification_type IN ('survey','ai_survey') THEN
    NEW.verification_type := 'survey';
  ELSIF NEW.verification_type IS NULL OR NEW.verification_type NOT IN
    ('article','url','screenshot','photo','voice','gps','image_recognition','quiz','timed_quiz','tracking','feedback') THEN
    NEW.verification_type := CASE
      WHEN NEW.verification_type = 'ai_survey' THEN 'quiz'
      WHEN NEW.verification_type = 'survey' THEN 'feedback'
      ELSE 'article' END;
  END IF;
  IF NEW.task_config IS NULL THEN NEW.task_config := '{}'::jsonb; END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS tasks_normalize_verification ON public.tasks;
CREATE TRIGGER tasks_normalize_verification BEFORE INSERT OR UPDATE OF verification_type, category ON public.tasks
FOR EACH ROW EXECUTE FUNCTION public.tg_tasks_normalize_verification();

-- Convert existing tasks
UPDATE public.tasks SET verification_type = 'tracking', task_config = jsonb_build_object('metric','videos_watched','target',2) WHERE verification_type='timer' AND category='video_ad';
UPDATE public.tasks SET verification_type = 'tracking', task_config = jsonb_build_object('metric','games_played','target',1) WHERE verification_type='timer' AND category='gaming';
UPDATE public.tasks SET verification_type = 'timed_quiz' WHERE verification_type='timer' AND category='challenge';
UPDATE public.tasks SET verification_type = 'screenshot' WHERE verification_type='timer' AND category='app_install';
UPDATE public.tasks SET verification_type = 'url' WHERE verification_type='timer' AND category IN ('shopping','digital');
UPDATE public.tasks SET verification_type = 'article' WHERE verification_type='timer';
UPDATE public.tasks SET verification_type = 'tracking', task_config = jsonb_build_object('metric','games_played','target',2) WHERE verification_type='data' AND category='challenge';
UPDATE public.tasks SET verification_type = 'gps' WHERE verification_type='data' AND category='quick';
UPDATE public.tasks SET verification_type = 'photo', task_config = jsonb_build_object('prompt', 'Snap a clear photo for: ' || title) WHERE verification_type='data' AND category='lifestyle';
UPDATE public.tasks SET verification_type = 'feedback' WHERE verification_type='data' AND category='shopping';
UPDATE public.tasks SET verification_type = 'article' WHERE verification_type='data';
UPDATE public.tasks SET verification_type = 'image_recognition', task_config = jsonb_build_object('item','a product with its price tag or brand name clearly visible') WHERE verification_type='screenshot' AND category='shopping';
UPDATE public.tasks SET verification_type = 'photo', task_config = jsonb_build_object('prompt', 'Snap a clear photo for: ' || title) WHERE verification_type='screenshot' AND category='lifestyle';
UPDATE public.tasks SET verification_type = 'voice' WHERE verification_type='screenshot' AND category IN ('quick','challenge');
UPDATE public.tasks SET verification_type = 'timed_quiz' WHERE verification_type='quiz' AND category='trivia';
UPDATE public.tasks SET verification_type = 'quiz' WHERE verification_type='ai_survey';
UPDATE public.tasks SET verification_type = 'quiz' WHERE verification_type='survey' AND category='learning';
UPDATE public.tasks SET verification_type = 'feedback' WHERE verification_type='survey' AND category NOT IN ('survey','market_research','feedback','research');
UPDATE public.tasks SET verification_type = 'article' WHERE verification_type='instant';
UPDATE public.tasks t SET verification_type = 'gps' FROM (
  SELECT id, row_number() OVER (ORDER BY id) rn FROM public.tasks WHERE verification_type='url' AND category='lifestyle'
) x WHERE t.id = x.id AND x.rn % 2 = 0;
UPDATE public.tasks t SET verification_type = CASE WHEN x.rn % 3 = 0 THEN 'voice' WHEN x.rn % 3 = 1 THEN 'photo' ELSE 'article' END FROM (
  SELECT id, row_number() OVER (ORDER BY id) rn FROM public.tasks WHERE verification_type='article' AND category='quick'
) x WHERE t.id = x.id;
UPDATE public.tasks t SET verification_type = 'timed_quiz' FROM (
  SELECT id, row_number() OVER (ORDER BY id) rn FROM public.tasks WHERE verification_type='article' AND category='challenge'
) x WHERE t.id = x.id AND x.rn % 2 = 0;

-- Secure task completion with per-type proof checks
CREATE OR REPLACE FUNCTION public.secure_complete_task(p_user_id uuid, p_task_id uuid, p_verification_data jsonb DEFAULT '{}'::jsonb)
 RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE
  v_task RECORD; v_existing RECORD; v_points_to_award INTEGER; v_activity_type TEXT; v_activity RECORD;
  v_today DATE := CURRENT_DATE; v_is_weekend BOOLEAN; v_has_campaign BOOLEAN; v_max_for_type INTEGER;
  v_current_count INTEGER; v_max_points INTEGER; v_current_points INTEGER;
  v_file text := p_verification_data->>'file_path';
  v_lat double precision; v_lng double precision; v_tlat double precision; v_tlng double precision; v_radius double precision; v_dist double precision;
  v_metric text; v_target int; v_have int;
BEGIN
  IF session_user NOT IN ('postgres','supabase_admin') AND coalesce(auth.role(),'') <> 'service_role' AND (auth.uid() IS NULL OR p_user_id IS DISTINCT FROM auth.uid()) THEN
    RAISE EXCEPTION 'Not authorised' USING ERRCODE = '42501';
  END IF;
  IF auth.uid() IS NULL OR auth.uid() <> p_user_id THEN
    RETURN jsonb_build_object('success', false, 'message', 'Unauthorized');
  END IF;

  SELECT * INTO v_task FROM tasks WHERE id = p_task_id AND is_active = true AND coalesce(approval_status,'approved') = 'approved';
  IF NOT FOUND THEN RETURN jsonb_build_object('success', false, 'message', 'Task not found or inactive'); END IF;

  SELECT * INTO v_existing FROM user_tasks WHERE user_id = p_user_id AND task_id = p_task_id;
  IF FOUND AND v_existing.status = 'completed' THEN
    RETURN jsonb_build_object('success', false, 'message', 'Task already completed', 'already_completed', true);
  END IF;

  v_is_weekend := EXTRACT(DOW FROM v_today) IN (0, 6);
  SELECT EXISTS (SELECT 1 FROM weekend_campaigns WHERE is_active = true AND v_today BETWEEN start_date AND end_date) INTO v_has_campaign;
  IF v_is_weekend AND NOT v_has_campaign THEN
    RETURN jsonb_build_object('success', false, 'message', 'Activities are paused on weekends. Come back Monday!');
  END IF;

  -- Proof checks per task type
  IF v_task.verification_type IN ('screenshot','photo','voice','image_recognition') THEN
    IF v_file IS NULL OR v_file NOT LIKE p_user_id::text || '/%' OR position('..' in v_file) > 0 THEN
      RETURN jsonb_build_object('success', false, 'message', 'Upload your own proof file first');
    END IF;
    IF NOT EXISTS (SELECT 1 FROM storage.objects WHERE bucket_id = 'task-proofs' AND name = v_file) THEN
      RETURN jsonb_build_object('success', false, 'message', 'Proof file not found');
    END IF;
  END IF;

  CASE v_task.verification_type
    WHEN 'url' THEN
      IF coalesce(p_verification_data->>'submitted_url','') !~* '^https?://[^ ]+\.[^ ]+' THEN
        RETURN jsonb_build_object('success', false, 'message', 'A valid link is required');
      END IF;
    WHEN 'image_recognition', 'feedback' THEN
      IF NOT EXISTS (SELECT 1 FROM task_verifications WHERE user_id = p_user_id AND task_id = p_task_id
                     AND kind = v_task.verification_type AND passed AND created_at > now() - interval '30 minutes') THEN
        RETURN jsonb_build_object('success', false, 'message', 'AI check not passed yet');
      END IF;
    WHEN 'gps' THEN
      BEGIN
        v_lat := (p_verification_data->>'lat')::double precision;
        v_lng := (p_verification_data->>'lng')::double precision;
      EXCEPTION WHEN others THEN v_lat := NULL; END;
      IF v_lat IS NULL OR v_lng IS NULL OR abs(v_lat) > 90 OR abs(v_lng) > 180 THEN
        RETURN jsonb_build_object('success', false, 'message', 'Location required');
      END IF;
      v_tlat := coalesce((v_task.task_config->>'lat')::double precision, -15.3875);
      v_tlng := coalesce((v_task.task_config->>'lng')::double precision, 28.3228);
      v_radius := coalesce((v_task.task_config->>'radius')::double precision, 50000);
      v_dist := 2 * 6371000 * asin(sqrt(power(sin(radians(v_lat - v_tlat)/2),2) + cos(radians(v_tlat))*cos(radians(v_lat))*power(sin(radians(v_lng - v_tlng)/2),2)));
      IF v_dist > v_radius THEN
        RETURN jsonb_build_object('success', false, 'message', 'You are outside the task area');
      END IF;
    WHEN 'tracking' THEN
      v_metric := coalesce(v_task.task_config->>'metric', 'videos_watched');
      v_target := greatest(coalesce((v_task.task_config->>'target')::int, 1), 1);
      SELECT CASE v_metric WHEN 'games_played' THEN coalesce(games_played,0)
                           WHEN 'surveys_completed' THEN coalesce(surveys_completed,0)
                           ELSE coalesce(videos_watched,0) END
        INTO v_have FROM daily_activity_limits WHERE user_id = p_user_id AND activity_date = v_today;
      IF coalesce(v_have,0) < v_target THEN
        RETURN jsonb_build_object('success', false, 'message', format('Progress %s/%s — keep going', coalesce(v_have,0), v_target));
      END IF;
    WHEN 'quiz', 'timed_quiz' THEN
      IF coalesce((p_verification_data->>'quiz_passed')::boolean, false) IS NOT TRUE THEN
        RETURN jsonb_build_object('success', false, 'message', 'Pass the quiz first');
      END IF;
    WHEN 'article' THEN
      IF coalesce((p_verification_data->>'article_passed')::boolean, false) IS NOT TRUE THEN
        RETURN jsonb_build_object('success', false, 'message', 'Read the article and answer the questions first');
      END IF;
    WHEN 'survey' THEN NULL;
    WHEN 'screenshot','photo','voice' THEN NULL;
    ELSE
      RETURN jsonb_build_object('success', false, 'message', 'Unsupported task type');
  END CASE;

  v_max_points := current_daily_cap();
  v_activity_type := CASE
    WHEN v_task.category IN ('partnership', 'ai', 'partnered') OR v_task.business_campaign_id IS NOT NULL THEN 'partnered_task'
    WHEN v_task.category IN ('survey', 'market_research', 'feedback') THEN 'survey'
    ELSE 'regular_task' END;
  v_points_to_award := CASE v_activity_type WHEN 'partnered_task' THEN 75 WHEN 'survey' THEN 15
    ELSE LEAST(COALESCE(v_task.points_reward, 13), 13) END;

  INSERT INTO daily_activity_limits (user_id, activity_date) VALUES (p_user_id, v_today) ON CONFLICT (user_id, activity_date) DO NOTHING;
  SELECT * INTO v_activity FROM daily_activity_limits WHERE user_id = p_user_id AND activity_date = v_today FOR UPDATE;
  v_current_points := COALESCE(v_activity.total_points_earned, 0);
  IF v_current_points + v_points_to_award > v_max_points THEN
    RETURN jsonb_build_object('success', false, 'message', format('Daily earning limit reached (%s pts). Come back tomorrow!', v_max_points));
  END IF;

  CASE v_activity_type
    WHEN 'partnered_task' THEN v_max_for_type := 1; v_current_count := COALESCE(v_activity.ai_tasks_completed, 0);
    WHEN 'survey' THEN v_max_for_type := 3; v_current_count := COALESCE(v_activity.surveys_completed, 0);
    ELSE v_max_for_type := 2; v_current_count := COALESCE(v_activity.regular_tasks_completed, 0);
  END CASE;
  IF v_current_count >= v_max_for_type THEN
    RETURN jsonb_build_object('success', false, 'message', 'Daily limit reached for this activity type');
  END IF;

  INSERT INTO user_tasks (user_id, task_id, status, completed_at, verification_data, points_earned, proof_url)
  VALUES (p_user_id, p_task_id, 'completed', now(), p_verification_data, v_points_to_award, v_file)
  ON CONFLICT (user_id, task_id)
  DO UPDATE SET status = 'completed', completed_at = now(), verification_data = p_verification_data, points_earned = v_points_to_award, proof_url = v_file;

  UPDATE wallets SET available_points = available_points + v_points_to_award WHERE user_id = p_user_id;
  UPDATE users SET total_points = total_points + v_points_to_award WHERE id = p_user_id;
  INSERT INTO transactions (user_id, type, points_amount, description, status)
  VALUES (p_user_id, 'task_completion', v_points_to_award, 'Completed task: ' || v_task.title, 'completed');
  PERFORM increment_daily_activity(p_user_id, v_activity_type, v_points_to_award);

  RETURN jsonb_build_object('success', true, 'message', 'Task completed!', 'points_awarded', v_points_to_award);
END;
$function$;

-- Surveys: only real bank surveys, once per user
CREATE OR REPLACE FUNCTION public.award_survey_points(p_user_id uuid, p_points integer, p_survey_title text, p_survey_id text DEFAULT NULL::text, p_questions jsonb DEFAULT '[]'::jsonb, p_responses jsonb DEFAULT '[]'::jsonb, p_completion_time integer DEFAULT NULL::integer)
 RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE
  v_surveys_today integer; v_points_today integer; v_cap integer := current_daily_cap();
  v_points integer := 15; v_user_email text; v_user_name text; v_survey RECORD; v_answered int;
BEGIN
  IF auth.uid() IS NULL OR p_user_id IS DISTINCT FROM auth.uid() THEN
    RAISE EXCEPTION 'Not authorised' USING ERRCODE = '42501';
  END IF;
  IF EXTRACT(DOW FROM CURRENT_DATE) IN (0,6) AND NOT EXISTS (SELECT 1 FROM weekend_campaigns WHERE is_active AND CURRENT_DATE BETWEEN start_date AND end_date) THEN
    RETURN jsonb_build_object('success', false, 'message', 'Surveys are paused on weekends. Come back Monday!', 'points_awarded', 0);
  END IF;
  BEGIN
    SELECT * INTO v_survey FROM survey_bank WHERE id = p_survey_id::uuid AND is_active AND expires_at > now();
  EXCEPTION WHEN others THEN v_survey := NULL; END;
  IF v_survey.id IS NULL THEN
    RETURN jsonb_build_object('success', false, 'message', 'This survey is no longer available', 'points_awarded', 0);
  END IF;
  IF EXISTS (SELECT 1 FROM survey_responses WHERE user_id = p_user_id AND (survey_id = p_survey_id OR lower(survey_title) = lower(v_survey.title))) THEN
    RETURN jsonb_build_object('success', false, 'message', 'You already answered this survey', 'points_awarded', 0);
  END IF;
  SELECT count(*) INTO v_answered FROM jsonb_array_elements(coalesce(p_responses,'[]'::jsonb)) r WHERE length(trim(coalesce(r->>'answer',''))) > 0;
  IF v_answered < greatest(jsonb_array_length(v_survey.questions) - 1, 1) THEN
    RETURN jsonb_build_object('success', false, 'message', 'Please answer the questions first', 'points_awarded', 0);
  END IF;

  INSERT INTO daily_activity_limits (user_id, activity_date) VALUES (p_user_id, CURRENT_DATE) ON CONFLICT (user_id, activity_date) DO NOTHING;
  SELECT COALESCE(surveys_completed, 0), COALESCE(total_points_earned, 0) INTO v_surveys_today, v_points_today
  FROM daily_activity_limits WHERE user_id = p_user_id AND activity_date = CURRENT_DATE FOR UPDATE;
  IF v_surveys_today >= 3 THEN
    RETURN jsonb_build_object('success', false, 'message', 'Daily survey limit reached (3/3)', 'points_awarded', 0);
  END IF;
  IF v_points_today + v_points > v_cap THEN
    RETURN jsonb_build_object('success', false, 'message', format('Daily earning cap reached (%s pts). Come back tomorrow!', v_cap), 'points_awarded', 0);
  END IF;

  SELECT email, full_name INTO v_user_email, v_user_name FROM users WHERE id = p_user_id;
  UPDATE wallets SET available_points = available_points + v_points WHERE user_id = p_user_id;
  UPDATE users SET total_points = total_points + v_points WHERE id = p_user_id;
  INSERT INTO transactions (user_id, type, points_amount, description, status)
  VALUES (p_user_id, 'survey_completion', v_points, 'Completed survey: ' || v_survey.title, 'completed');
  INSERT INTO survey_responses (user_id, survey_id, survey_title, questions, responses, points_awarded, completion_time_seconds, user_email, user_name)
  VALUES (p_user_id, v_survey.id::text, v_survey.title, v_survey.questions, p_responses, v_points, least(greatest(coalesce(p_completion_time,0),0), 86400), v_user_email, v_user_name);
  UPDATE daily_activity_limits SET surveys_completed = COALESCE(surveys_completed, 0) + 1,
    total_points_earned = COALESCE(total_points_earned, 0) + v_points, updated_at = now()
  WHERE user_id = p_user_id AND activity_date = CURRENT_DATE;
  RETURN jsonb_build_object('success', true, 'points_awarded', v_points, 'message', 'Survey completed successfully');
END;
$function$;
REVOKE EXECUTE ON FUNCTION public.award_survey_points(uuid,integer,text,text,jsonb,jsonb,integer) FROM anon, public;
GRANT EXECUTE ON FUNCTION public.award_survey_points(uuid,integer,text,text,jsonb,jsonb,integer) TO authenticated;
REVOKE EXECUTE ON FUNCTION public.secure_complete_task(uuid,uuid,jsonb) FROM anon, public;
GRANT EXECUTE ON FUNCTION public.secure_complete_task(uuid,uuid,jsonb) TO authenticated;
