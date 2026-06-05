"use client";

import { useSession } from "next-auth/react";

export function useCurrentUser() {
    const { data: session, status } = useSession();

    return {
        user: session?.user as
            | {
                id: string;
                name?: string | null;
                email?: string | null;
                image?: string | null;
                plan?: "FREE" | "PRO" | "DISTRICT";
            }
            | undefined,
        isLoading: status === "loading",
        isAuthenticated: status === "authenticated",
    };
}
