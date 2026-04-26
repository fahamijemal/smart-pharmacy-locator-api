import { z } from 'zod';

const operatingHoursSchema = z.object({
  mon: z.object({ open: z.string(), close: z.string(), closed: z.boolean() }),
  tue: z.object({ open: z.string(), close: z.string(), closed: z.boolean() }),
  wed: z.object({ open: z.string(), close: z.string(), closed: z.boolean() }),
  thu: z.object({ open: z.string(), close: z.string(), closed: z.boolean() }),
  fri: z.object({ open: z.string(), close: z.string(), closed: z.boolean() }),
  sat: z.object({ open: z.string(), close: z.string(), closed: z.boolean() }),
  sun: z.object({ open: z.string(), close: z.string(), closed: z.boolean() }),
});

export const CreatePharmacySchema = z.object({
  body: z.object({
    name: z.string().min(2).max(150),
    address: z.string().min(5),
    city: z.string().min(1),
    state: z.string().optional(),
    country: z.string().default('NG'),
    latitude: z.number().min(-90).max(90),
    longitude: z.number().min(-180).max(180),
    phone: z.string().min(6),
    email: z.string().email().optional(),
    website: z.string().url().optional(),
    operating_hours: operatingHoursSchema,
  }),
});

export const UpdatePharmacySchema = z.object({
  params: z.object({ id: z.string().uuid() }),
  body: z.object({
    name: z.string().min(2).max(150).optional(),
    address: z.string().min(5).optional(),
    city: z.string().min(1).optional(),
    state: z.string().optional(),
    latitude: z.number().min(-90).max(90).optional(),
    longitude: z.number().min(-180).max(180).optional(),
    phone: z.string().min(6).optional(),
    email: z.string().email().optional(),
    website: z.string().url().optional(),
    operating_hours: operatingHoursSchema.optional(),
  }),
});

export const NearbyQuerySchema = z.object({
  query: z.object({
    lat: z.string().transform(Number).pipe(z.number().min(-90).max(90)),
    lng: z.string().transform(Number).pipe(z.number().min(-180).max(180)),
    radius: z.string().transform(Number).pipe(z.number().min(0.5).max(50)).optional().default('5'),
    city: z.string().optional(),
    page: z.string().transform(Number).optional().default('1'),
    limit: z.string().transform(Number).pipe(z.number().max(50)).optional().default('20'),
  }),
});

export const PharmacyIdSchema = z.object({
  params: z.object({ id: z.string().uuid() }),
});
