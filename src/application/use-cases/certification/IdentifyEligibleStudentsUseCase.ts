import { CourseConfig } from '../../../domain/entities/CourseConfig';
import { Student } from '../../../domain/entities/Student';
import { AcademicProgress } from '../../../domain/entities/AcademicProgress';
import { IEnrollmentRepository } from '../../../domain/repositories/IEnrollmentRepository';
import { IAcademicProgressRepository } from '../../../domain/repositories/IAcademicProgressRepository';
import { IStudentRepository } from '../../../domain/repositories/IStudentRepository';
import { ICertificationRepository } from '../../../domain/repositories/ICertificationRepository';
import { EligibilityService } from '../../../domain/services/EligibilityService';
import { defaultCycle } from '../../../domain/value-objects/CertificationIdentity';
import { INameReviewQueue } from '../../../domain/ports/INameReviewQueue';
import { certificateNameIssues } from '../../../domain/services/CertificateNameService';

export interface EligibleCandidate {
  student: Student;
  progress: AcademicProgress;
  course: CourseConfig;
  certificationCycle: string;
}

export class IdentifyEligibleStudentsUseCase {
  constructor(
    private readonly enrollments: IEnrollmentRepository,
    private readonly progress: IAcademicProgressRepository,
    private readonly students: IStudentRepository,
    private readonly certifications: ICertificationRepository,
    private readonly eligibility: EligibilityService,
    private readonly nameReviews?: INameReviewQueue,
  ) {}

  async execute(
    course: CourseConfig,
    certificationCycle = defaultCycle(),
  ): Promise<EligibleCandidate[]> {
    const enrollments = await this.enrollments.findByCourse(course.id);
    const candidates: EligibleCandidate[] = [];

    for (const enrollment of enrollments) {
      const student = await this.students.findById(enrollment.studentId);
      const progress = await this.progress.findByStudentAndCourse(
        enrollment.studentId,
        course.id,
      );
      if (!student || !progress) continue;

      // A one-time course must also honor credentials issued in legacy manual cycles.
      if (!course.recertificationPolicy.enabled) {
        const history = await this.certifications.findByStudent(student.id);
        if (history.some(cert => cert.courseConfigId === course.id && cert.isTerminalSuccess())) continue;
      }

      const existing = await this.certifications.findByIdentity(
        student.id,
        course.id,
        certificationCycle,
      );

      const result = this.eligibility.evaluate({
        student,
        progress,
        course,
        existingCertification: existing,
      });

      if (course.eligibilityRules.requireValidCertificateName) {
        const issues = certificateNameIssues(student.fullName, student.email);
        if (!issues.length) {
          await this.nameReviews?.resolve(course.id, student.id);
        } else {
          const otherwiseEligible = this.eligibility.evaluateStudentRules(student, {
            ...course.eligibilityRules, requireValidCertificateName: false,
          }).eligible && this.eligibility.evaluateCompletion(progress, course.completionRequirements).eligible;
          if (otherwiseEligible && !existing?.isTerminalSuccess()) await this.nameReviews?.flag(course.id, student, issues);
        }
      }

      if (result.eligible) {
        candidates.push({ student, progress, course, certificationCycle });
      }
    }

    return candidates;
  }
}
