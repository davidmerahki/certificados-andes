import { expect, it } from 'vitest';
import { createTestRepos } from '../helpers/InMemoryRepositories';
import { CourseConfig } from '../../src/domain/entities/CourseConfig';
import { SyncEnrollmentsUseCase } from '../../src/application/use-cases/sync/SyncEnrollmentsUseCase';
it('syncs course members missing from the global student snapshot across pages', async () => {
  const d = createTestRepos();
  const course = CourseConfig.create({ id: 'c', learnWorldsCourseId: 'lw', name: 'Course' });
  d.learnWorlds.courseUsers.set('lw', ['one', 'two'].map(id => ({ id, email: id + '@example.test', firstName: 'First', lastName: 'Last' })));
  for (const id of ['one', 'two']) d.learnWorlds.progressByUser.set(id, [{ courseId: 'lw', userId: id, progressRate: 15, status: 'in_progress', completedUnits: 6, totalUnits: 39, assessments: [{ unitId: 'exam', completed: true, score: 100 }] }]);
  const result = await new SyncEnrollmentsUseCase(d.enrollments, d.progress, d.students, d.learnWorlds, d.ids, d.logger).execute(course, { pageSize: 1 });
  expect(result.errors).toEqual([]);
  expect(result.progressUpserted).toBe(2);
  const student = await d.students.findByLearnWorldsUserId('two');
  expect((await d.progress.findByStudentAndCourse(student!.id, course.id))!.assessments).toHaveLength(1);
  expect(d.pok.emissions).toHaveLength(0);
});
