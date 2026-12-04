import { expect, it } from 'vitest';
import { Student } from '../../src/domain/entities/Student';
import { CourseConfig } from '../../src/domain/entities/CourseConfig';
import { certificateStudent } from '../../src/domain/services/CertificatePresentationService';
import { certificateNameIssues } from '../../src/domain/services/CertificateNameService';
import { EligibilityService } from '../../src/domain/services/EligibilityService';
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
  ['MarthaMaria Zavaleta Tulumba', 'Martha Maria Zavaleta Tulumba'],
])('formats %s without inventing accents', (input, expected) => {
  const student = Student.create({ id: 's', learnWorldsUserId: 'u', email: 'test@example.test', firstName: input, lastName: '' });
  expect(certificateStudent(student, course).fullName).toBe(expected);
  expect(student.firstName).toBe(input.trim());
});
it.each(['MarthaMaria Zavaleta Tulumba', '  María  del Carmen ', 'JOSÉ PÉREZ', 'Rossana Ortega Rossi'])('accepts %s after safe normalization', name => {
  expect(certificateNameIssues(name, 'person@example.test')).toEqual([]);
});
it.each([
  ['Martha', 'person@example.test', 'nombre y apellido'],
  ['Martha 24', 'person@example.test', 'números o símbolos'],
  ['Martha_Perez Maria', 'person@example.test', 'números o símbolos'],
  ['Martha.Perez Maria', 'person@example.test', 'números o símbolos'],
  ['Martha@Perez Maria', 'person@example.test', 'números o símbolos'],
  ['marthamariazavaleta Tulumba', 'person@example.test', 'más de 12 letras'],
  ['jcronos24', 'jcronos24@example.test', 'usuario del correo'],
  ['MARTHA', 'martha@example.test', 'usuario del correo'],
])('holds suspicious name %s', (name, email, reason) => {
  expect(certificateNameIssues(name, email).some(issue => issue.includes(reason))).toBe(true);
});
it('blocks only when the course enables name review and releases a corrected LearnWorlds name', () => {
  const student = Student.create({ id: 's', learnWorldsUserId: 'u', email: 'person@example.test', firstName: 'marthamariazavaleta', lastName: 'Tulumba' });
  const rules = { requireEmail: true, requireFullName: true, excludeTags: [], includeOnlyTags: [], requireValidCertificateName: true };
  const service = new EligibilityService();
  expect(service.evaluateStudentRules(student, rules).eligible).toBe(false);
  expect(service.evaluateStudentRules(student, { ...rules, requireValidCertificateName: false }).eligible).toBe(true);
  student.applySync({ email: student.email, firstName: 'MarthaMaria', lastName: 'Zavaleta Tulumba' });
  expect(service.evaluateStudentRules(student, rules).eligible).toBe(true);
});
it('normalizes first and last names without changing the LearnWorlds record', () => {
  const student = Student.create({ id: 's', learnWorldsUserId: 'u', email: 'test@example.test', firstName: ' MARÍA  DEL ', lastName: ' CARMEN\tDE LA CRUZ ' });
  expect(certificateStudent(student, course).fullName).toBe('María del Carmen de la Cruz');
});
