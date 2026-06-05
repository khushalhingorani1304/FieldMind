import Google from "next-auth/providers/google";
import Credentials from "next-auth/providers/credentials";
import bcrypt from "bcryptjs";
import type { NextAuthConfig } from "next-auth";
import { db } from "@/lib/db";

export default {
    providers: [
        Google({
            clientId: process.env.AUTH_GOOGLE_ID,
            clientSecret: process.env.AUTH_GOOGLE_SECRET,
        }),
        Credentials({
            name: "credentials",
            credentials: {
                email: { label: "Email", type: "email" },
                password: { label: "Password", type: "password" },
            },
            async authorize(credentials) {
                if (!credentials?.email || !credentials?.password) {
                    return null;
                }

                const email = credentials.email as string;
                const password = credentials.password as string;

                const user = await db.user.findUnique({
                    where: { email },
                });

                if (!user || !user.hashedPassword) {
                    return null;
                }

                const isPasswordValid = await bcrypt.compare(
                    password,
                    user.hashedPassword
                );

                if (!isPasswordValid) {
                    return null;
                }

                return {
                    id: user.id,
                    name: user.name,
                    email: user.email,
                    image: user.image,
                };
            },
        }),
    ],
    pages: {
        signIn: "/auth/signin",
        error: "/auth/error",
    },
    callbacks: {
        async jwt({ token, user, trigger, session }) {
            if (user) {
                token.id = user.id;
            }

            // Fetch/refresh plan on initial sign-in or when session.update() is called
            if (user || trigger === "update") {
                const userId = (user?.id ?? token.id) as string | undefined;
                if (userId) {
                    const dbUser = await db.user.findUnique({
                        where: { id: userId },
                        select: { plan: true },
                    });
                    if (dbUser) {
                        token.plan = dbUser.plan;
                    } else if (trigger === "update" && session?.plan) {
                        // Fallback: use plan passed from client if DB lookup fails
                        token.plan = session.plan;
                    }
                }
            }

            return token;
        },
        async session({ session, token }) {
            if (token && session.user) {
                session.user.id = token.id as string;
                (session.user as unknown as Record<string, unknown>).plan = token.plan;
            }
            return session;
        },
    },
} satisfies NextAuthConfig;
