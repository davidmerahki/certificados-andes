import { Student } from '../../../domain/entities/Student';
import { Enrollment } from '../../../domain/entities/Enrollment';
import { AcademicProgress } from '../../../domain/entities/AcademicProgress';
import { CourseConfig } from '../../../domain/entities/CourseConfig';
import { IEnrollmentRepository } from '../../../domain/repositories/IEnrollmentRepository';
import { IAcademicProgressRepository } from '../../../domain/repositories/IAcademicProgressRepository';
import { IStudentRepository } from '../../../domain/repositories/IStudentRepository';
import { ILearnWorldsClient } from '../../../domain/ports/ILearnWorldsClient';
import { IIdGenerator } from '../../../domain/ports/IIdGenerator';
import { ILogger } from '../../../domain/ports/ILogger';
import { LwAssessmentAttempt } from '../../../domain/ports/ILearnWorldsClient';
import { summarizeAssessmentAttempts } from '../../../domain/services/AssessmentHistoryService';

export interface SyncEnrollmentsResult {
  courseConfigId: string;
  enrollmentsUpserted: number;
  progressUpserted: number;
  errors: string[];
}

export class SyncEnrollmentsUseCase {
  constructor(
    private readonly enrollments: IEnrollmentRepository,
    private readonly progress: IAcademicProgressRepository,
    private readonly students: IStudentRepository,
    private readonly learnWorlds: ILearnWorldsClient,
    private readonly ids: IIdGenerator,
    private readonly logger: ILogger,
  ) {}

  async execute(
    course: CourseConfig,
    options?: { pageSize?: number; maxPages?: number },
  ): Promise<SyncEnrollmentsResult> {
    const pageSize = options?.pageSize ?? course.syncConfig.batchSize ?? 50;
    const maxPages = options?.maxPages ?? 100;
    let page = 1;
    let enrollmentsUpserted = 0;
    let progressUpserted = 0;
    const errors: string[] = [];
    const requirements = course.completionRequirements.requiredAssessments;
    const attempts: LwAssessmentAttempt[] = [];
    if (requirements?.useBestAttempt) {
      for (const unitId of requirements.unitIds) {
        let responsePage = 1;
        for (;;) {
          const batch = await this.learnWorlds.listAssessmentAttempts(unitId, responsePage);
          attempts.push(...batch.data);
          if (responsePage >= batch.totalPages) break;
          if (responsePage >= 1000) throw new Error('Assessment history pagination limit reached');
          responsePage += 1;
        }
      }
    }
    const assessmentHistory = requirements?.useBestAttempt
      ? summarizeAssessmentAttempts(attempts, requirements.unitIds, requirements.minScorePercent) : null;

    while (page <= maxPages) {
      let batch;
      try {
        batch = await this.learnWorlds.listCourseUsers(
          course.learnWorldsCourseId,
          page,
          pageSize,
        );
      } catch (e) {
        const msg = e instanceof Error ? e.message : String(e);
        errors.push(`Failed listing course users page ${page}: ${msg}`);
        break;
      }

      if (batch.data.length === 0) break;

      // Bound database/network work so larger courses fit within a serverless run.
      for (let start = 0; start < batch.data.length; start += 3) {
        await Promise.all(batch.data.slice(start, start + 3).map(async lwUser => {
        try {
          let student = await this.students.findByLearnWorldsUserId(lwUser.id);
          if (student) {
            student.applySync(lwUser);
            student = await this.students.save(student);
          }
          if (!student) {
            student = await this.students.upsertByLearnWorldsId(Student.create({
              id: this.ids.generate(),
              learnWorldsUserId: lwUser.id,
              email: lwUser.email,
              firstName: lwUser.firstName,
              lastName: lwUser.lastName,
              tags: lwUser.tags,
            }));
          }

          const enrollment = Enrollment.create({
            id: this.ids.generate(),
            studentId: student.id,
            courseConfigId: course.id,
            learnWorldsCourseId: course.learnWorldsCourseId,
          });
          await this.enrollments.upsert(enrollment);
          enrollmentsUpserted += 1;

          const lwProgressList = await this.learnWorlds.getUserProgress(lwUser.id);
          const courseProgress = lwProgressList.find(
            (p) => p.courseId === course.learnWorldsCourseId,
          );

          if (courseProgress) {
            const progress = AcademicProgress.create({
              id: this.ids.generate(),
              studentId: student.id,
              courseConfigId: course.id,
              learnWorldsCourseId: course.learnWorldsCourseId,
              progressRate: courseProgress.progressRate,
              status: courseProgress.status,
              completedUnits: courseProgress.completedUnits,
              totalUnits: courseProgress.totalUnits,
              assessments: assessmentHistory ? assessmentHistory.get(lwUser.id) ?? [] : courseProgress.assessments,
            });
            await this.progress.upsert(progress);
            progressUpserted += 1;
          }
        } catch (e) {
          const msg = e instanceof Error ? e.message : String(e);
          errors.push(`Student ${lwUser.id}: ${msg}`);
        }
        }));
      }

      if (page >= batch.totalPages) break;
      page += 1;
    }

    this.logger.info('Enrollments sync completed', {
      courseConfigId: course.id,
      enrollmentsUpserted,
      progressUpserted,
      errorCount: errors.length,
    });

    return {
      courseConfigId: course.id,
      enrollmentsUpserted,
      progressUpserted,
      errors,
    };
  }
}
