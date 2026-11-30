import { z } from 'zod';

export const emailSchema = z.string().trim().toLowerCase().email('Enter a valid email address');
export const passwordSchema = z
  .string()
  .min(8, 'Use at least 8 characters')
  .regex(/[A-Za-z]/, 'Include at least one letter')
  .regex(/[0-9]/, 'Include at least one number');
export const displayNameSchema = z.string().trim().min(1, 'Enter your name').max(60, 'Keep it under 60 characters');

export const signInSchema = z.object({
  email: emailSchema,
  password: z.string().min(1, 'Enter your password'),
});

export const signUpSchema = z.object({
  displayName: displayNameSchema,
  email: emailSchema,
  password: passwordSchema,
});

export const householdNameSchema = z.string().trim().min(1, 'Name your household').max(60, 'Keep it under 60 characters');
export const titleSchema = z.string().trim().min(1, 'Add a title').max(120, 'Keep it under 120 characters');
export const inviteCodeSchema = z
  .string()
  .transform((s) => s.toUpperCase().replace(/[^A-Z0-9]/g, ''))
  .pipe(z.string().length(12, 'Invitation codes are 12 characters'));

export type FieldErrors<T> = Partial<Record<keyof T, string>>;

/** Validates input with a schema and returns either data or per-field messages. */
export function validate<S extends z.ZodType>(
  schema: S,
  input: unknown,
): { ok: true; data: z.output<S> } | { ok: false; errors: Record<string, string> } {
  const result = schema.safeParse(input);
  if (result.success) return { ok: true, data: result.data };
  const errors: Record<string, string> = {};
  for (const issue of result.error.issues) {
    const key = issue.path.length ? String(issue.path[0]) : '_';
    if (!errors[key]) errors[key] = issue.message;
  }
  return { ok: false, errors };
}
