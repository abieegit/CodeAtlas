import { useEffect, useState, type FormEvent } from "react";

import { useAuth } from "../auth/AuthContext";
import BrandLogo from "./BrandLogo";
import { Link, navigate, useRoute } from "../router";

type Mode = "login" | "signup" | "reset" | "update";

interface Props {
    /** Shown when the user arrived through a password-recovery link. */
    recovery?: boolean;
    /** Starting form when the screen is opened from /login or /signup. */
    initialMode?: "login" | "signup";
}

const inputClass =
    "input-liquid rounded-xl px-3.5 py-2.5 text-sm placeholder:text-slate-500 disabled:opacity-50";

/**
 * Login / signup / password-reset screen (Build 06), styled to match the
 * CodeAtlas dashboard (black surfaces, white text, neutral borders).
 */
export default function AuthScreen({
    recovery = false,
    initialMode = "login"
}: Props) {

    const { signIn, signUp, sendPasswordReset, updatePassword } = useAuth();
    const route = useRoute();
    const onAuthRoute = route.id === "login" || route.id === "signup";

    const [mode, setMode] = useState<Mode>(recovery ? "update" : initialMode);
    const [email, setEmail] = useState("");
    const [password, setPassword] = useState("");
    const [fullName, setFullName] = useState("");
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState("");
    const [notice, setNotice] = useState("");

    const isUpdate = mode === "update";

    useEffect(() => {
        if (recovery) {
            return;
        }
        if (route.id === "signup") {
            setMode("signup");
        } else if (route.id === "login") {
            setMode("login");
        }
    }, [recovery, route.id]);

    function switchMode(next: Mode): void {
        setError("");
        setNotice("");
        setPassword("");

        setMode(next);

        if (onAuthRoute && (next === "login" || next === "signup")) {
            navigate(next === "signup" ? "/signup" : "/login");
        }
    }

    async function submit(event: FormEvent): Promise<void> {

        event.preventDefault();
        setError("");
        setNotice("");

        if (!isUpdate && email.trim() === "") {
            setError("Enter your email address.");
            return;
        }

        if (mode !== "reset" && password === "") {
            setError("Enter your password.");
            return;
        }

        if ((mode === "signup" || isUpdate) && password.length < 6) {
            setError("Password must be at least 6 characters.");
            return;
        }

        setBusy(true);

        try {

            if (mode === "login") {
                await signIn(email.trim(), password);

            } else if (mode === "signup") {

                const { needsEmailConfirmation } = await signUp(
                    email.trim(),
                    password,
                    fullName.trim()
                );

                if (needsEmailConfirmation) {
                    setNotice(
                        "Account created. Check your inbox to confirm your " +
                            "email, then log in."
                    );
                    setPassword("");
                    if (onAuthRoute) {
                        navigate("/login");
                    } else {
                        setMode("login");
                    }
                }

            } else if (mode === "reset") {

                await sendPasswordReset(email.trim());
                setNotice(
                    "If that email is registered, a reset link is on its way."
                );

            } else {

                await updatePassword(password);
                setNotice("Password updated. You are signed in.");
            }

        } catch (cause) {

            setError((cause as Error).message);

        } finally {

            setBusy(false);
        }
    }

    const heading = isUpdate
        ? "Set a new password"
        : mode === "login"
          ? "Log in to CodeAtlas"
          : mode === "signup"
            ? "Create your account"
            : "Reset your password";

    return (
        <div className="flex min-h-full items-center justify-center px-4 py-10">
            <div className="glass-panel animate-scale-in w-full max-w-sm rounded-2xl p-7">

                <Link
                    to="/"
                    className="mb-4 inline-flex text-sm font-medium text-black hover:underline"
                >
                    ← Back to home
                </Link>

                <div className="flex items-center gap-2.5">
                    <BrandLogo size={32} />
                    <h1 className="text-lg font-semibold text-white">CodeAtlas</h1>
                </div>

                <h2 className="mt-6 text-sm font-medium text-slate-200">
                    {heading}
                </h2>

                <form className="mt-4 flex flex-col gap-3.5" onSubmit={submit}>

                    {mode === "signup" && (
                        <label className="flex flex-col gap-1.5 text-xs text-slate-300">
                            Full name
                            <input
                                className={inputClass}
                                value={fullName}
                                onChange={(event) => setFullName(event.target.value)}
                                autoComplete="name"
                                disabled={busy}
                            />
                        </label>
                    )}

                    {!isUpdate && (
                        <label className="flex flex-col gap-1.5 text-xs text-slate-300">
                            Email
                            <input
                                type="email"
                                className={inputClass}
                                value={email}
                                onChange={(event) => setEmail(event.target.value)}
                                autoComplete="email"
                                disabled={busy}
                            />
                        </label>
                    )}

                    {mode !== "reset" && (
                        <label className="flex flex-col gap-1.5 text-xs text-slate-300">
                            Password
                            <input
                                type="password"
                                className={inputClass}
                                value={password}
                                onChange={(event) => setPassword(event.target.value)}
                                autoComplete={
                                    mode === "login"
                                        ? "current-password"
                                        : "new-password"
                                }
                                disabled={busy}
                            />
                        </label>
                    )}

                    {error !== "" && (
                        <p
                            role="alert"
                            className="rounded-xl border border-red-500/30 bg-red-950/40 px-3 py-2 text-xs leading-snug text-red-300"
                        >
                            {error}
                        </p>
                    )}

                    {notice !== "" && (
                        <p
                            role="status"
                            className="rounded-xl border border-indigo-400/25 bg-indigo-950/30 px-3 py-2 text-xs leading-snug text-indigo-200"
                        >
                            {notice}
                        </p>
                    )}

                    <button
                        type="submit"
                        disabled={busy}
                        className="btn-liquid-primary mt-1 w-full rounded-xl px-4 py-2.5 text-sm font-medium"
                    >
                        {busy
                            ? "Please wait…"
                            : isUpdate
                              ? "Update password"
                              : mode === "login"
                                ? "Log in"
                                : mode === "signup"
                                  ? "Sign up"
                                  : "Send reset link"}
                    </button>
                </form>

                {!isUpdate && (
                    <div className="mt-5 flex flex-wrap justify-between gap-2 text-xs text-slate-400">
                        {mode === "login" ? (
                            <>
                                <button
                                    type="button"
                                    className="text-black transition-colors hover:text-black"
                                    onClick={() => switchMode("signup")}
                                    disabled={busy}
                                >
                                    Create an account
                                </button>
                                <button
                                    type="button"
                                    className="text-black transition-colors hover:text-black"
                                    onClick={() => switchMode("reset")}
                                    disabled={busy}
                                >
                                    Forgot password?
                                </button>
                            </>
                        ) : (
                            <button
                                type="button"
                                className="text-black transition-colors hover:text-black"
                                onClick={() => switchMode("login")}
                                disabled={busy}
                            >
                                Back to log in
                            </button>
                        )}
                    </div>
                )}
            </div>
        </div>
    );
}
