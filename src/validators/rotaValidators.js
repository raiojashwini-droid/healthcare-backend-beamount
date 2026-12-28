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

const optionalId = z
  .union([z.literal(''), z.null(), z.string().uuid('Invalid selection.')])
  .optional()
  .transform((v) => (v === '' ? null : v));

export const createShiftSchema = z.object({
  serviceId,
  shiftTypeId: z.string().uuid('Shift type is required.'),
  date: dateOnlySchema('Date'),
  staffId: optionalId,
  role: optionalNullableString(100),
  notes: optionalNullableString(500),
});
export const updateShiftSchema = z
  .object({
    shiftTypeId: z.string().uuid().optional(),
    date: dateOnlySchema('Date').optional(),
    staffId: optionalId,
    role: optionalNullableString(100),
    notes: optionalNullableString(500),
  })
  .refine(...atLeastOne);

export const saveStaffingSchema = z.object({
  items: z
    .array(z.object({ shiftTypeId: z.string().uuid(), minStaff: z.number().int().min(0).max(50, 'Minimum staff must be 50 or less.') }))
    .min(1)
    .max(50),
});
export const staffCheckQuerySchema = z.object({
  date: dateOnlySchema('Date'),
  shiftTypeId: z.string().uuid('Shift type is required.'),
  shiftId: z.string().uuid().optional(),
});
export const dashboardQuerySchema = z.object({ date: dateOnlySchema('Date') });

const MAX_REQUEST_DAYS = 366;
const requestDates = { startDate: dateOnlySchema('Start date'), endDate: dateOnlySchema('End date') };
const checkRequestDates = (d, ctx) => {
  if (!d.startDate || !d.endDate) return;
  const days = (d.endDate - d.startDate) / 86400000;
  if (days < 0) {
    ctx.addIssue({ code: 'custom', path: ['endDate'], message: 'End date must be on or after the start date.' });
  } else if (days >= MAX_REQUEST_DAYS) {
    ctx.addIssue({ code: 'custom', path: ['endDate'], message: 'A request cannot be longer than a year.' });
  }
};
const absenceType = z.enum(['ANNUAL_LEAVE', 'SICKNESS', 'OTHER_ABSENCE']);
const notes = optionalNullableString(500);

export const createMyRequestSchema = z
  .discriminatedUnion('type', [
    z.object({ type: z.literal('ANNUAL_LEAVE'), ...requestDates, notes }),
    z.object({ type: z.literal('SICKNESS'), ...requestDates, notes }),
    z.object({ type: z.literal('OTHER_ABSENCE'), ...requestDates, notes }),
    ...['AVAILABLE', 'PREFERRED', 'UNAVAILABLE'].map((type) =>
      z.object({
        type: z.literal(type),
        ...requestDates,
        weekdays: z.array(z.number().int().min(1).max(7)).max(7).default([]),
        shiftTypeId: optionalId,
        notes,
      })
    ),
    z.object({
      type: z.literal('SWAP'),
      shiftId: z.string().uuid(),
      withStaffId: z.string().uuid('Please choose a staff member.'),
      returnShiftId: optionalId,
      notes,
    }),
  ])
  .superRefine(checkRequestDates);
export const recordAbsenceSchema = z
  .object({ staffId: z.string().uuid('Staff member is required.'), type: absenceType, ...requestDates, notes })
  .superRefine(checkRequestDates);
export const listRequestsQuerySchema = z.object({
  view: z.enum(['pending', 'absences', 'swaps', 'availability']).default('pending'),
});
export const decideRequestSchema = z.object({
  status: z.enum(['APPROVED', 'DECLINED', 'CANCELLED']),
  decisionNote: notes,
});
