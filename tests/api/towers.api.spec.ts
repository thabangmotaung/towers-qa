import { test, expect } from '@playwright/test';
import { defect, uniqueName, Tower, Summary } from '../helpers/data';

test.describe('API: happy paths (should pass today)', () => {
  test('GET /api/towers returns seeded towers', async ({ request }) => {
    const res = await request.get('/api/towers');
    expect(res.status()).toBe(200);
    const rows: Tower[] = await res.json();
    expect(rows.map(r => r.name)).toEqual(expect.arrayContaining(['Alpha', 'Beta', 'Gamma']));
  });

  test('POST creates a tower and it can be read back', async ({ request }) => {
    const name = uniqueName();
    const create = await request.post('/api/towers', {
      data: { name, height_m: 55, status: 'active' },
    });
    expect(create.status()).toBe(201);
    const { id } = await create.json();
    expect(id).toBeGreaterThan(0);

    const read = await request.get(`/api/towers/${id}`);
    expect(read.status()).toBe(200);
    expect(await read.json()).toMatchObject({ id, name, height_m: 55, status: 'active' });
  });

  test('status defaults to inactive when omitted', async ({ request }) => {
    const create = await request.post('/api/towers', {
      data: { name: uniqueName('Default'), height_m: 40 },
    });
    const { id } = await create.json();
    const row: Tower = await (await request.get(`/api/towers/${id}`)).json();
    expect(row.status).toBe('inactive');
  });
});

test.describe('API: known defects (assert CORRECT behaviour)', () => {
  defect('status filter only returns matching towers', async ({ request }) => {
    const rows: Tower[] = await (await request.get('/api/towers?status=active')).json();
    expect(rows.length).toBeGreaterThan(0);
    expect(rows.every(t => t.status === 'active')).toBe(true);
  });

  defect('unknown status filter returns an empty list', async ({ request }) => {
    const rows: Tower[] = await (await request.get('/api/towers?status=bogus')).json();
    expect(rows).toEqual([]);
  });

  defect('summary.tallCount equals towers taller than 100 m', async ({ request }) => {
    const rows: Tower[] = await (await request.get('/api/towers')).json();
    const summary: Summary = await (await request.get('/api/towers/summary')).json();
    expect(summary.tallCount).toBe(rows.filter(t => t.height_m > 100).length);
  });

  defect('GET unknown id returns 404', async ({ request }) => {
    const res = await request.get('/api/towers/999999');
    expect(res.status()).toBe(404);
  });

  defect('GET non-numeric id returns 400 or 404', async ({ request }) => {
    const res = await request.get('/api/towers/abc');
    expect([400, 404]).toContain(res.status());
  });

  defect('duplicate name is rejected with 409', async ({ request }) => {
    const name = uniqueName('Dup');
    const first = await request.post('/api/towers', { data: { name, height_m: 50, status: 'active' } });
    expect(first.status()).toBe(201);
    const dup = await request.post('/api/towers', { data: { name, height_m: 60, status: 'active' } });
    expect(dup.status()).toBe(409);
  });

  defect('duplicate create must not return a fake id of 0', async ({ request }) => {
    const res = await request.post('/api/towers', { data: { name: 'Alpha', height_m: 10, status: 'active' } });
    expect((await res.json()).id).not.toBe(0);
  });

  defect('missing name is rejected with 400', async ({ request }) => {
    const res = await request.post('/api/towers', { data: { height_m: 50, status: 'active' } });
    expect(res.status()).toBe(400);
  });

  defect('empty body is rejected with 400', async ({ request }) => {
    const res = await request.post('/api/towers', { data: {} });
    expect(res.status()).toBe(400);
  });

  defect('whitespace-only name is rejected with 400', async ({ request }) => {
    const res = await request.post('/api/towers', { data: { name: '   ', height_m: 50, status: 'active' } });
    expect(res.status()).toBe(400);
  });

  defect('negative height is rejected with 400', async ({ request }) => {
    const res = await request.post('/api/towers', { data: { name: uniqueName('Neg'), height_m: -5, status: 'active' } });
    expect(res.status()).toBe(400);
  });

  defect('zero height is rejected with 400', async ({ request }) => {
    const res = await request.post('/api/towers', { data: { name: uniqueName('Zero'), height_m: 0, status: 'active' } });
    expect(res.status()).toBe(400);
  });

  defect('non-numeric height is rejected with 400', async ({ request }) => {
    const res = await request.post('/api/towers', { data: { name: uniqueName('NaN'), height_m: 'abc', status: 'active' } });
    expect(res.status()).toBe(400);
  });

  defect('fractional height is rejected (column is INTEGER)', async ({ request }) => {
    const res = await request.post('/api/towers', { data: { name: uniqueName('Frac'), height_m: 100.5, status: 'active' } });
    expect(res.status()).toBe(400);
  });

  defect('invalid status value is rejected with 400', async ({ request }) => {
    const res = await request.post('/api/towers', { data: { name: uniqueName('Status'), height_m: 50, status: 'foo' } });
    expect(res.status()).toBe(400);
  });

  defect('malformed JSON returns 400, not 500', async ({ request }) => {
    const res = await request.post('/api/towers', {
      headers: { 'Content-Type': 'application/json' },
      data: '{bad json',
    });
    expect(res.status()).toBe(400);
  });
});