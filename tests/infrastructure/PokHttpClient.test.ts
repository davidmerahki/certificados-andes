import { afterEach, expect, it, vi } from 'vitest';
import { PokHttpClient } from '../../src/infrastructure/external/pok/PokHttpClient';
afterEach(() => vi.unstubAllGlobals());
it('maps custom parameters from the official POK array schema', async () => {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify({ id: 'template', name: 'Hipotiroidismo', customParameters: [{ id: 'date', label: 'Mes y año' }] }))));
  const template = await new PokHttpClient({ baseUrl: 'https://pok.example.test', apiKey: 'test' }).getTemplate('template');
  expect(template!.fields).toEqual([{ id: 'date', label: 'Mes y año', required: true }]);
});
