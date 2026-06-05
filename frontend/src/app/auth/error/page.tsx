"use client";

import { useSearchParams } from "next/navigation";
import { Suspense } from "react";

function ErrorContent() {
    const searchParams = useSearchParams();
    const error = searchParams.get("error");

    const getErrorMessage = (errorCode: string | null) => {
        switch (errorCode) {
            case "Configuration":
                return "There is a problem with the server configuration. Please contact support.";
            case "AccessDenied":
                return "Access denied. You do not have permission to sign in.";
            case "Verification":
                return "The verification link has expired or has already been used.";
            case "OAuthSignin":
                return "Could not start the sign-in process. Please try again.";
            case "OAuthCallback":
                return "Could not complete the sign-in process. Please try again.";
            case "OAuthCreateAccount":
                return "Could not create your account. Please try again.";
            case "EmailCreateAccount":
                return "Could not create your account with this email. Please try again.";
            case "Callback":
                return "An error occurred during the callback. Please try again.";
            case "OAuthAccountNotLinked":
                return "This email is already associated with another sign-in method. Please use the original method.";
            case "CredentialsSignin":
                return "Invalid email or password. Please check your credentials and try again.";
            default:
                return "An unexpected error occurred. Please try again.";
        }
    };

    return (
        <div className="auth-page">
            <div className="auth-card">
                {/* Logo */}
                <div className="auth-logo">
                    <svg width="40" height="40" viewBox="0 0 40 40" fill="none">
                        <rect width="40" height="40" rx="8" fill="#D4A853" fillOpacity="0.15" />
                        <path
                            d="M20 8L28 14V26L20 32L12 26V14L20 8Z"
                            stroke="#D4A853"
                            strokeWidth="1.5"
                            fill="none"
                        />
                        <circle cx="20" cy="18" r="3" fill="#D4A853" />
                        <path d="M20 21V28" stroke="#D4A853" strokeWidth="1.5" />
                        <path d="M16 24L20 28L24 24" stroke="#D4A853" strokeWidth="1.5" />
                    </svg>
                    <span className="auth-logo-text">FieldMind</span>
                </div>

                {/* Error icon */}
                <div className="auth-error-icon">
                    <svg width="48" height="48" viewBox="0 0 48 48" fill="none">
                        <circle
                            cx="24"
                            cy="24"
                            r="20"
                            stroke="rgba(255, 77, 79, 0.6)"
                            strokeWidth="2"
                            fill="rgba(255, 77, 79, 0.08)"
                        />
                        <path
                            d="M24 16V28"
                            stroke="rgba(255, 77, 79, 0.8)"
                            strokeWidth="2.5"
                            strokeLinecap="round"
                        />
                        <circle cx="24" cy="33" r="1.5" fill="rgba(255, 77, 79, 0.8)" />
                    </svg>
                </div>

                <h1 className="auth-title">Authentication Error</h1>
                <p className="auth-error-message">{getErrorMessage(error)}</p>

                <a href="/auth/signin" className="auth-btn-primary" style={{ textDecoration: "none", display: "block", textAlign: "center" }}>
                    Back to Sign In
                </a>

                <p className="auth-footer-text">
                    Need help?{" "}
                    <a href="/" className="auth-link">
                        Go to homepage
                    </a>
                </p>
            </div>
        </div>
    );
}

export default function AuthErrorPage() {
    return (
        <Suspense
            fallback={
                <div className="auth-page">
                    <div className="auth-card">
                        <div className="auth-spinner" />
                    </div>
                </div>
            }
        >
            <ErrorContent />
        </Suspense>
    );
}
