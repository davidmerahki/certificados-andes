import { expect, it } from 'vitest';
import { Student } from '../../src/domain/entities/Student';
import { CourseConfig } from '../../src/domain/entities/CourseConfig';
import { certificateStudent } from '../../src/domain/services/CertificatePresentationService';
const course = CourseConfig.create({ id: 'c', learnWorldsCourseId: 'lw', name: 'Course', deliveryConfig: { sendEmail: true, tags: [], nameFormat: 'title_case' } });
it.each([
  ['rossana ortega rossi', 'Rossana Ortega Rossi'],
  ['DORA SUSANA CISNEROS PACHECO', 'Dora Susana Cisneros Pacheco'],
  ['david leonardo rodriguez moreno', 'David Leonardo Rodriguez Moreno'],
  ['BIBIANA PATRICIA RINCON GUERRERO', 'Bibiana Patricia Rincon Guerrero'],
  ['jose rodrigo Sánchez', 'Jose Rodrigo Sánchez'],
  ['fernando ruckauf', 'Fernando Ruckauf'],
  ['  maria\u00a0\u00a0janneth rivadeneira  ', 'Maria Janneth Rivadeneira'],
  ['Robert Abel valladares espinoza', 'Robert Abel Valladares Espinoza'],
  ['CLAUDIA GONZALEZ', 'Claudia Gonzalez'],
  ['RICARDO BUSTAMANTE', 'Ricardo Bustamante'],
  ['jose  vicente bohorquez reyes', 'Jose Vicente Bohorquez Reyes'],
  ['ROXANA LUCERO Santivañez Ambukka', 'Roxana Lucero Santivañez Ambukka'],
  ['RICARDO TORRES VASQUEZ', 'Ricardo Torres Vasquez'],
  ['María Del Carmen de LA CRUZ Y LOS SANTOS', 'María del Carmen de la Cruz y los Santos'],
  ['MarthaMaria', 'Marthamaria'],
])('formats %s without inventing accents or splitting words', (input, expected) => {
  const student = Student.create({ id: 's', learnWorldsUserId: 'u', email: 'test@example.test', firstName: input, lastName: '' });
  expect(certificateStudent(student, course).fullName).toBe(expected);
  expect(student.firstName).toBe(input.trim());
});
it('normalizes first and last names without changing the LearnWorlds record', () => {
  const student = Student.create({ id: 's', learnWorldsUserId: 'u', email: 'test@example.test', firstName: ' MARÍA  DEL ', lastName: ' CARMEN\tDE LA CRUZ ' });
  expect(certificateStudent(student, course).fullName).toBe('María del Carmen de la Cruz');
});
