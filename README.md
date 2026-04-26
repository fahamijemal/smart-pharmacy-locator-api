# Smart Pharmacy API — Production Backend v1.0

**Smart Pharmacy Locator & Price Comparison System** — a production-ready modular monolith API built with Node.js 20, Express 4, TypeScript 5, and Supabase (PostgreSQL 15 + PostGIS).

---

## Quick Start

```bash
# 1. Clone / unzip and enter
cd smart-pharmacy-api

# 2. Copy env template and fill in your Supabase credentials
cp .env.example .env

# 3. Run the full DB schema in Supabase SQL Editor
#    → src/database/schema.sql

# 4. Install and run
npm install
npm run dev        # hot-reload dev server → http://localhost:3001
```

### View the API Docs

After `npm run dev` open **http://localhost:3001/api-docs** for the full interactive Swagger UI.

The raw OpenAPI 3.0 JSON spec is at **http://localhost:3001/api-docs.json**.

---

## Stack

| Layer | Technology |
|---|---|
| Runtime | Node.js 20 LTS |
| Framework | Express 4.x + TypeScript 5.x |
| Database | Supabase (PostgreSQL 15 + PostGIS) |
| Auth | Supabase Auth (JWT RS256) + Row Level Security |
| Realtime | Supabase Realtime WebSocket channels |
| Validation | Zod (all inputs) |
| Rate Limiting | express-rate-limit (tiered per route) |
| Logging | Pino structured JSON + pino-pretty (dev) |
| Error Tracking | Sentry |
| API Docs | OpenAPI 3.0 + Swagger UI |
| Testing | Vitest + Supertest |

---

## Project Structure

```
src/
├── app.ts                       # Express app factory (middlewares + routes)
├── server.ts                    # HTTP server + graceful shutdown
├── config/
│   ├── env.ts                   # Zod-validated environment config
│   ├── supabase.ts              # Supabase anon + service role clients
│   ├── logger.ts                # Pino logger setup
│   ├── sentry.ts                # Sentry init
│   └── swagger.ts               # Full OpenAPI 3.0 spec + Swagger UI setup
├── middleware/
│   ├── auth.ts                  # JWT auth (Supabase verifyJWT)
│   ├── roleGuard.ts             # Role-based access control
│   ├── validate.ts              # Zod request validation
│   ├── rateLimiter.ts           # Tiered rate limiters
│   ├── upload.ts                # Multer file upload (2MB avatar / 5MB logo)
│   ├── requestId.ts             # X-Request-ID header
│   └── errorHandler.ts          # Global error + 404 handlers
├── modules/
│   ├── auth/                    # Register, login, OTP, refresh, password reset
│   ├── users/                   # Profile CRUD + avatar upload
│   ├── pharmacies/              # Nearby search (Haversine/PostGIS), registration
│   ├── medicines/               # Full-text search (GIN), listing, price comparison
│   ├── inventory/               # Pharmacy stock & price management
│   ├── notifications/           # Watchlist + notification inbox
│   └── admin/                   # User/pharmacy/medicine management + stats
├── types/index.ts               # All shared TypeScript interfaces
├── utils/
│   ├── response.ts              # Standardised API response helpers
│   ├── pagination.ts            # Pagination builders
│   └── slug.ts                  # URL-safe slug generation
└── database/
    ├── schema.sql               # Complete DDL — tables, indexes, triggers, RLS, PostGIS
    └── seed.ts                  # Dev seed data (categories, medicines, admin user)
```

---

## Supabase Setup

1. Create a new Supabase project at [supabase.com](https://supabase.com)
2. Enable PostGIS: **Database → Extensions → postgis**
3. Run `src/database/schema.sql` in the **SQL Editor**
4. Copy credentials from **Project Settings → API**

---

## Environment Variables

```env
# ─── SUPABASE ──────────────────────────────────────────────────────────────
SUPABASE_URL=https://xxxx.supabase.co
SUPABASE_ANON_KEY=eyJ...
SUPABASE_SERVICE_ROLE_KEY=eyJ...    # NEVER expose to clients

# ─── SERVER ────────────────────────────────────────────────────────────────
PORT=3001
NODE_ENV=development
CORS_ORIGIN=http://localhost:3000
API_BASE_URL=http://localhost:3001

# ─── MONITORING ────────────────────────────────────────────────────────────
SENTRY_DSN=https://xxxx@sentry.io/xxxx   # optional
LOG_LEVEL=debug                           # debug | info | warn | error

# ─── STORAGE BUCKETS ───────────────────────────────────────────────────────
SUPABASE_STORAGE_BUCKET_AVATARS=avatars
SUPABASE_STORAGE_BUCKET_LOGOS=pharmacy-logos
SUPABASE_STORAGE_BUCKET_MEDICINES=medicine-images
```

---

## All Endpoints

All routes prefixed with `/api/v1`. Protected routes require `Authorization: Bearer <token>`.

### Auth
| Method | Path | Auth | Description |
|---|---|---|---|
| POST | `/auth/register` | Public | Register patient or pharmacy_staff |
| POST | `/auth/login` | Public | Email+password or phone+OTP |
| POST | `/auth/logout` | JWT | Revoke session |
| POST | `/auth/refresh` | Public | Refresh access token |
| POST | `/auth/forgot-password` | Public | Send reset email |
| POST | `/auth/reset-password` | Public | Complete reset |
| POST | `/auth/send-otp` | Public | Send SMS OTP |

### Users
| Method | Path | Auth | Description |
|---|---|---|---|
| GET | `/users/me` | JWT | Get own profile |
| PUT | `/users/me` | JWT | Update profile |
| POST | `/users/me/avatar` | JWT | Upload avatar |
| DELETE | `/users/me` | JWT | Soft-delete account |

### Pharmacies
| Method | Path | Auth | Description |
|---|---|---|---|
| GET | `/pharmacies/nearby` | JWT | Geo-radius pharmacy search |
| GET | `/pharmacies/:id` | JWT | Pharmacy details |
| POST | `/pharmacies` | JWT (staff) | Register pharmacy → pending |
| PUT | `/pharmacies/:id` | JWT (owner) | Update pharmacy |
| POST | `/pharmacies/:id/logo` | JWT (owner) | Upload logo |

### Medicines
| Method | Path | Auth | Description |
|---|---|---|---|
| GET | `/medicines/search?q=` | JWT | Full-text search (GIN tsvector) |
| GET | `/medicines` | JWT | Browse all medicines |
| GET | `/medicines/categories` | JWT | List categories |
| GET | `/medicines/:id` | JWT | Medicine details |
| GET | `/medicines/:id/availability` | JWT | Cross-pharmacy price comparison |

### Inventory
| Method | Path | Auth | Description |
|---|---|---|---|
| GET | `/pharmacies/:id/inventory` | JWT (owner/admin) | List inventory |
| POST | `/pharmacies/:id/inventory` | JWT (owner) | Add medicine |
| PATCH | `/pharmacies/:id/inventory/:inv_id` | JWT (owner) | Update price/stock |
| POST | `/pharmacies/:id/inventory/bulk` | JWT (owner) | Bulk upsert (max 100) |
| DELETE | `/pharmacies/:id/inventory/:inv_id` | JWT (owner) | Remove item |

### Watchlist & Notifications
| Method | Path | Auth | Description |
|---|---|---|---|
| GET | `/watchlist` | JWT | Get watchlist |
| POST | `/watchlist` | JWT | Add to watchlist |
| DELETE | `/watchlist/:id` | JWT | Remove from watchlist |
| GET | `/notifications` | JWT | Notification inbox |
| PATCH | `/notifications/:id/read` | JWT | Mark as read |
| PATCH | `/notifications/read-all` | JWT | Mark all as read |

### Admin
| Method | Path | Auth | Description |
|---|---|---|---|
| GET | `/admin/users` | Admin | List all users |
| PATCH | `/admin/users/:id` | Admin | Update role/status |
| GET | `/admin/pharmacies` | Admin | All pharmacies (any status) |
| PATCH | `/admin/pharmacies/:id/approve` | Admin | Approve pharmacy |
| PATCH | `/admin/pharmacies/:id/reject` | Admin | Reject with reason |
| PATCH | `/admin/pharmacies/:id/suspend` | Admin | Suspend pharmacy |
| GET | `/admin/medicines` | Admin | All medicines inc. inactive |
| POST | `/admin/medicines` | Admin | Create medicine |
| PUT | `/admin/medicines/:id` | Admin | Update medicine |
| GET | `/admin/stats` | Admin | Dashboard statistics |
| GET | `/admin/activity` | Admin | Activity feed |

---

## Response Envelope

```json
// ✅ Success
{
  "success": true,
  "data": { ... },
  "message": "Operation successful",
  "meta": { "total": 120, "page": 1, "limit": 20, "totalPages": 6, "hasNextPage": true, "hasPrevPage": false }
}

// ❌ Error
{
  "success": false,
  "data": null,
  "error": "VALIDATION_ERROR",
  "message": "Validation failed",
  "details": [ { "field": "email", "message": "Invalid email format" } ]
}
```

---

## Rate Limits

| Route | Window | Max |
|---|---|---|
| POST /auth/login, /register | 15 min | 10 |
| POST /auth/forgot-password | 60 min | 3 per email |
| GET /medicines/search | 1 min | 60 |
| GET /pharmacies/nearby | 1 min | 60 |
| POST/PATCH /inventory | 1 min | 30 |
| All other authenticated | 1 min | 120 |

---

## Key Architecture Decisions

- **Modular monolith** — each domain is a self-contained `service → controller → routes → schemas` module
- **PostGIS** — `find_pharmacies_with_medicine` RPC handles geo-radius + price sort in a single SQL call
- **DB triggers** — `notify_inventory_watchers` fires on `UPDATE inventory`, creating notifications without any app-level polling
- **Row Level Security** — applied on all tables; even if the app is bypassed, data is secured at the database level
- **Soft deletes** — `is_active` / `status` fields rather than hard DELETE on critical entities
- **Supabase Realtime** — inventory changes and new notifications are broadcast instantly to subscribed frontend clients

---

## Testing

```bash
npm test                # run all tests
npm run test:coverage   # coverage report
```

---

## Deployment

### Railway / Render

```
Build: npm run build
Start: npm start
```

Set all env vars from `.env.example`. Set `NODE_ENV=production`.

### Docker

```dockerfile
FROM node:20-alpine
WORKDIR /app
COPY package*.json ./
RUN npm ci --only=production
COPY dist/ ./dist/
EXPOSE 3001
CMD ["node", "dist/server.js"]
```
