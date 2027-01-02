import { z } from 'zod';

export const BODY_MARK_TYPES = [
  'BRUISE',
  'CUT',
  'GRAZE',
  'SCRATCH',
  'BURN',
  'BITE',
  'SWELLING',
  'RASH',
  'PRESSURE_SORE',
  'SCAR_OR_MARK',
  'OTHER',
];

/** Marks placed on the body map. x and y are percentages of the figure. No marks is saved as no body map. */
export const bodyMapSchema = z
  .array(
    z.object({
      view: z.enum(['FRONT', 'BACK']),
      x: z.number().min(0).max(100),
      y: z.number().min(0).max(100),
      region: z.string().trim().min(2).max(60),
      type: z.enum(BODY_MARK_TYPES),
      note: z.string().trim().max(300, 'Body map note must be 300 characters or less.').default(''),
    })
  )
  .max(30, 'A body map can have up to 30 marks.')
  .nullish()
  .transform((marks) => (marks?.length ? marks : undefined));
