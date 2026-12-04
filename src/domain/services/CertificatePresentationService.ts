import { AcademicProgress } from '../entities/AcademicProgress';
import { CourseConfig } from '../entities/CourseConfig';
import { Student } from '../entities/Student';
import { assessmentCompletionDate } from './AssessmentHistoryService';
import { ValidationError } from '../errors/DomainError';

export function certificateStudent(student: Student, course: CourseConfig): Student {
  if (course.deliveryConfig.nameFormat !== 'title_case') return student;
  const titleCase = (name: string) => name.toLocaleLowerCase('es-CO')
    .replace(/\p{L}[\p{L}\p{M}]*/gu, word => word[0].toLocaleUpperCase('es-CO') + word.slice(1));
  return Student.reconstitute({ ...student.toProps(), firstName: titleCase(student.firstName), lastName: titleCase(student.lastName) });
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
