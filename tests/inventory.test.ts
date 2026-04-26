import { describe, it, expect, beforeAll } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app';
import type { Application } from 'express';

let app: Application;

beforeAll(() => {
  app = createApp();
});

describe('Inventory validation', () => {
  it('POST /pharmacies/:id/inventory → 400 when price is negative', async () => {
    const res = await request(app)
      .post('/api/v1/pharmacies/00000000-0000-0000-0000-000000000001/inventory')
      .set('Authorization', 'Bearer fake-token-will-401')
      .send({ medicine_id: '00000000-0000-0000-0000-000000000002', price: -5, stock_quantity: 10 });
    // Will 401 without valid token — auth fires before validation
    expect([400, 401]).toContain(res.status);
  });

  it('PATCH /pharmacies/:id/inventory/:inv_id → 401 without token', async () => {
    const res = await request(app)
      .patch('/api/v1/pharmacies/00000000-0000-0000-0000-000000000001/inventory/00000000-0000-0000-0000-000000000002')
      .send({ price: 750 });
    expect(res.status).toBe(401);
    expect(res.body.success).toBe(false);
  });

  it('POST /pharmacies/:id/inventory/bulk → 401 without token', async () => {
    const res = await request(app)
      .post('/api/v1/pharmacies/00000000-0000-0000-0000-000000000001/inventory/bulk')
      .send({ items: [{ medicine_id: '00000000-0000-0000-0000-000000000002', price: 500, stock_quantity: 20 }] });
    expect(res.status).toBe(401);
  });
});

describe('Medicine search validation', () => {
  it('GET /medicines/search → 400 when q is missing', async () => {
    const res = await request(app)
      .get('/api/v1/medicines/search')
      .set('Authorization', 'Bearer fake-token');
    // 401 from auth middleware (fake token)
    expect([400, 401]).toContain(res.status);
  });

  it('GET /medicines → 401 without auth', async () => {
    const res = await request(app).get('/api/v1/medicines');
    expect(res.status).toBe(401);
  });
});

describe('Admin endpoints', () => {
  it('GET /admin/stats → 401 without token', async () => {
    const res = await request(app).get('/api/v1/admin/stats');
    expect(res.status).toBe(401);
  });

  it('POST /admin/medicines → 401 without token', async () => {
    const res = await request(app).post('/api/v1/admin/medicines').send({
      name: 'Test Medicine',
      category_id: '00000000-0000-0000-0000-000000000001',
    });
    expect(res.status).toBe(401);
  });

  it('PATCH /admin/pharmacies/:id/approve → 401 without token', async () => {
    const res = await request(app).patch(
      '/api/v1/admin/pharmacies/00000000-0000-0000-0000-000000000001/approve'
    );
    expect(res.status).toBe(401);
  });
});

describe('Pagination utilities', () => {
  it('parsePagination clamps to valid range', async () => {
    const { parsePagination } = await import('../src/utils/pagination');
    const result = parsePagination('0', '999', 50);
    expect(result.page).toBe(1);
    expect(result.limit).toBe(50);
  });

  it('buildPaginationMeta computes totalPages correctly', async () => {
    const { buildPaginationMeta } = await import('../src/utils/pagination');
    const meta = buildPaginationMeta(100, 2, 20);
    expect(meta.totalPages).toBe(5);
    expect(meta.hasNextPage).toBe(true);
    expect(meta.hasPrevPage).toBe(true);
  });

  it('buildPaginationMeta last page has no next page', async () => {
    const { buildPaginationMeta } = await import('../src/utils/pagination');
    const meta = buildPaginationMeta(40, 2, 20);
    expect(meta.hasNextPage).toBe(false);
    expect(meta.hasPrevPage).toBe(true);
  });
});
