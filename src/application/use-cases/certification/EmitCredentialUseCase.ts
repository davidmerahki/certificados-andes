import { Certification } from '../../../domain/entities/Certification';
import { ICertificationRepository } from '../../../domain/repositories/ICertificationRepository';
import { IStudentRepository } from '../../../domain/repositories/IStudentRepository';
import { ICourseConfigRepository } from '../../../domain/repositories/ICourseConfigRepository';
import { IPokClient } from '../../../domain/ports/IPokClient';
import { IIdGenerator } from '../../../domain/ports/IIdGenerator';
import { ILogger } from '../../../domain/ports/ILogger';
import {
  NotFoundError,
  ConflictError,
  ValidationError,
} from '../../../domain/errors/DomainError';
import { defaultCycle } from '../../../domain/value-objects/CertificationIdentity';
import { TemplateCompatibilityService } from '../../../domain/services/TemplateCompatibilityService';
import { IAcademicProgressRepository } from '../../../domain/repositories/IAcademicProgressRepository';
import { EligibilityService } from '../../../domain/services/EligibilityService';
import { certificateStudent, certificateEmissionDate, courseCompletionDate, formatCompletionMonthYear } from '../../../domain/services/CertificatePresentationService';
import { certificateNameIssues } from '../../../domain/services/CertificateNameService';

export interface EmitCredentialInput {
  studentId: string;
  courseConfigId: string;
  certificationCycle?: string;
  /** If true, do not call POK — mark as simulated */
  simulation?: boolean;
  /** Admin-only explicit exception for the configured internal visual-test recipient. */
  testEmission?: boolean;
  /** Explicit sample date, accepted only for the configured internal test recipient. */
  testCompletionDate?: string;
}

export class EmitCredentialUseCase {
  constructor(
    private readonly certifications: ICertificationRepository,
    private readonly students: IStudentRepository,
    private readonly courses: ICourseConfigRepository,
    private readonly pok: IPokClient,
    private readonly ids: IIdGenerator,
    private readonly compatibility: TemplateCompatibilityService,
    private readonly logger: ILogger,
    private readonly progress?: IAcademicProgressRepository,
  ) {}

  async execute(input: EmitCredentialInput): Promise<Certification> {
    const cycle = input.certificationCycle ?? defaultCycle();
    const student = await this.students.findById(input.studentId);
    if (!student) throw new NotFoundError('Student', input.studentId);

    const course = await this.courses.findById(input.courseConfigId);
    if (!course) throw new NotFoundError('CourseConfig', input.courseConfigId);
    if (!course.hasTemplate()) {
      throw new ValidationError('Course has no POK template');
    }

    const academicProgress = await this.progress?.findByStudentAndCourse(student.id, course.id) ?? null;
    if (course.eligibilityRules.requireValidCertificateName) {
      const issues = certificateNameIssues(student.fullName, student.email);
      if (issues.length) throw new ValidationError(issues.join('; '));
    }
    const isTest = input.testEmission === true &&
      student.email === course.deliveryConfig.testRecipientEmail?.trim().toLowerCase();
    if (input.testEmission && !isTest) throw new ValidationError('Test recipient is not configured for this course');
    if (input.testCompletionDate && !isTest) throw new ValidationError('A sample date is allowed only for the configured test recipient');
    if (course.completionRequirements.requiredAssessments?.useBestAttempt && !isTest) {
      if (!academicProgress) throw new ValidationError('Verified academic progress is required');
      const eligibility = new EligibilityService().evaluate({ student, progress: academicProgress, course });
      if (!eligibility.eligible) throw new ValidationError(eligibility.reasons.join('; '));
      if (!course.recertificationPolicy.enabled) {
        const history = await this.certifications.findByStudent(student.id);
        if (history.some(c => c.courseConfigId === course.id && c.isTerminalSuccess())) {
          throw new ConflictError('Certification already issued for this one-time course');
        }
      }
    }
    const recipient = certificateStudent(student, course);
    const completionDate = isTest && input.testCompletionDate
      ? new Date(input.testCompletionDate) : courseCompletionDate(academicProgress, course);
    const monthYear = completionDate ? formatCompletionMonthYear(completionDate, course) : undefined;

    let cert = await this.certifications.findByIdentity(
      student.id,
      course.id,
      cycle,
    );

    if (cert?.isTerminalSuccess()) {
      throw new ConflictError('Certification already emitted for this cycle');
    }

    if (!cert) {
      cert = Certification.createEligible({
        id: this.ids.generate(),
        studentId: student.id,
        courseConfigId: course.id,
        learnWorldsCourseId: course.learnWorldsCourseId,
        certificationCycle: cycle,
        pokTemplateId: course.pokTemplateId!,
        emitterOrganization: course.emitterOrganization,
        configVersionAtEmission: course.configVersion,
      });
      const created = await this.certifications.tryCreate(cert);
      if (!created) {
        const existing = await this.certifications.findByIdentity(
          student.id,
          course.id,
          cycle,
        );
        if (!existing) throw new ConflictError('Concurrent certification conflict');
        cert = existing;
        if (cert.isTerminalSuccess()) {
          throw new ConflictError('Certification already emitted for this cycle');
        }
      } else {
        cert = created;
      }
    }

    if (input.simulation) {
      if (cert.status === 'eligible') {
        cert.markSimulated();
        return this.certifications.save(cert);
      }
      return cert;
    }

    if (!cert.canEmit() && cert.status !== 'pending_emission' && cert.status !== 'failed') {
      throw new ConflictError(`Cannot emit certification in status ${cert.status}`);
    }

    if (cert.status !== 'pending_emission') {
      if (cert.status === 'failed') {
        cert.markRetrying();
      }
      cert.markPendingEmission();
      await this.certifications.save(cert);
    }

    try {
      const template = await this.pok.getTemplate(course.pokTemplateId!);
      let customParameters: Record<string, string> | undefined;
      if (template) {
        const compat = this.compatibility.evaluate(template, recipient, course);
        // This field is populated exclusively from LearnWorlds assessment dates.
        if (course.deliveryConfig.completionDateField && course.deliveryConfig.completionDateFormat !== 'date' && monthYear) {
          const field = template.fields.find(f => f.id === course.deliveryConfig.completionDateField);
          if (!field && !(isTest && input.testCompletionDate)) throw new ValidationError('Completion date field is missing from the POK template');
          if (field) {
            compat.availableMappings[field.id] = monthYear;
            compat.missingFields = compat.missingFields.filter(label => label !== field.label);
            compat.compatible = compat.missingFields.length === 0;
          }
        }
        if (!compat.compatible) {
          throw new ValidationError(
            `Template incompatible: ${compat.missingFields.join(', ')}`,
          );
        }
        customParameters = compat.availableMappings;
      } else {
        throw new ValidationError('POK template is inaccessible');
      }

      const result = await this.pok.emitCredential({
        templateId: course.pokTemplateId!,
        pageId: course.deliveryConfig.pokPageId,
        receiver: {
          email: student.email,
          firstName: recipient.firstName,
          lastName: recipient.lastName,
        },
        credential: {
          title: course.name,
          emissionDate: completionDate ? certificateEmissionDate(completionDate, course) : undefined,
          emitter: course.emitterOrganization,
          tags: isTest ? [...course.deliveryConfig.tags, 'internal-visual-test'] : course.deliveryConfig.tags,
        },
        customParameters,
        idempotencyKey: cert.idempotencyKey,
      });

      cert.markEmitted(result.credentialId);
      const saved = await this.certifications.save(cert);
      this.logger.info('Credential emitted', {
        certificationId: saved.id,
        pokCredentialId: result.credentialId,
        templateId: course.pokTemplateId,
      });
      return saved;
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      cert.markFailed(msg);
      await this.certifications.save(cert);
      this.logger.error('Credential emission failed', {
        certificationId: cert.id,
        error: msg,
      });
      throw e;
    }
  }
}
