import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { api } from "../api";

function Login({ onLogin }) {
    const navigate = useNavigate();
    const [mode, setMode] = useState("login");
    const [username, setUsername] = useState("");
    const [email, setEmail] = useState("");
    const [password, setPassword] = useState("");
    const [confirm, setConfirm] = useState("");
    const [error, setError] = useState("");
    const [message, setMessage] = useState("");
    const [submitting, setSubmitting] = useState(false);

    function switchMode(newMode) {
        setMode(newMode);
        setError("");
        setMessage("");
    }

    async function handleSubmit(e) {
        e.preventDefault();
        setMessage("");

        if (mode === "signup" && !username.trim()) {
            setError("Enter a username.");
            return;
        }
        if (!email.includes("@")) {
            setError("Enter a valid email address.");
            return;
        }
        if (password.length < 8) {
            setError("Password must be at least 8 characters.");
            return;
        }
        if (mode === "signup" && password !== confirm) {
            setError("The passwords don't match.");
            return;
        }
        setError("");
        setSubmitting(true);

        try {
            const cleanEmail = email.trim();
            if (mode === "signup") {
                await api.register({
                    username: username.trim(),
                    email: cleanEmail,
                    password,
                });
            }

            const session = await api.login({
                email: cleanEmail,
                password,
            });

            if (session?.token) {
                localStorage.setItem("auth_token", session.token);
            }
            if (session?.user) {
                localStorage.setItem("user", JSON.stringify(session.user));
            }

            onLogin?.(session?.user ?? null);
            navigate("/library", { replace: true });
        } catch (err) {
            setError(err.message || "Authentication failed.");
        } finally {
            setSubmitting(false);
        }
    }

    return (
        <section>
            <div className="card auth-card">
                <h1>{mode === "login" ? "Log In" : "Sign Up"}</h1>

                <div className="auth-tabs">
                    <button
                        type="button"
                        className={"auth-tab" + (mode === "login" ? " auth-tab-active" : "")}
                        onClick={() => switchMode("login")}
                    >
                        Log In
                    </button>
                    <button
                        type="button"
                        className={"auth-tab" + (mode === "signup" ? " auth-tab-active" : "")}
                        onClick={() => switchMode("signup")}
                    >
                        Sign Up
                    </button>
                </div>

                <form className="auth-form" onSubmit={handleSubmit} noValidate>
                    {mode === "signup" && (
                        <div className="auth-field">
                            <label htmlFor="username">Username</label>
                            <input
                                id="username"
                                type="text"
                                placeholder="e.g. crossy_fan"
                                value={username}
                                onChange={(e) => setUsername(e.target.value)}
                            />
                        </div>
                    )}

                    <div className="auth-field">
                        <label htmlFor="email">Email</label>
                        <input
                            id="email"
                            type="email"
                            placeholder="you@example.com"
                            value={email}
                            onChange={(e) => setEmail(e.target.value)}
                        />
                    </div>

                    <div className="auth-field">
                        <label htmlFor="password">Password</label>
                        <input
                            id="password"
                            type="password"
                            placeholder="At least 8 characters"
                            value={password}
                            onChange={(e) => setPassword(e.target.value)}
                        />
                    </div>

                    {mode === "signup" && (
                        <div className="auth-field">
                            <label htmlFor="confirm">Confirm password</label>
                            <input
                                id="confirm"
                                type="password"
                                placeholder="Type it again"
                                value={confirm}
                                onChange={(e) => setConfirm(e.target.value)}
                            />
                        </div>
                    )}

                    {error && <p role="alert" className="feedback-wrong">{error}</p>}
                    {message && <p className="feedback-correct">{message}</p>}

                    <button type="submit" className="btn" disabled={submitting}>
                        {submitting
                            ? "Please wait..."
                            : mode === "login"
                                ? "Log In"
                                : "Create Account"}
                    </button>
                </form>

                <p>
                    Just want to try it? <Link to="/create">Continue as a guest</Link>
                </p>
            </div>
        </section>
    );
}

export default Login;
