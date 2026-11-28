import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { APIError } from "better-auth/api";
import { nextCookies } from "better-auth/next-js";
import { eq } from "drizzle-orm";
import nodemailer from "nodemailer";
import { db } from "@/db";
import { accounts, sessions, users, verifications } from "@/db/schema";

async function dispatchResetPasswordEmail(to: string, url: string) {
  const host = process.env.SMTP_HOST;
  if (!host) {
    console.info(`[Invory Auth] Tautan reset password untuk ${to}: ${url}`);
    return;
  }

  const transporter = nodemailer.createTransport({
    host,
    port: Number(process.env.SMTP_PORT ?? 587),
    secure: process.env.SMTP_SECURE === "true",
    auth: process.env.SMTP_USER
      ? {
          user: process.env.SMTP_USER,
          pass: process.env.SMTP_PASS ?? "",
        }
      : undefined,
  });

  await transporter.sendMail({
    from: process.env.SMTP_FROM ?? "Invory <noreply@invory.local>",
    to,
    subject: "Reset Password Akun Invory",
    text: `Anda meminta reset password untuk akun Invory.\n\nBuka tautan berikut untuk membuat password baru:\n${url}\n\nTautan ini berlaku selama 1 jam.`,
  });
}

export const auth = betterAuth({
  baseURL: process.env.BETTER_AUTH_URL ?? "http://localhost:3000",
  secret: process.env.BETTER_AUTH_SECRET,
  database: drizzleAdapter(db, {
    provider: "pg",
    schema: {
      user: users,
      session: sessions,
      account: accounts,
      verification: verifications,
    },
  }),
  emailAndPassword: {
    enabled: true,
    disableSignUp: true,
    requireEmailVerification: false,
    minPasswordLength: 8,
    revokeSessionsOnPasswordReset: true,
    sendResetPassword: async ({ user, url }) => {
      await dispatchResetPasswordEmail(user.email, url);
    },
  },
  session: {
    expiresIn: 60 * 60 * 8, // 8 jam sesuai NF-3
    updateAge: 60 * 15,
  },
  user: {
    additionalFields: {
      roles: {
        type: "string[]",
        required: false,
        defaultValue: [],
        input: false,
      },
      active: {
        type: "boolean",
        required: false,
        defaultValue: true,
        input: false,
      },
    },
  },
  databaseHooks: {
    session: {
      create: {
        before: async (session) => {
          const foundUser = await db.query.users.findFirst({
            where: eq(users.id, session.userId),
            columns: { id: true, active: true },
          });
          if (!foundUser || !foundUser.active) {
            throw new APIError("FORBIDDEN", {
              message: "Akun Anda tidak aktif. Hubungi administrator.",
            });
          }
        },
      },
    },
  },
  plugins: [nextCookies()],
});

export type Session = typeof auth.$Infer.Session;
