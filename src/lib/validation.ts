import { z } from "zod";

export const DISPLAY_NAME_RE = /^[A-Za-z0-9_.]{3,30}$/;

export const emailSchema = z.string().trim().toLowerCase().email().max(254);
export const passwordSchema = z.string().min(8).max(128);
export const displayNameSchema = z.string().trim().regex(DISPLAY_NAME_RE);
export const fullNameSchema = z.string().trim().min(2).max(80);

/** E.164, for example +6281234567890. Indonesian local numbers (08...) are converted. */
export const phoneSchema = z
  .string()
  .trim()
  .transform((v) => v.replace(/[\s-]/g, ""))
  .transform((v) => (v.startsWith("08") ? `+62${v.slice(1)}` : v))
  .pipe(z.string().regex(/^\+[1-9]\d{7,14}$/));

const optional = <T extends z.ZodType>(schema: T) =>
  z.preprocess((v) => (typeof v === "string" && v.trim() === "" ? undefined : v), schema.optional());

export const registerSchema = z.object({
  name: fullNameSchema,
  displayName: displayNameSchema,
  email: emailSchema,
  password: passwordSchema,
  /** 18 or older (or parent's permission) and accepts the terms and privacy policy. */
  agree: z.boolean().refine(Boolean),
});

export const loginSchema = z.object({ email: emailSchema, password: z.string().min(1) });
export const forgotPasswordSchema = z.object({ email: emailSchema });
export const resetPasswordSchema = z
  .object({ password: passwordSchema, confirm: z.string() })
  .refine((v) => v.password === v.confirm, { path: ["confirm"], message: "mismatch" });

export const profileSchema = z.object({
  name: fullNameSchema,
  displayName: displayNameSchema,
  phone: optional(phoneSchema),
  city: optional(z.string().trim().max(60)),
});
export type ProfileInput = z.infer<typeof profileSchema>;

export const changePasswordSchema = z
  .object({ currentPassword: z.string().min(1), newPassword: passwordSchema, confirm: z.string() })
  .refine((v) => v.newPassword === v.confirm, { path: ["confirm"], message: "mismatch" });

export const changeEmailSchema = z.object({ newEmail: emailSchema });
