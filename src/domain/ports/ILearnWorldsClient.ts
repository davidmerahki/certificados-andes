export interface LwUser {
  id: string;
  email: string;
  username?: string;
  identityDocument?: string;
  firstName: string;
  lastName: string;
  tags?: string[];
}

export interface LwEnrollment {
  productId: string;
  productType: string;
  userId: string;
  enrolled: boolean;
  created?: number;
}

export interface LwAssessment {
  unitId: string;
  completed: boolean;
  score: number | null;
  firstPassedAt?: string;
}

export interface LwAssessmentAttempt {
  userId: string;
  unitId: string;
  grade: number | null;
  submittedAt?: string;
}

export interface LwProgress {
  assessments?: LwAssessment[];
  courseId: string;
  userId: string;
  progressRate: number;
  status: 'not_started' | 'in_progress' | 'completed';
  completedUnits: number;
  totalUnits: number;
}

export interface LwCourse {
  id: string;
  title: string;
  description?: string;
}

export interface Paginated<T> {
  data: T[];
  page: number;
  totalPages: number;
  totalItems: number;
}

export interface ILearnWorldsClient {
  listAssessmentAttempts(unitId: string, page?: number): Promise<Paginated<LwAssessmentAttempt>>;
  listUsers(page?: number, itemsPerPage?: number): Promise<Paginated<LwUser>>;
  getUser(userId: string): Promise<LwUser | null>;
  getCourse(courseId: string): Promise<LwCourse | null>;
  listUserEnrollments(userId: string): Promise<LwEnrollment[]>;
  getUserProgress(userId: string): Promise<LwProgress[]>;
  listCourseUsers(
    courseId: string,
    page?: number,
    itemsPerPage?: number,
  ): Promise<Paginated<LwUser>>;
}
