import { AcademicProgress } from '../entities/AcademicProgress';
import { CourseConfig } from '../entities/CourseConfig';
import { Student } from '../entities/Student';
import { assessmentCompletionDate } from './AssessmentHistoryService';
import { ValidationError } from '../errors/DomainError';
import { separateCertificateName } from './CertificateNameService';

export function certificateStudent(student: Student, course: CourseConfig): Student {
  if (course.deliveryConfig.nameFormat !== 'title_case') return student;
  const connectors = new Set(['de', 'del', 'la', 'las', 'los', 'y']);
  const titleCase = (name: string) => separateCertificateName(name).toLocaleLowerCase('es-CO')
    .replace(/\p{L}[\p{L}\p{M}]*/gu, word => connectors.has(word) ? word : word[0].toLocaleUpperCase('es-CO') + word.slice(1));
  return Student.reconstitute({ ...student.toProps(), firstName: titleCase(student.firstName), lastName: titleCase(student.lastName) });
}

/** POK prints a calendar date; anchor the school's local date so UTC cannot shift it. */
export function certificateEmissionDate(date: Date, course: CourseConfig): string {
  if (!Number.isFinite(date.getTime())) throw new ValidationError('Invalid completion date');
  const parts = new Intl.DateTimeFormat('en-CA', {
    year: 'numeric', month: '2-digit', day: '2-digit',
    timeZone: course.deliveryConfig.completionTimeZone ?? 'America/Bogota',
  }).formatToParts(date);
  const value = (type: string) => parts.find(p => p.type === type)!.value;
  return `${value('year')}-${value('month')}-${value('day')}T12:00:00.000Z`;
}

export function completionMonthYear(progress: AcademicProgress | null, course: CourseConfig): string | undefined {
  const date = courseCompletionDate(progress, course);
  return date ? formatCompletionMonthYear(date, course) : undefined;
}

export function courseCompletionDate(progress: AcademicProgress | null, course: CourseConfig): Date | undefined {
  if (!course.deliveryConfig.completionDateField && course.deliveryConfig.completionDateFormat !== 'date') return undefined;
  const required = course.completionRequirements.requiredAssessments;
  const date = progress && required
    ? assessmentCompletionDate(progress.assessments, required.unitIds, required.minScorePercent) : null;
  if (!date) throw new ValidationError('Missing verified date of the final required assessment pass');
  return date;
}

export function formatCompletionMonthYear(date: Date, course: CourseConfig): string {
  if (!Number.isFinite(date.getTime())) throw new ValidationError('Invalid completion date');
  return new Intl.DateTimeFormat('es-CO', {
    month: 'long', year: 'numeric', timeZone: course.deliveryConfig.completionTimeZone ?? 'America/Bogota',
  }).format(date);
}
