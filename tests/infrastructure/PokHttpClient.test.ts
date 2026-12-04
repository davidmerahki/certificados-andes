import { afterEach, expect, it, vi } from 'vitest';
import { PokHttpClient } from '../../src/infrastructure/external/pok/PokHttpClient';
afterEach(() => vi.unstubAllGlobals());
it('maps custom parameters from the official POK array schema', async () => {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify({ id: 'template', name: 'Hipotiroidismo', customParameters: [{ id: 'date', label: 'Mes y año' }] }))));
  const template = await new PokHttpClient({ baseUrl: 'https://pok.example.test', apiKey: 'test' }).getTemplate('template');
  expect(template!.fields).toEqual([{ id: 'date', label: 'Mes y año', required: true }]);
});
it.each(['merck-page', 'fiducia-page', undefined])('sends the course-specific viewer page %s in the documented customization field', async pageId => {
  const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ id: 'credential', state: 'pending' })));
  vi.stubGlobal('fetch', fetchMock);
  await new PokHttpClient({ baseUrl: 'https://pok.example.test', apiKey: 'test' }).emitCredential({
    templateId: 'template', pageId, receiver: { email: 'test@example.test', firstName: 'First', lastName: 'Last' },
    credential: { title: 'Course' }, idempotencyKey: 'test-identity',
  });
  const body = JSON.parse(fetchMock.mock.calls[0][1].body);
  expect(body.customization.page).toBe(pageId);
  expect(body.customization.template.id).toBe('template');
});
