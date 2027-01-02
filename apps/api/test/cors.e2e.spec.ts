import request from 'supertest';
import type { RunningServer } from '../src/main';
import { createTestServer, TEST_ORIGIN } from './helpers';

/**
 * El backoffice publicat és en un altre domini que l'API: abans de cada petició, el navegador pregunta
 * si la pot fer (petició prèvia). Supertest no ho fa sol, i per això es comprova aquí.
 */
describe('Backoffice en un altre domini', () => {
  let server: RunningServer;
  const path = '/events/00000000-0000-4000-8000-000000000000/products/00000000-0000-4000-8000-000000000000';
  const preflight = (origin: string, method: string) =>
    request(server.url)
      .options(path)
      .set({ Origin: origin, 'Access-Control-Request-Method': method, 'Access-Control-Request-Headers': 'authorization,content-type' });

  beforeAll(async () => {
    server = await createTestServer();
  });
  afterAll(async () => {
    await server?.close();
  });

  // Els mètodes que fa servir apps/backoffice/src/api.ts.
  it.each(['GET', 'POST', 'PATCH', 'DELETE'])('un origen autoritzat pot fer %s', async (method) => {
    const res = await preflight(TEST_ORIGIN, method).expect(204);
    expect(res.headers['access-control-allow-origin']).toBe(TEST_ORIGIN);
    expect(res.headers['access-control-allow-methods']?.split(',')).toContain(method);
    expect(res.headers['access-control-allow-headers']?.toLowerCase()).toContain('authorization');
  });

  it.each(['GET', 'DELETE'])('un origen no configurat no pot fer %s', async (method) => {
    const res = await preflight('https://un-altre.test', method);
    expect(res.headers['access-control-allow-origin']).toBeUndefined();
  });

  it('esborrar continua exigint una sessió, i el navegador en pot llegir la resposta', async () => {
    const res = await request(server.url).delete(path).set({ Origin: TEST_ORIGIN }).expect(401);
    expect(res.headers['access-control-allow-origin']).toBe(TEST_ORIGIN);
  });
});
