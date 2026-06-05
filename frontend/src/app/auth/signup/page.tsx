"use client";

import { useState } from "react";
import { signIn } from "next-auth/react";
import { useRouter } from "next/navigation";

export default function SignUpPage() {
    const router = useRouter();
    const [name, setName] = useState("");
    const [email, setEmail] = useState("");
    const [password, setPassword] = useState("");
    const [confirmPassword, setConfirmPassword] = useState("");
    const [isLoading, setIsLoading] = useState(false);
    const [error, setError] = useState("");

    // Password strength checks
    const checks = {
        length: password.length >= 8,
        uppercase: /[A-Z]/.test(password),
        lowercase: /[a-z]/.test(password),
        number: /[0-9]/.test(password),
    };

    const strengthScore = Object.values(checks).filter(Boolean).length;

    const getStrengthLabel = () => {
        if (password.length === 0) return "";
        if (strengthScore <= 1) return "Weak";
        if (strengthScore <= 2) return "Fair";
        if (strengthScore <= 3) return "Good";
        return "Strong";
    };

    const getStrengthColor = () => {
        if (strengthScore <= 1) return "#ff4d4f";
        if (strengthScore <= 2) return "#faad14";
        if (strengthScore <= 3) return "#52c41a";
        return "#D4A853";
    };

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        setIsLoading(true);
        setError("");

        if (password !== confirmPassword) {
            setError("Passwords do not match");
            setIsLoading(false);
            return;
        }

        if (strengthScore < 4) {
            setError("Please meet all password requirements");
            setIsLoading(false);
            return;
        }

        try {
            const res = await fetch("/api/auth/register", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ name, email, password, confirmPassword }),
            });

            const data = await res.json();

            if (!res.ok) {
                setError(data.error || "Registration failed");
                setIsLoading(false);
                return;
            }

            // Auto sign in after successful registration
            const signInResult = await signIn("credentials", {
                email,
                password,
                redirect: false,
            });

            if (signInResult?.error) {
                router.push("/auth/signin");
            } else {
                router.push("/dashboard");
            }
        } catch {
            setError("Something went wrong. Please try again.");
        } finally {
            setIsLoading(false);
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

                <h1 className="auth-title">Create your account</h1>
                <p className="auth-subtitle">
                    Join FieldMind to unlock agricultural intelligence
                </p>

                {/* Error message */}
                {error && (
                    <div className="auth-error">
                        <svg width="16" height="16" viewBox="0 0 16 16" fill="none">
                            <circle cx="8" cy="8" r="7" stroke="currentColor" strokeWidth="1.5" />
                            <path d="M8 5V9" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
                            <circle cx="8" cy="11.5" r="0.75" fill="currentColor" />
                        </svg>
                        {error}
                    </div>
                )}

                {/* Google Sign Up */}
                <button
                    onClick={() => signIn("google", { callbackUrl: "/dashboard" })}
                    className="auth-btn-google"
                    type="button"
                >
                    <svg width="18" height="18" viewBox="0 0 18 18">
                        <path
                            d="M17.64 9.2c0-.637-.057-1.251-.164-1.84H9v3.481h4.844a4.14 4.14 0 01-1.796 2.716v2.259h2.908c1.702-1.567 2.684-3.875 2.684-6.615z"
                            fill="#4285F4"
                        />
                        <path
                            d="M9 18c2.43 0 4.467-.806 5.956-2.18l-2.908-2.259c-.806.54-1.837.86-3.048.86-2.344 0-4.328-1.584-5.036-3.711H.957v2.332A8.997 8.997 0 009 18z"
                            fill="#34A853"
                        />
                        <path
                            d="M3.964 10.71A5.41 5.41 0 013.682 9c0-.593.102-1.17.282-1.71V4.958H.957A8.996 8.996 0 000 9c0 1.452.348 2.827.957 4.042l3.007-2.332z"
                            fill="#FBBC05"
                        />
                        <path
                            d="M9 3.58c1.321 0 2.508.454 3.44 1.345l2.582-2.58C13.463.891 11.426 0 9 0A8.997 8.997 0 00.957 4.958L3.964 7.29C4.672 5.163 6.656 3.58 9 3.58z"
                            fill="#EA4335"
                        />
                    </svg>
                    Continue with Google
                </button>

                {/* Divider */}
                <div className="auth-divider">
                    <span>or create with email</span>
                </div>

                {/* Registration Form */}
                <form onSubmit={handleSubmit} className="auth-form">
                    <div className="auth-field">
                        <label htmlFor="name">Full Name</label>
                        <input
                            id="name"
                            type="text"
                            placeholder="John Doe"
                            value={name}
                            onChange={(e) => setName(e.target.value)}
                            className="auth-input"
                            required
                            disabled={isLoading}
                        />
                    </div>

                    <div className="auth-field">
                        <label htmlFor="email">Email</label>
                        <input
                            id="email"
                            type="email"
                            placeholder="you@example.com"
                            value={email}
                            onChange={(e) => setEmail(e.target.value)}
                            className="auth-input"
                            required
                            disabled={isLoading}
                        />
                    </div>

                    <div className="auth-field">
                        <label htmlFor="password">Password</label>
                        <input
                            id="password"
                            type="password"
                            placeholder="••••••••"
                            value={password}
                            onChange={(e) => setPassword(e.target.value)}
                            className="auth-input"
                            required
                            disabled={isLoading}
                        />

                        {/* Password Strength Indicator */}
                        {password.length > 0 && (
                            <div className="auth-password-strength">
                                <div className="auth-strength-bar">
                                    <div
                                        className="auth-strength-fill"
                                        style={{
                                            width: `${(strengthScore / 4) * 100}%`,
                                            backgroundColor: getStrengthColor(),
                                        }}
                                    />
                                </div>
                                <span
                                    className="auth-strength-label"
                                    style={{ color: getStrengthColor() }}
                                >
                                    {getStrengthLabel()}
                                </span>
                            </div>
                        )}

                        {/* Password Requirements */}
                        {password.length > 0 && (
                            <div className="auth-password-checks">
                                <div className={`auth-check ${checks.length ? "met" : ""}`}>
                                    <svg width="12" height="12" viewBox="0 0 12 12" fill="none">
                                        {checks.length ? (
                                            <path d="M3 6L5 8L9 4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
                                        ) : (
                                            <circle cx="6" cy="6" r="2" fill="currentColor" />
                                        )}
                                    </svg>
                                    At least 8 characters
                                </div>
                                <div className={`auth-check ${checks.uppercase ? "met" : ""}`}>
                                    <svg width="12" height="12" viewBox="0 0 12 12" fill="none">
                                        {checks.uppercase ? (
                                            <path d="M3 6L5 8L9 4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
                                        ) : (
                                            <circle cx="6" cy="6" r="2" fill="currentColor" />
                                        )}
                                    </svg>
                                    One uppercase letter
                                </div>
                                <div className={`auth-check ${checks.lowercase ? "met" : ""}`}>
                                    <svg width="12" height="12" viewBox="0 0 12 12" fill="none">
                                        {checks.lowercase ? (
                                            <path d="M3 6L5 8L9 4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
                                        ) : (
                                            <circle cx="6" cy="6" r="2" fill="currentColor" />
                                        )}
                                    </svg>
                                    One lowercase letter
                                </div>
                                <div className={`auth-check ${checks.number ? "met" : ""}`}>
                                    <svg width="12" height="12" viewBox="0 0 12 12" fill="none">
                                        {checks.number ? (
                                            <path d="M3 6L5 8L9 4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
                                        ) : (
                                            <circle cx="6" cy="6" r="2" fill="currentColor" />
                                        )}
                                    </svg>
                                    One number
                                </div>
                            </div>
                        )}
                    </div>

                    <div className="auth-field">
                        <label htmlFor="confirmPassword">Confirm Password</label>
                        <input
                            id="confirmPassword"
                            type="password"
                            placeholder="••••••••"
                            value={confirmPassword}
                            onChange={(e) => setConfirmPassword(e.target.value)}
                            className="auth-input"
                            required
                            disabled={isLoading}
                        />
                        {confirmPassword.length > 0 && password !== confirmPassword && (
                            <span className="auth-field-error">Passwords do not match</span>
                        )}
                    </div>

                    <button
                        type="submit"
                        className="auth-btn-primary"
                        disabled={isLoading}
                    >
                        {isLoading ? (
                            <span className="auth-spinner" />
                        ) : (
                            "Create account"
                        )}
                    </button>
                </form>

                <p className="auth-footer-text">
                    Already have an account?{" "}
                    <a href="/auth/signin" className="auth-link">
                        Sign in
                    </a>
                </p>
            </div>
        </div>
    );
}
