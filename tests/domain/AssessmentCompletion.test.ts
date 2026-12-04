import { describe, expect, it } from 'vitest';
import { EligibilityService } from '../../src/domain/services/EligibilityService';
import { AcademicProgress } from '../../src/domain/entities/AcademicProgress';
const ids = ['exam1', 'exam2', 'exam3', 'exam4', 'exam5'];
const requirements = { minProgressPercent: 100, requireCompletedStatus: true, requiredAssessments: { unitIds: ids, minScorePercent: 66.67 } };
function progress(assessments: { unitId: string; completed: boolean; score: number | null }[]) {
  return AcademicProgress.create({ id: 'p', studentId: 's', courseConfigId: 'c', learnWorldsCourseId: 'lw', progressRate: 15, status: 'in_progress', completedUnits: 6, totalUnits: 39, assessments });
}
const service = new EligibilityService();
const passed = ids.map(unitId => ({ unitId, completed: true, score: 100 as number | null }));
describe('Assessment completion policy', () => {
  it('accepts all five passed exams at 15% overall progress', () => {
    expect(service.evaluateCompletion(progress(passed), requirements).eligible).toBe(true);
  });
  it.each(['missing', 'failed', 'ungraded', 'incomplete'])('blocks an %s assessment', kind => {
    const evidence = passed.map(a => ({ ...a }));
    if (kind === 'missing') evidence.pop();
    if (kind === 'failed') evidence[0].score = 66.66;
    if (kind === 'ungraded') evidence[0].score = null;
    if (kind === 'incomplete') evidence[0].completed = false;
    expect(service.evaluateCompletion(progress(evidence), requirements).eligible).toBe(false);
  });
  it('accepts the exact confirmed passing score', () => {
    expect(service.evaluateCompletion(progress(passed.map(a => ({ ...a, score: 66.67 }))), requirements).eligible).toBe(true);
  });
  it('retains original progress requirements for other courses', () => {
    expect(service.evaluateCompletion(progress(passed), { minProgressPercent: 100, requireCompletedStatus: true }).eligible).toBe(false);
  });
});
