import { z } from 'zod';
import { dateOnlySchema, optionalNullableDate, optionalNullableString } from './common.js';

const LEVELS = ['LOW', 'MEDIUM', 'HIGH'];
export const NOTIFICATION_TYPES = ['SAFEGUARDING', 'CQC', 'LOCAL_AUTHORITY', 'PUBLIC_HEALTH', 'RIDDOR', 'OTHER'];
export const REVIEW_TYPES = ['POST_INCIDENT', 'LEARNING'];
const NOTIFICATION_STATUSES = ['TO_SEND', 'SENT', 'CLOSED'];

const text = (label, min, max) =>
  z
    .string({ required_error: `${label} is required.` })
    .trim()
    .min(min, min > 1 ? `${label} must be at least ${min} characters.` : `${label} is required.`)
    .max(max, `${label} must be ${max} characters or less.`);
const unique = (list) => [...new Set(list)];
const staffIds = z.array(z.string().uuid()).max(30).default([]).transform(unique);
const ticks = (values) => z.array(z.enum(values)).default([]).transform(unique);
const level = (message) => z.enum(LEVELS, { errorMap: () => ({ message }) });
const yesNo = (message) => z.boolean({ required_error: message, invalid_type_error: message });
const requireIf = (ctx, needed, value, path, message) => {
  if (needed && !value) ctx.addIssue({ code: 'custom', path: [path], message });
};

export const debriefStaffIdsSchema = staffIds;

export const serviceUserDebriefSchema = z.object({
  suDebriefNotes: text('Debrief notes', 5, 4000),
  suDebriefSupport: optionalNullableString(4000),
});

export const createRestraintSchema = z
  .object({
    occurredAt: z
      .string({ required_error: 'Date and time of incident is required.' })
      .refine((v) => !Number.isNaN(Date.parse(v)), 'Invalid date/time value.')
      .transform((v) => new Date(v)),
    locations: ticks(['BEDROOM', 'LOUNGE', 'DINING_ROOM', 'HALLWAY', 'OFFICE', 'CLASSROOM', 'WASHROOM', 'KITCHEN', 'OTHER']),
    locationOther: optionalNullableString(200),
    reasons: ticks(['HARM_TO_SELF', 'HARM_TO_OTHERS', 'DAMAGE_TO_PROPERTY', 'OTHER']),
    reasonOther: optionalNullableString(1000),
    deEscalationUsed: yesNo('Select Yes or No for verbal reasoning/de-escalation.'),
    deEscalationDetails: optionalNullableString(4000),
    weaponsInvolved: yesNo('Select Yes or No for weapons.'),
    weaponTypes: ticks(['KNIFE', 'GLASS_CUP', 'STICK', 'BOTTLE', 'SCREWDRIVER', 'OTHER']),
    weaponOther: optionalNullableString(200),
    riskLevel: level('Rate the risk posed.'),
    forceLevel: level('Rate the amount of force applied.'),
    feelings: optionalNullableString(4000),
    techniques: ticks([
      'DISENGAGEMENT',
      'SEATED',
      'STANDING',
      'SUPINE',
      'PRONE',
      'TAKEDOWN_PRONE',
      'TAKEDOWN_SUPINE',
    ]),
    otherStaffIds: staffIds,
    otherPeople: optionalNullableString(500),
    staffInjuries: optionalNullableString(4000),
    personInjuries: optionalNullableString(4000),
    statement: text('Your statement', 10, 10000),
    primaryRole: z.enum(['RIGHT_ARM', 'LEFT_ARM', 'SUPERVISING']).nullish(),
    details: optionalNullableString(10000),
    signature: text('Signature', 2, 120),
  })
  .superRefine((d, ctx) => {
    requireIf(ctx, true, d.locations.length, 'locations', 'Select the location of the incident.');
    requireIf(ctx, d.locations.includes('OTHER'), d.locationOther, 'locationOther', 'Please specify the other location.');
    requireIf(ctx, true, d.reasons.length, 'reasons', 'Select why it was necessary to restrain.');
    requireIf(ctx, d.reasons.includes('OTHER'), d.reasonOther, 'reasonOther', 'Please specify the other reason.');
    requireIf(ctx, d.weaponsInvolved, d.weaponTypes.length, 'weaponTypes', 'Select the type of weapon involved.');
    requireIf(ctx, d.weaponsInvolved && d.weaponTypes.includes('OTHER'), d.weaponOther, 'weaponOther', 'Please specify the other weapon.');
    requireIf(ctx, true, d.techniques.length, 'techniques', 'Select the technique or position used.');
  })
  .transform((d) => ({
    ...d,
    locationOther: d.locations.includes('OTHER') ? d.locationOther : null,
    reasonOther: d.reasons.includes('OTHER') ? d.reasonOther : null,
    weaponTypes: d.weaponsInvolved ? d.weaponTypes : [],
    weaponOther: d.weaponsInvolved && d.weaponTypes.includes('OTHER') ? d.weaponOther : null,
  }));

export const signOffRestraintSchema = z.object({ signOffComments: optionalNullableString(4000) });

/* ---------- Spot checks ---------- */

const time = (label) => z.string().trim().regex(/^([01]\d|2[0-3]):[0-5]\d$/, `${label} is required.`);
const boxes = (...keys) => z.object(Object.fromEntries(keys.map((k) => [k, z.string().trim().max(4000, 'Each box must be 4000 characters or less.').default('')])));
const table = (rows, ...columns) =>
  z.object(Object.fromEntries(rows.map((r) => [r, boxes(...columns).default({})]))).default({});

const STAFF_ROWS = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i'].map((k) => `staff_${k}`);
const PEOPLE_ROWS = ['a', 'b', 'c', 'd'].map((k) => `people_${k}`);

export const spotCheckQuerySchema = z.object({ serviceUserId: z.string().uuid('Service user is required.') });

export const updateSpotCheckSchema = z
  .object({
    visitDate: dateOnlySchema('Date of visit'),
    arrivalTime: time('Arrival time'),
    departureTime: time('Time of departure'),
    careStaffIds: staffIds,
    careStaffOther: optionalNullableString(300),
    summary: table(['discussion', 'practice', 'checks'], 'task', 'observations', 'comments'),
    assessment: table([...STAFF_ROWS, ...PEOPLE_ROWS], 'satisfactory', 'improvements', 'concerns'),
    comments: optionalNullableString(4000),
    actions: optionalNullableString(4000),
    supervisorSignature: text('Visiting supervisor/manager signature', 2, 120),
    staffSignature: optionalNullableString(120),
    personSignature: optionalNullableString(120),
  })
  .superRefine((d, ctx) =>
    requireIf(ctx, true, d.careStaffIds.length || d.careStaffOther, 'careStaffIds', 'Add the care staff at the time of visit.')
  );
export const createSpotCheckSchema = z.intersection(spotCheckQuerySchema, updateSpotCheckSchema);

/* ---------- Safety Incident Response Framework ---------- */

const paging = {
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(20),
};

export const listSafetyIncidentsQuerySchema = z.object({
  view: z.enum(['ALL', 'AWAITING_SIGN_OFF', 'SIGNED_OFF']).default('ALL'),
  search: z.string().trim().max(100).optional(),
  ...paging,
});

export const listNotificationsQuerySchema = z.object({
  type: z.enum(NOTIFICATION_TYPES).optional(),
  status: z.enum(NOTIFICATION_STATUSES).optional(),
  ...paging,
});

const notificationFields = {
  type: z.enum(NOTIFICATION_TYPES, { errorMap: () => ({ message: 'Select who was notified.' }) }),
  otherType: optionalNullableString(120),
  status: z.enum(NOTIFICATION_STATUSES).default('TO_SEND'),
  sentOn: optionalNullableDate('Date sent'),
  reference: optionalNullableString(120),
  details: optionalNullableString(4000),
  outcome: optionalNullableString(4000),
};
const checkNotification = (d, ctx) => {
  requireIf(ctx, d.type === 'OTHER', d.otherType, 'otherType', 'Please specify who was notified.');
  requireIf(ctx, d.status !== 'TO_SEND', d.sentOn, 'sentOn', 'Add the date it was sent.');
};
export const createNotificationSchema = z
  .object({
    ...notificationFields,
    incidentId: z.string().uuid().nullish(),
    serviceUserId: z.string().uuid().nullish(),
  })
  .superRefine(checkNotification);
export const updateNotificationSchema = z.object(notificationFields).superRefine(checkNotification);

const REVIEW_FIELDS = {
  POST_INCIDENT: ['whatHappened', 'wentWell', 'improve', 'actions'],
  LEARNING: [
    'whatHappened',
    'person',
    'staff',
    'team',
    'task',
    'environment',
    'organisation',
    'wentWell',
    'learning',
    'actions',
  ],
};
export const reviewParamsSchema = z.object({ id: z.string().uuid('Invalid record ID.'), type: z.enum(REVIEW_TYPES) });
export const saveReviewSchema = z.object({
  content: boxes(...new Set(Object.values(REVIEW_FIELDS).flat())),
  complete: z.boolean().default(false),
});
export const pickReviewContent = (type, content) => Object.fromEntries(REVIEW_FIELDS[type].map((k) => [k, content[k]]));
