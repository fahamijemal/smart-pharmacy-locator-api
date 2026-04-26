import { z } from 'zod';

export const UpdateProfileSchema = z.object({
  body: z.object({
    full_name: z.string().min(2).max(100).optional(),
    phone: z
      .string()
      .regex(/^\+[1-9]\d{1,14}$/, 'Phone must be in E.164 format')
      .optional(),
    avatar_url: z.string().url().optional(),
    preferences: z
      .object({
        notifications: z.boolean().optional(),
        default_radius_km: z.number().int().min(1).max(50).optional(),
      })
      .optional(),
  }),
});
