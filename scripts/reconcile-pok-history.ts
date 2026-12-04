/** Import already-issued POK credentials into the local idempotency ledger. Never emits. */
import 'dotenv/config';
import mongoose from 'mongoose';
import { randomUUID } from 'node:crypto';
import { loadConfig } from '../src/infrastructure/config/env';
import { MongoCourseConfigRepository } from '../src/infrastructure/persistence/mongoose/repositories/MongoCourseConfigRepository';
import { MongoStudentRepository } from '../src/infrastructure/persistence/mongoose/repositories/MongoStudentRepository';
import { MongoCertificationRepository } from '../src/infrastructure/persistence/mongoose/repositories/MongoCertificationRepository';
import { LearnWorldsHttpClient } from '../src/infrastructure/external/learnworlds/LearnWorldsHttpClient';
import { EligibilityService } from '../src/domain/services/EligibilityService';
import { Student } from '../src/domain/entities/Student';
import { Certification } from '../src/domain/entities/Certification';

async function main() {
  const courseId = process.argv[2];
  if (!courseId) throw new Error('Usage: tsx scripts/reconcile-pok-history.ts <courseConfigId> [--apply]');
  const apply = process.argv.includes('--apply');
  const config = loadConfig();
  await mongoose.connect(config.mongoUri);
  try {
    const course = await new MongoCourseConfigRepository().findById(courseId);
    if (!course?.pokTemplateId) throw new Error('Course or template missing');
    const students = new MongoStudentRepository();
    const certifications = new MongoCertificationRepository();
    const lw = new LearnWorldsHttpClient(config.learnWorlds);
    const credentials = new Map<string, { id: string; createdAt: string; receiver: { email: string } }>();
    let next: string | undefined;
    do {
      const url = new URL(config.pok.baseUrl.replace(/\/$/, '') + '/credential');
      url.searchParams.set('templateId', course.pokTemplateId);
      url.searchParams.set('limit', '100');
      if (next) url.searchParams.set('next', next);
      const response = await fetch(url, { headers: { Authorization: 'ApiKey ' + config.pok.apiKey }, signal: AbortSignal.timeout(30_000) });
      if (!response.ok) throw new Error('POK history unavailable: ' + response.status);
      const result = await response.json() as { data: Array<{ id: string; state: string; createdAt: string; receiver: { email: string } }>; pagination?: { next?: string } };
      for (const credential of result.data) {
        if (['emitted', 'pending', 'processing', 'waitingForApproval'].includes(credential.state)) {
          credentials.set(credential.receiver.email.trim().toLowerCase(), credential);
        }
      }
      next = result.pagination?.next;
    } while (next);
    let imported = 0, excluded = 0, existing = 0;
    for (const [email, credential] of credentials) {
      // Respect course exclusions for both the ledger and automatic emissions.
      const candidate = Student.create({ id: 'check', learnWorldsUserId: 'check', email, firstName: 'Check', lastName: 'Name' });
      if (!new EligibilityService().evaluateStudentRules(candidate, course.eligibilityRules).eligible) { excluded++; continue; }
      let student = await students.findByEmail(email);
      if (student && (await certifications.findByStudent(student.id)).some(c => c.courseConfigId === course.id && c.isTerminalSuccess())) { existing++; continue; }
      if (!apply) { imported++; continue; }
      if (!student) {
        const remote = await lw.getUser(email);
        if (!remote) throw new Error('POK recipient missing in LearnWorlds');
        student = await students.upsertByLearnWorldsId(Student.create({ ...remote, id: randomUUID(), learnWorldsUserId: remote.id }));
      }
      const cert = Certification.createEligible({ id: randomUUID(), studentId: student.id, courseConfigId: course.id,
        learnWorldsCourseId: course.learnWorldsCourseId, certificationCycle: 'external-pok-import', pokTemplateId: course.pokTemplateId,
        emitterOrganization: course.emitterOrganization, configVersionAtEmission: course.configVersion });
      const props = cert.toProps();
      const createdAt = new Date(credential.createdAt);
      if (!Number.isFinite(createdAt.getTime())) throw new Error('Invalid external creation date');
      const saved = await certifications.tryCreate(Certification.reconstitute({ ...props, status: 'emitted', pokCredentialId: credential.id,
        createdAt, updatedAt: createdAt, emittedAt: createdAt, attemptCount: 0 }));
      if (saved) imported++; else existing++;
    }
    console.log(JSON.stringify({ apply, uniqueExternalRecipients: credentials.size, imported, excluded, existing }));
  } finally { await mongoose.disconnect(); }
}
main().catch(e => { console.error(e.message); process.exitCode = 1; });
