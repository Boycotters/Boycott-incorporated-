ALTER TABLE public.survey_bank ADD COLUMN IF NOT EXISTS task_id uuid REFERENCES public.tasks(id) ON DELETE SET NULL;
CREATE UNIQUE INDEX IF NOT EXISTS survey_bank_task_idx ON public.survey_bank(task_id) WHERE task_id IS NOT NULL;
CREATE OR REPLACE FUNCTION public.guard_survey_task_completion() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
 IF NEW.status='completed' AND EXISTS(SELECT 1 FROM tasks WHERE id=NEW.task_id AND verification_type='survey') THEN
  RAISE EXCEPTION 'Complete this survey in the survey tab';
 END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.guard_survey_task_completion() FROM public,anon,authenticated;
CREATE TRIGGER guard_survey_task_completion BEFORE INSERT OR UPDATE OF status ON public.user_tasks FOR EACH ROW EXECUTE FUNCTION public.guard_survey_task_completion();