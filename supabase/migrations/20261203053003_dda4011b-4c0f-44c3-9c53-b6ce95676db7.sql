CREATE INDEX IF NOT EXISTS task_verifications_task_id_idx ON public.task_verifications(task_id);
DROP POLICY IF EXISTS "Admins manage surveys" ON public.survey_bank;
CREATE TABLE public.task_challenges (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid NOT NULL, task_id uuid NOT NULL REFERENCES public.tasks(id) ON DELETE CASCADE,
 content jsonb NOT NULL, answer_key jsonb NOT NULL, required_seconds integer NOT NULL DEFAULT 0, time_limit_seconds integer,
 attempts integer NOT NULL DEFAULT 0, created_at timestamptz NOT NULL DEFAULT now(), expires_at timestamptz NOT NULL DEFAULT now()+interval '30 minutes'
);
GRANT ALL ON public.task_challenges TO service_role;
ALTER TABLE public.task_challenges ENABLE ROW LEVEL SECURITY;
CREATE INDEX task_challenges_task_idx ON public.task_challenges(task_id);
CREATE INDEX task_challenges_user_idx ON public.task_challenges(user_id,task_id);
CREATE TABLE public.ai_refresh_state (key text PRIMARY KEY, claimed_at timestamptz NOT NULL DEFAULT now());
GRANT ALL ON public.ai_refresh_state TO service_role;
ALTER TABLE public.ai_refresh_state ENABLE ROW LEVEL SECURITY;
CREATE OR REPLACE FUNCTION public.claim_survey_refresh(p jsonb DEFAULT '{}'::jsonb) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE n int; BEGIN
 INSERT INTO ai_refresh_state(key,claimed_at) VALUES ('survey_bank',now()) ON CONFLICT(key) DO UPDATE SET claimed_at=now() WHERE ai_refresh_state.claimed_at < now()-interval '3 hours';
 GET DIAGNOSTICS n=ROW_COUNT; RETURN n>0;
END $$;
REVOKE ALL ON FUNCTION public.claim_survey_refresh(jsonb) FROM public,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.claim_survey_refresh(jsonb) TO service_role;

-- Prevent forged completion data, direct table writes and concurrent duplicate rewards.
CREATE OR REPLACE FUNCTION public.guard_task_completion() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE t tasks%ROWTYPE; v task_verifications%ROWTYPE; BEGIN
 IF NEW.status <> 'completed' THEN RETURN NEW; END IF;
 IF TG_OP='UPDATE' AND OLD.status='completed' THEN RAISE EXCEPTION 'Task already completed'; END IF;
 IF auth.uid() IS NULL OR NEW.user_id IS DISTINCT FROM auth.uid() THEN RAISE EXCEPTION 'Not authorised'; END IF;
 SELECT * INTO t FROM tasks WHERE id=NEW.task_id;
 IF t.verification_type IN ('article','quiz','timed_quiz','image_recognition','feedback') THEN
  SELECT * INTO v FROM task_verifications WHERE user_id=NEW.user_id AND task_id=NEW.task_id AND kind=t.verification_type AND passed AND created_at>now()-interval '30 minutes' ORDER BY created_at DESC LIMIT 1;
  IF NOT FOUND THEN RAISE EXCEPTION 'Server verification required'; END IF;
  IF t.verification_type='image_recognition' AND (v.details->>'filePath') IS DISTINCT FROM (NEW.verification_data->>'file_path') THEN RAISE EXCEPTION 'Photo does not match the verified file'; END IF;
 END IF;
 RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS guard_task_completion ON public.user_tasks;
CREATE TRIGGER guard_task_completion BEFORE INSERT OR UPDATE OF status ON public.user_tasks FOR EACH ROW EXECUTE FUNCTION public.guard_task_completion();
REVOKE INSERT,UPDATE,DELETE ON public.user_tasks FROM anon,authenticated;
REVOKE INSERT,UPDATE,DELETE ON public.survey_responses FROM anon,authenticated;

CREATE OR REPLACE FUNCTION public.guard_survey_answers() RETURNS trigger LANGUAGE plpgsql SET search_path=public AS $$
DECLARE q jsonb; a jsonb; qs jsonb; BEGIN
 SELECT questions INTO qs FROM survey_bank WHERE id::text=NEW.survey_id;
 IF qs IS NULL THEN RAISE EXCEPTION 'Survey not found'; END IF;
 IF jsonb_typeof(NEW.responses)<>'array' OR jsonb_array_length(NEW.responses)>jsonb_array_length(qs) THEN RAISE EXCEPTION 'Invalid survey answers'; END IF;
 FOR q IN SELECT * FROM jsonb_array_elements(qs) LOOP
  SELECT r INTO a FROM jsonb_array_elements(NEW.responses) r WHERE r->>'question_id'=q->>'id' LIMIT 1;
  IF a IS NULL OR length(trim(coalesce(a->>'answer','')))=0 OR length(a->>'answer')>3000 THEN RAISE EXCEPTION 'Answer each survey question'; END IF;
  IF q->>'type'='multiple_choice' AND NOT (q->'options' ? (a->>'answer')) THEN RAISE EXCEPTION 'Choose a valid survey option'; END IF;
  IF q->>'type'='scale' AND a->>'answer' NOT IN ('1','2','3','4','5') THEN RAISE EXCEPTION 'Choose a rating from 1 to 5'; END IF;
 END LOOP;
 RETURN NEW;
END $$;
CREATE TRIGGER guard_survey_answers BEFORE INSERT ON public.survey_responses FOR EACH ROW EXECUTE FUNCTION public.guard_survey_answers();

-- A varied starter bank, not re-generated on every page view.
INSERT INTO public.survey_bank(title,title_key,description,category,questions,estimated_minutes,expires_at)
SELECT title,lower(title),'Share your experience with '||topic||' in Zambia.',category,
 jsonb_build_array(
  jsonb_build_object('id','q1','question','How often do you use or buy '||topic||'?','type','multiple_choice','options',jsonb_build_array('Daily','Weekly','Monthly','Rarely or never'),'required',true),
  jsonb_build_object('id','q2','question','What matters most when choosing '||topic||'?','type','multiple_choice','options',jsonb_build_array('Price','Quality','Convenience','Recommendations'),'required',true),
  jsonb_build_object('id','q3','question','How satisfied are you with the options available near you?','type','scale','required',true),
  jsonb_build_object('id','q4','question','Where do you usually hear about better options?','type','multiple_choice','options',jsonb_build_array('Friends or family','Social media','Local shops','Online search'),'required',true),
  jsonb_build_object('id','q5','question','What one improvement would make '||topic||' better for you?','type','text','required',true)
 ),3, now()+interval '30 days'
FROM (VALUES
 ('Your mobile money experience','mobile money','finance'),('Grocery shopping in your neighbourhood','groceries','shopping'),
 ('Getting around town','local transport','lifestyle'),('What is on your playlist?','music services','entertainment'),
 ('Learning beyond the classroom','learning resources','education'),('Side hustle essentials','small-business services','business'),
 ('Your next phone','mobile phones','technology'),('Internet that works for you','internet bundles','technology'),
 ('Keeping fit in Zambia','fitness services','health'),('From farm to market','fresh produce','food'),
 ('Your everyday wardrobe','clothing','fashion'),('Saving for tomorrow','savings services','finance'),
 ('Match day habits','sports entertainment','sport'),('Power for everyday life','electricity services','home'),
 ('Social media and your day','social platforms','technology'),('Your favourite takeaway','takeaway meals','food'),
 ('Local cafés and lunch spots','local restaurants','food'),('Airtime buying habits','airtime','technology'),
 ('Weekend plans near you','local events','entertainment'),('Choosing household essentials','household products','shopping'),
 ('Beauty and personal care choices','personal care products','lifestyle'),('Your gaming experience','mobile games','gaming'),
 ('Making payments in shops','shop payment methods','finance'),('Getting parcels delivered','delivery services','services')
) s(title,topic,category) ON CONFLICT(title_key) DO NOTHING;