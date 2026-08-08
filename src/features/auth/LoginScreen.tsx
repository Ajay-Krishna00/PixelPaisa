import { useState, type FormEvent } from "react";
import { motion } from "framer-motion";
import { PixelButton } from "@/components/PixelButton";
import { PixelInput } from "@/components/PixelField";
import { PixelPanel } from "@/components/PixelPanel";
import { PixelIcon } from "@/components/PixelIcon";
import { useAuth } from "./AuthProvider";
import { STEP_6 } from "@/lib/motion";

type Mode = "signin" | "signup";

export function LoginScreen() {
  const { signIn, signUp } = useAuth();
  const [mode, setMode] = useState<Mode>("signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setNotice(null);

    if (!email.trim() || !password) {
      setError("Email and password required.");
      return;
    }
    if (mode === "signup" && password.length < 6) {
      setError("Password must be at least 6 characters.");
      return;
    }

    setBusy(true);
    try {
      if (mode === "signin") {
        const { error: err } = await signIn(email, password);
        if (err) setError(err);
      } else {
        const { error: err, needsConfirmation } = await signUp(email, password);
        if (err) setError(err);
        else if (needsConfirmation) {
          setNotice("Check your email to confirm, then sign in.");
          setMode("signin");
        }
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex min-h-full flex-col items-center justify-center px-5 py-10">
      <motion.div
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.24, ease: STEP_6 }}
        className="w-full max-w-sm"
      >
        <div className="mb-6 flex flex-col items-center gap-3">
          <div className="flex h-14 w-14 items-center justify-center border-2 border-lime bg-surface pp-shadow">
            <PixelIcon name="wallet" size={28} color="var(--color-lime)" />
          </div>
          <h1 className="pp-font-pixel text-[16px] text-lime">PIXELPAISA</h1>
          <p className="pp-label text-center text-[9px]">
            Expenses · Income · Savings
          </p>
        </div>

        <PixelPanel className="p-5">
          <form onSubmit={onSubmit} className="flex flex-col gap-4">
            <PixelInput
              id="email"
              label="Email"
              type="email"
              inputMode="email"
              autoComplete="email"
              autoCapitalize="none"
              spellCheck={false}
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
            />

            <PixelInput
              id="password"
              label="Password"
              type="password"
              autoComplete={mode === "signin" ? "current-password" : "new-password"}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••"
              hint={mode === "signup" ? "min 6 chars" : undefined}
            />

            {error ? (
              <p className="border-2 border-red px-3 py-2 font-mono text-[12px] text-red">
                {error}
              </p>
            ) : null}
            {notice ? (
              <p className="border-2 border-lime px-3 py-2 font-mono text-[12px] text-lime">
                {notice}
              </p>
            ) : null}

            <PixelButton type="submit" full size="lg" disabled={busy}>
              {busy ? "..." : mode === "signin" ? "Sign in" : "Create account"}
            </PixelButton>
          </form>

          <button
            type="button"
            onClick={() => {
              setMode(mode === "signin" ? "signup" : "signin");
              setError(null);
              setNotice(null);
            }}
            className="mt-4 w-full text-center font-mono text-[12px] text-dim underline underline-offset-4"
          >
            {mode === "signin"
              ? "No account? Create one"
              : "Already have an account? Sign in"}
          </button>
        </PixelPanel>

        <p className="mt-5 text-center font-mono text-[11px] leading-relaxed text-dimmer">
          Shares its account system with SafeBite — sign in with the same email
          and password.
        </p>
      </motion.div>
    </div>
  );
}
