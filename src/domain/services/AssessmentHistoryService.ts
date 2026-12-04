import { LwAssessment, LwAssessmentAttempt } from '../ports/ILearnWorldsClient';

/** Scores never regress after a retake; completion is when the last requirement first passed. */
export function summarizeAssessmentAttempts(
  attempts: LwAssessmentAttempt[], unitIds: string[], minScore: number,
): Map<string, LwAssessment[]> {
  const users = new Map<string, Map<string, LwAssessment>>();
  for (const attempt of attempts) {
    if (!unitIds.includes(attempt.unitId) || attempt.grade === null || !Number.isFinite(attempt.grade)) continue;
    if (!users.has(attempt.userId)) users.set(attempt.userId, new Map());
    const exams = users.get(attempt.userId)!;
    const exam = exams.get(attempt.unitId) ?? { unitId: attempt.unitId, completed: false, score: null };
    exam.score = Math.max(exam.score ?? 0, attempt.grade);
    exam.completed = exam.score >= minScore;
    if (attempt.grade >= minScore && attempt.submittedAt && Number.isFinite(Date.parse(attempt.submittedAt))) {
      if (!exam.firstPassedAt || Date.parse(attempt.submittedAt) < Date.parse(exam.firstPassedAt)) {
        exam.firstPassedAt = attempt.submittedAt;
      }
    }
    exams.set(attempt.unitId, exam);
  }
  return new Map([...users].map(([user, exams]) => [user, [...exams.values()]]));
}

export function assessmentCompletionDate(assessments: LwAssessment[], unitIds: string[], minScore: number): Date | null {
  if (!unitIds.length) return null;
  const exams = unitIds.map(id => assessments.find(a => a.unitId === id));
  if (exams.some(a => !a?.completed || a.score === null || !Number.isFinite(a.score) || a.score < minScore || !a.firstPassedAt || !Number.isFinite(Date.parse(a.firstPassedAt)))) return null;
  return new Date(Math.max(...exams.map(a => Date.parse(a!.firstPassedAt!))));
}
