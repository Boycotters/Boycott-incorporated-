/** Stable identities, not timestamps, determine whether a survey has been answered. */
export function availableSurveys<T extends { id: string; title: string }>(surveys: readonly T[], answers: readonly { survey_id: string; survey_title: string }[]): T[] {
  const ids = new Set(answers.map(a => a.survey_id));
  const titles = new Set(answers.map(a => a.survey_title.trim().toLowerCase()));
  return surveys.filter(s => !ids.has(s.id) && !titles.has(s.title.trim().toLowerCase()));
}
