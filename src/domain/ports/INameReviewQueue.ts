import { Student } from '../entities/Student';

export interface INameReviewQueue {
  flag(courseId: string, student: Student, reasons: string[]): Promise<void>;
  resolve(courseId: string, studentId: string): Promise<void>;
}
