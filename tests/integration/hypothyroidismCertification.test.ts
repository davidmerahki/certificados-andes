import { describe, expect, it, vi } from 'vitest';
import { createTestRepos } from '../helpers/InMemoryRepositories';
import { CourseConfig } from '../../src/domain/entities/CourseConfig';
import { createContainer } from '../../src/infrastructure/di/container';
import { summarizeAssessmentAttempts, assessmentCompletionDate } from '../../src/domain/services/AssessmentHistoryService';
import { AcademicProgress } from '../../src/domain/entities/AcademicProgress';
import { completionMonthYear } from '../../src/domain/services/CertificatePresentationService';

const units = Array.from({ length: 8 }, (_, i) => 'exam-' + (i + 1));
async function setup(email = 'student@example.test', passed = 8) {
  const d = createTestRepos();
  const course = CourseConfig.create({ id: 'hypo', learnWorldsCourseId: 'lw-hypo', name: 'Hipotiroidismo 360°', pokTemplateId: 'hypo-template',
    completionRequirements: { minProgressPercent: 100, requireCompletedStatus: true, requiredAssessments: { unitIds: units, minScorePercent: 67, useBestAttempt: true } },
    eligibilityRules: { requireEmail: true, requireFullName: true, excludeTags: [], includeOnlyTags: [], excludedEmails: ['mariagmej@gmail.com', 'gabrielsabtiago716@gmail.com'], excludedEmailDomains: ['merahki.ai'] },
    deliveryConfig: { sendEmail: true, tags: [], nameFormat: 'title_case', completionDateField: 'date-field', testRecipientEmail: 'ruth@merahki.ai', pokPageId: 'merck-page' },
  }); course.activate(); await d.courses.save(course);
  d.learnWorlds.courseUsers.set('lw-hypo', [{ id: 'user', email, firstName: 'maría josé', lastName: 'pérez-gómez' }]);
  d.learnWorlds.progressByUser.set('user', [{ userId: 'user', courseId: 'lw-hypo', progressRate: 100, status: 'completed', completedUnits: 43, totalUnits: 43 }]);
  d.learnWorlds.assessmentAttempts = units.slice(0, passed).map((unitId, i) => ({ userId: 'user', unitId, grade: 67, submittedAt: i === 7 ? '2027-01-01T04:30:00.000Z' : '2026-12-01T12:00:00.000Z' }));
  // A later failed attempt must neither erase a previous pass nor change its date.
  d.learnWorlds.assessmentAttempts.push({ userId: 'user', unitId: units[0], grade: 33, submittedAt: '2027-02-01T12:00:00.000Z' });
  d.pok.templates.set('hypo-template', { id: 'hypo-template', name: 'Hipotiroidismo', fields: [{ id: 'full-name', label: 'Nombre completo', required: true }, { id: 'date-field', label: 'Fecha', required: true }] });
  const c = createContainer({ ...d });
  return { d, c, course };
}
describe('Hipotiroidismo rules', () => {
  it('holds a suspicious name, queues review and emits once after correction on the next synchronization', async () => {
    const { d, course } = await setup();
    course.updateConfiguration({ eligibilityRules: { ...course.eligibilityRules, requireValidCertificateName: true } });
    await d.courses.save(course);
    const reviews = { flag: vi.fn().mockResolvedValue(undefined), resolve: vi.fn().mockResolvedValue(undefined) };
    const c = createContainer({ ...d, nameReviews: reviews });
    d.learnWorlds.courseUsers.set('lw-hypo', [{ id: 'user', email: 'student@example.test', firstName: 'marthamariazavaleta', lastName: 'Tulumba' }]);
    await c.useCases.runSynchronization.execute({ simulation: false, syncStudents: false });
    expect(d.pok.emissions).toHaveLength(0);
    expect(reviews.flag).toHaveBeenCalledTimes(1);
    const student = await d.students.findByLearnWorldsUserId('user');
    await expect(c.useCases.emitCredential.execute({ studentId: student!.id, courseConfigId: course.id })).rejects.toThrow('12 letras');
    d.learnWorlds.courseUsers.set('lw-hypo', [{ id: 'user', email: 'student@example.test', firstName: 'MarthaMaria', lastName: 'Zavaleta Tulumba' }]);
    await c.useCases.runSynchronization.execute({ simulation: false, syncStudents: false });
    expect(reviews.resolve).toHaveBeenCalledWith(course.id, student!.id);
    expect(d.pok.emissions).toHaveLength(1);
    expect(d.pok.emissions[0].receiver.firstName).toBe('Martha Maria');
    await c.useCases.runSynchronization.execute({ simulation: false, syncStudents: false });
    expect(d.pok.emissions).toHaveLength(1);
  });
  it('does not queue excluded team members for name correction', async () => {
    const { d, course } = await setup('ruth@merahki.ai');
    course.updateConfiguration({ eligibilityRules: { ...course.eligibilityRules, requireValidCertificateName: true } });
    await d.courses.save(course);
    const reviews = { flag: vi.fn(), resolve: vi.fn() };
    const c = createContainer({ ...d, nameReviews: reviews });
    await c.useCases.runSynchronization.execute({ simulation: false, syncStudents: false });
    expect(reviews.flag).not.toHaveBeenCalled();
    expect(d.pok.emissions).toHaveLength(0);
  });
  it('uses the best attempt, sends the complete title-cased name and actual completion month in Colombia, and emits once', async () => {
    const { d, c } = await setup();
    const result = await c.useCases.runSynchronization.execute({ simulation: false, syncStudents: false });
    expect(result.totalEmitted).toBe(1);
    expect(d.pok.emissions[0].receiver).toEqual({ email: 'student@example.test', firstName: 'María José', lastName: 'Pérez-Gómez' });
    expect(d.pok.emissions[0].customParameters).toEqual({ 'full-name': 'María José Pérez-Gómez', 'date-field': 'diciembre de 2026' });
    expect(d.pok.emissions[0].credential.emissionDate).toBe('2026-12-31T12:00:00.000Z');
    expect(d.pok.emissions[0].pageId).toBe('merck-page');
    await c.useCases.runSynchronization.execute({ simulation: false, syncStudents: false });
    expect(d.pok.emissions).toHaveLength(1);
    const student = await d.students.findByLearnWorldsUserId('user');
    await expect(c.useCases.emitCredential.execute({ studentId: student!.id, courseConfigId: 'hypo', certificationCycle: 'another-cycle' })).rejects.toThrow('already issued');
  });
  it('blocks 7 passed exams even when progress is 100%', async () => {
    const { d, c } = await setup('student@example.test', 7);
    await c.useCases.runSynchronization.execute({ simulation: false, syncStudents: false });
    expect(d.pok.emissions).toHaveLength(0);
  });
  it.each(['ruth@merahki.ai', 'person@merahki.ai', 'mariagmej@gmail.com', 'gabrielsabtiago716@gmail.com'])('excludes %s, including direct manual production emission', async email => {
    const { d, c } = await setup(email);
    await c.useCases.runSynchronization.execute({ simulation: false, syncStudents: false });
    expect(d.pok.emissions).toHaveLength(0);
    const student = await d.students.findByLearnWorldsUserId('user');
    await expect(c.useCases.emitCredential.execute({ studentId: student!.id, courseConfigId: 'hypo' })).rejects.toThrow('excluded');
  });
  it('does not treat a different email domain as excluded', async () => {
    const { c } = await setup('person@othermerahki.ai');
    expect((await c.useCases.runSynchronization.execute({ simulation: false, syncStudents: false })).totalEmitted).toBe(1);
  });
  it('allows only the explicitly configured recipient to use the admin visual test', async () => {
    const { d, c } = await setup('ruth@merahki.ai');
    await c.useCases.runSynchronization.execute({ simulation: false, syncStudents: false });
    const student = await d.students.findByLearnWorldsUserId('user');
    await c.useCases.emitCredential.execute({ studentId: student!.id, courseConfigId: 'hypo', testEmission: true });
    expect(d.pok.emissions).toHaveLength(1);
  });
  it('allows the requested sample date only for the configured internal recipient without modifying academic evidence', async () => {
    const { d, c } = await setup('ruth@merahki.ai', 5);
    await c.useCases.runSynchronization.execute({ simulation: false, syncStudents: false });
    const student = await d.students.findByLearnWorldsUserId('user');
    await c.useCases.emitCredential.execute({ studentId: student!.id, courseConfigId: 'hypo', testEmission: true, testCompletionDate: '2026-12-12T17:00:00Z' });
    expect(d.pok.emissions[0].customParameters!['date-field']).toBe('diciembre de 2026');
    expect(d.pok.emissions[0].credential.tags).toContain('internal-visual-test');
    const evidence = await d.progress.findByStudentAndCourse(student!.id, 'hypo');
    expect(evidence!.assessments.filter(a => a.completed)).toHaveLength(5);
  });
  it('rejects a manual sample date for real participants', async () => {
    const { d, c } = await setup();
    await c.useCases.syncEnrollments.execute((await d.courses.findById('hypo'))!);
    const student = await d.students.findByLearnWorldsUserId('user');
    await expect(c.useCases.emitCredential.execute({ studentId: student!.id, courseConfigId: 'hypo', testCompletionDate: '2026-12-12T17:00:00Z' })).rejects.toThrow('only for the configured test recipient');
    expect(d.pok.emissions).toHaveLength(0);
  });
  it('can send the internal visual test using POK built-in date while month-year customization is pending', async () => {
    const { d, c } = await setup('ruth@merahki.ai', 5);
    d.pok.templates.set('hypo-template', { id: 'hypo-template', name: 'Hipotiroidismo', fields: [] });
    await c.useCases.syncEnrollments.execute((await d.courses.findById('hypo'))!);
    const student = await d.students.findByLearnWorldsUserId('user');
    await c.useCases.emitCredential.execute({ studentId: student!.id, courseConfigId: 'hypo', testEmission: true, testCompletionDate: '2026-12-12T17:00:00Z' });
    expect(d.pok.emissions[0].credential.emissionDate).toBe('2026-12-12T12:00:00.000Z');
    expect(d.pok.emissions[0].customParameters).toEqual({});
  });
  it('fails closed when assessment history is inaccessible', async () => {
    const { d, c } = await setup();
    d.learnWorlds.listAssessmentAttempts = async () => { throw new Error('history unavailable'); };
    const result = await c.useCases.runSynchronization.execute({ simulation: false, syncStudents: false });
    expect(result.courseResults[0].success).toBe(false);
    expect(d.pok.emissions).toHaveLength(0);
  });
  it('refuses a template that has no completion date field', async () => {
    const { d, c } = await setup();
    d.pok.templates.set('hypo-template', { id: 'hypo-template', name: 'Incomplete template', fields: [] });
    const run = await c.useCases.runSynchronization.execute({ simulation: false, syncStudents: false });
    expect(run.courseResults[0].errors.join()).toContain('date field');
    expect(d.pok.emissions).toHaveLength(0);
  });
  it('uses the approved day/month/year format from the actual final pass without requiring a custom date field', async () => {
    const { d, c, course } = await setup();
    course.updateConfiguration({ deliveryConfig: { ...course.deliveryConfig, completionDateField: undefined, completionDateFormat: 'date' } });
    await d.courses.save(course);
    d.pok.templates.set('hypo-template', { id: 'hypo-template', name: 'Hipotiroidismo', fields: [] });
    const run = await c.useCases.runSynchronization.execute({ simulation: false, syncStudents: false });
    expect(run.totalEmitted).toBe(1);
    expect(d.pok.emissions[0].credential.emissionDate).toBe('2026-12-31T12:00:00.000Z');
    expect(d.pok.emissions[0].customParameters).toEqual({});
    expect(d.pok.emissions[0].pageId).toBe('merck-page');
  });
  it('does not invent completion dates', async () => {
    const { course } = await setup();
    const exams = summarizeAssessmentAttempts(units.map(unitId => ({ userId: 'user', unitId, grade: 100 })), units, 67).get('user')!;
    expect(assessmentCompletionDate(exams, units, 67)).toBeNull();
    const p = AcademicProgress.create({ id: 'p', studentId: 's', courseConfigId: course.id, learnWorldsCourseId: 'lw', progressRate: 100, status: 'completed', completedUnits: 8, totalUnits: 8, assessments: exams });
    expect(() => completionMonthYear(p, course)).toThrow('verified date');
  });
});
