import { z } from 'zod';
import { dateOnlySchema, hasAnyMutableField, optionalNullableString } from './common.js';

const MAX_RANGE_DAYS = 42;

const timeSchema = z.string().trim().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Time must be in HH:MM format.');
const atLeastOne = [(d) => hasAnyMutableField(d), { message: 'At least one field must be provided to update.' }];

const checkRange = (d, ctx) => {
  const days = (d.to - d.from) / 86400000;
  if (days < 0) {
    ctx.addIssue({ code: 'custom', path: ['to'], message: 'To date must be on or after the From date.' });
  } else if (days >= MAX_RANGE_DAYS) {
    ctx.addIssue({ code: 'custom', path: ['to'], message: `Date range cannot exceed ${MAX_RANGE_DAYS} days.` });
  }
};
const range = { from: dateOnlySchema('From date'), to: dateOnlySchema('To date') };
const serviceId = z.string().uuid('Service is required.');

export const rotaIdParamSchema = z.object({ id: z.string().uuid('Invalid ID.') });

export const createServiceSchema = z.object({
  name: z.string().trim().min(2, 'Service name is required.').max(120),
});
export const updateServiceSchema = createServiceSchema
  .extend({ isActive: z.boolean() })
  .partial()
  .refine(...atLeastOne);

const shiftTypeFields = z.object({
  name: z.string().trim().min(2, 'Shift name is required.').max(60),
  startTime: timeSchema,
  endTime: timeSchema,
  breakMinutes: z.number().int().min(0).max(480, 'Break must be 480 minutes or less.'),
  countsTowardHours: z.boolean(),
});
export const createShiftTypeSchema = shiftTypeFields.extend({
  breakMinutes: shiftTypeFields.shape.breakMinutes.default(0),
  countsTowardHours: z.boolean().default(true),
});
export const updateShiftTypeSchema = shiftTypeFields
  .extend({ isActive: z.boolean() })
  .partial()
  .refine(...atLeastOne);

export const listShiftsQuerySchema = z.object({ serviceId, ...range }).superRefine(checkRange);
export const publishRotaSchema = z.object({ serviceId, ...range }).superRefine(checkRange);
export const myRotaQuerySchema = z.object(range).superRefine(checkRange);

const staffId = z
  .union([z.literal(''), z.null(), z.string().uuid('Invalid staff member.')])
  .optional()
  .transform((v) => (v === '' ? null : v));

export const createShiftSchema = z.object({
  serviceId,
  shiftTypeId: z.string().uuid('Shift type is required.'),
  date: dateOnlySchema('Date'),
  staffId,
  role: optionalNullableString(100),
  notes: optionalNullableString(500),
});
export const updateShiftSchema = z
  .object({
    shiftTypeId: z.string().uuid().optional(),
    date: dateOnlySchema('Date').optional(),
    staffId,
    role: optionalNullableString(100),
    notes: optionalNullableString(500),
  })
  .refine(...atLeastOne);
