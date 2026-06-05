import NextAuth from "next-auth";
import Google from "next-auth/providers/google";

// Edge-compatible config (no Prisma, no bcrypt)
// Only Google provider here since Credentials requires DB lookup
const { auth } = NextAuth({
    providers: [
        Google({
            clientId: process.env.AUTH_GOOGLE_ID,
            clientSecret: process.env.AUTH_GOOGLE_SECRET,
        }),
    ],
    pages: {
        signIn: "/auth/signin",
        error: "/auth/error",
    },
    callbacks: {
        authorized({ auth: session, request: { nextUrl } }) {
            const isLoggedIn = !!session?.user;
            const isOnDashboard = nextUrl.pathname.startsWith("/dashboard");
            const isOnAuth = nextUrl.pathname.startsWith("/auth");
            const isOnApi = nextUrl.pathname.startsWith("/api");

            if (isOnDashboard) {
                if (isLoggedIn) return true;
                return false; // Redirect unauthenticated to sign-in
            }

            // Redirect authenticated users away from auth pages
            if (isOnAuth && isLoggedIn) {
                return Response.redirect(new URL("/dashboard", nextUrl));
            }

            // Allow all other routes
            if (isOnApi) return true;
            return true;
        },
    },
});

export const proxy = auth;

export const config = {
    matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
