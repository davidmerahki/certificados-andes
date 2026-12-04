import 'dotenv/config';
import { writeFileSync, mkdirSync } from 'node:fs';
import { LearnWorldsHttpClient } from '../src/infrastructure/external/learnworlds/LearnWorldsHttpClient';
import { loadConfig } from '../src/infrastructure/config/env';
import { LwAssessmentAttempt } from '../src/domain/ports/ILearnWorldsClient';
import { summarizeAssessmentAttempts, assessmentCompletionDate } from '../src/domain/services/AssessmentHistoryService';

const courseId = 'hipotiroidismo-merahki-uniandes-merck';
const excluded = (email: string) => email.toLowerCase().endsWith('@merahki.ai') ||
  ['mariagmej@gmail.com', 'gabrielsabtiago716@gmail.com'].includes(email.toLowerCase());
async function main() {
  const cfg = loadConfig();
  const lw = new LearnWorldsHttpClient(cfg.learnWorlds);
  const r = await fetch(cfg.learnWorlds.baseUrl.replace(/\/$/, '') + '/courses/' + courseId + '/contents', {
    headers: { Authorization: 'Bearer ' + cfg.learnWorlds.accessToken, 'Lw-Client': cfg.learnWorlds.clientId },
    signal: AbortSignal.timeout(30_000),
  });
  if (!r.ok) throw new Error('Course contents unavailable: ' + r.status);
  const content = await r.json() as { sections: Array<{ title: string; learningUnits: Array<{ id: string; type: string }> }> };
  const modules = content.sections.filter(s => /^m[oó]dulo\s+[1-8](?:\D|$)/i.test(s.title));
  if (modules.length !== 8 || modules.some(s => s.learningUnits.filter(u => u.type === 'assessmentV2').length !== 1)) throw new Error('Expected exactly eight module assessments');
  const unitIds = modules.flatMap(s => s.learningUnits.filter(u => u.type === 'assessmentV2').map(u => u.id));
  const attempts: LwAssessmentAttempt[] = [];
  for (const unitId of unitIds) {
    for (let page = 1; ; page++) {
      const result = await lw.listAssessmentAttempts(unitId, page);
      attempts.push(...result.data);
      if (page >= result.totalPages) break;
      if (page >= 1000) throw new Error('Too many assessment pages');
    }
    console.log('Read assessment', unitId);
  }
  const history = summarizeAssessmentAttempts(attempts, unitIds, 67);
  const users = [];
  for (let page = 1; ; page++) {
    const batch = await lw.listCourseUsers(courseId, page);
    users.push(...batch.data);
    if (page >= batch.totalPages) break;
  }
  const rows = users.map(u => {
    const exams = history.get(u.id) ?? [];
    const completed = assessmentCompletionDate(exams, unitIds, 67);
    return {
      userId: u.id, email: u.email, firstName: u.firstName, lastName: u.lastName,
      assessments: exams, approved: exams.filter(a => a.completed).length,
      excluded: excluded(u.email), completedAt: completed?.toISOString(),
      monthYear: completed ? new Intl.DateTimeFormat('es-CO', { month: 'long', year: 'numeric', timeZone: 'America/Bogota' }).format(completed) : undefined,
    };
  });
  mkdirSync('artifacts/hipotiroidismo', { recursive: true });
  writeFileSync('artifacts/hipotiroidismo/audit.json', JSON.stringify({ courseId, unitIds, rows }, null, 2));
  console.log(JSON.stringify({ enrolled: rows.length, attempts: attempts.length,
    eligible: rows.filter(u => u.completedAt && !u.excluded).length,
    completeWithoutDate: rows.filter(u => u.approved === 8 && !u.completedAt).length,
    testRecipient: rows.find(u => u.email === 'ruth@merahki.ai'),
    modules: unitIds,
  }, null, 2));
}
main().catch(e => { console.error(e.message); process.exitCode = 1; });
