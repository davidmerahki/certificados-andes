import { afterEach, describe, expect, it, vi } from 'vitest';
import { LearnWorldsHttpClient } from '../../src/infrastructure/external/learnworlds/LearnWorldsHttpClient';
const client = new LearnWorldsHttpClient({ baseUrl: 'https://example.test', accessToken: 'test' });
afterEach(() => vi.unstubAllGlobals());
describe('LearnWorlds production response mapping', () => {
  it('retrieves the identity document without exposing other profile fields', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify({ id: 'u', email: 'user@example.test', fields: { cf_cduladeciudadanaodocumentodeidentificacin: 'document-test', unrelated: 'private' } }))));
    const user = await client.getUser('u');
    expect(user?.identityDocument).toBe('document-test');
    expect(user).not.toHaveProperty('fields');
  });
  it('maps dated assessment submissions and preserves pagination without accepting anonymous responses', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify({ data: [
      { user_id: 'u', grade: 67, submittedTimestamp: 1793374923 },
      { user_id: null, grade: 100, submittedTimestamp: 1793374923 },
      { user_id: 'v', grade: null },
    ], meta: { page: 1, totalPages: 2, totalItems: 25 } }))));
    const result = await client.listAssessmentAttempts('exam');
    expect(result.totalPages).toBe(2);
    expect(result.data).toEqual([
      { userId: 'u', unitId: 'exam', grade: 67, submittedAt: new Date(1793374923000).toISOString() },
      { userId: 'v', unitId: 'exam', grade: null, submittedAt: undefined },
    ]);
  });
  it.each(['users', 'courseUsers'])('preserves camelCase pagination for %s', async kind => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify({ data: [{ id: 'u', email: 'u@example.test' }], meta: { page: 1, totalPages: 3, totalItems: 42 } }))));
    const result = kind === 'users' ? await client.listUsers() : await client.listCourseUsers('course');
    expect(result.totalPages).toBe(3);
    expect(result.totalItems).toBe(42);
  });
  it('maps incomplete status and keeps assessment evidence without inventing completion', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify({ data: [{ course_id: 'fiducia', status: 'not_completed', progress_rate: 15, progress_per_section_unit: [{ units: [{ unit_id: 'exam', unit_type: 'assessmentV2', unit_status: 'completed', score_on_unit: 100 }, { unit_id: 'certificate-page', unit_type: 'pbEbook', unit_status: 'completed' }] }] }] }))));
    const [progress] = await client.getUserProgress('u');
    expect(progress.status).toBe('in_progress');
    expect(progress.progressRate).toBe(15);
    expect(progress.assessments).toEqual([{ unitId: 'exam', completed: true, score: 100 }]);
  });
});
