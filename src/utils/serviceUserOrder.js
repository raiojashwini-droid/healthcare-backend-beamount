/** Keeps each service user's rows together across pages; rows without a service user come last. */
export const SERVICE_USER_ORDER = [
  { serviceUser: { firstName: 'asc' } },
  { serviceUser: { lastName: 'asc' } },
  { serviceUserId: 'asc' },
];
