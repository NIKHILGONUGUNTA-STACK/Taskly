import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { FcGoogle } from "react-icons/fc";
import { FaApple, FaDiscord, FaGithub, FaJira, FaSlack } from "react-icons/fa6";
import { SiLinear } from "react-icons/si";
import { HiOutlineCheck, HiOutlineEye, HiOutlineEyeSlash } from "react-icons/hi2";
import { useAuth } from "@/lib/auth-context";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import "./auth.css";

const PARTNERS = [
  { name: "Discord", icon: FaDiscord },
  { name: "GitHub", icon: FaGithub },
  { name: "Slack", icon: FaSlack },
  { name: "Linear", icon: SiLinear },
  { name: "Jira", icon: FaJira },
];

function AuthVisualPanel() {
  return (
    <div className="taskly-auth-visual taskly-anim-visual">
      {/* Silky animated cobalt/indigo/cyan gradient layers */}
      <div className="taskly-silk-layer taskly-silk-a" />
      <div className="taskly-silk-layer taskly-silk-b" />
      <div className="taskly-silk-layer taskly-silk-c" />
      <div className="taskly-visual-vignette" />

      <div className="relative z-10">
        <Link
          to="/"
          className="inline-block text-[13.5px] font-normal text-white/85 transition hover:text-white"
        >
          You can easily
        </Link>
        <h2 className="mt-2.5 max-w-[360px] text-3xl font-medium leading-[1.18] tracking-[-0.025em] text-white sm:text-[38px] lg:text-[42px]">
          Speed up your work with our Web App
        </h2>
      </div>

      <div className="relative z-10 pt-2">
        <p className="mb-3 text-center text-[12px] font-normal tracking-wide text-white/80">
          Our partners
        </p>
        <div className="taskly-partners-mask">
          <div className="taskly-partners-track">
            {[...PARTNERS, ...PARTNERS, ...PARTNERS, ...PARTNERS].map((p, idx) => {
              const Icon = p.icon;
              return (
                <div
                  key={`${p.name}-${idx}`}
                  className="inline-flex shrink-0 items-center gap-2 text-[15px] font-semibold tracking-tight text-white/95"
                >
                  <Icon className="h-[19px] w-[19px]" />
                  <span>{p.name}</span>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}

function TermsCheckbox({
  checked,
  onChange,
}: {
  checked: boolean;
  onChange: (next: boolean) => void;
}) {
  return (
    <label className="inline-flex cursor-pointer select-none items-center gap-2.5 text-[12.5px] text-[#374151]">
      <button
        type="button"
        role="checkbox"
        aria-checked={checked}
        onClick={() => onChange(!checked)}
        className={`flex h-[17px] w-[17px] shrink-0 items-center justify-center rounded-[5px] border transition ${
          checked
            ? "border-[#3844e1] bg-[#3844e1] text-white"
            : "border-[#cbd2dc] bg-white hover:border-[#3844e1]"
        }`}
      >
        {checked && <HiOutlineCheck className="h-3 w-3 stroke-[2.6]" />}
      </button>
      <span>
        I agree to the{" "}
        <a
          href="#"
          onClick={(e) => {
            e.preventDefault();
            toast.info("Terms & Privacy documentation will be published soon.");
          }}
          className="text-[#111827] underline decoration-[#cbd2dc] underline-offset-2 hover:text-[#3844e1]"
        >
          Terms &amp; Privacy
        </a>
      </span>
    </label>
  );
}

export function LoginPage() {
  const { login } = useAuth();
  const navigate = useNavigate();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [agreed, setAgreed] = useState(true);
  const [busy, setBusy] = useState(false);
  const [forgotOpen, setForgotOpen] = useState(false);
  const [resetEmail, setResetEmail] = useState("");

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!agreed) {
      toast.error("Please accept the Terms & Privacy to continue.");
      return;
    }
    setBusy(true);
    try {
      await login(email.trim(), password);
      toast.success("Welcome back!");
      navigate("/app");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Invalid email or password");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="taskly-auth-shell">
      <div className="taskly-auth-frame">
        <AuthVisualPanel />

        <div className="taskly-auth-panel">
          <div className="taskly-auth-form-wrap">
            <div className="taskly-anim-stagger-1 text-center">
              <h1 className="text-[28px] font-semibold tracking-[-0.025em] text-[#0f172a] sm:text-[32px]">
                Get Started Now
              </h1>
              <p className="mt-1 text-[13px] text-[#94a3b8]">
                Please log in to your account to continue.
              </p>
            </div>

            <form onSubmit={onSubmit} className="mt-5 space-y-3.5">
              <div className="taskly-anim-stagger-2">
                <label
                  htmlFor="login-email"
                  className="mb-1.5 block text-[12.5px] font-medium text-[#111827]"
                >
                  Email address
                </label>
                <input
                  id="login-email"
                  type="email"
                  className="taskly-auth-input"
                  placeholder="workmail@gmail.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  autoComplete="email"
                  required
                />
              </div>

              <div className="taskly-anim-stagger-2">
                <div className="mb-1.5 flex items-center justify-between">
                  <label
                    htmlFor="login-password"
                    className="text-[12.5px] font-medium text-[#111827]"
                  >
                    Password
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      setResetEmail(email);
                      setForgotOpen(true);
                    }}
                    className="text-[12px] font-medium text-[#3b45e3] hover:underline"
                  >
                    Forgot Password?
                  </button>
                </div>
                <div className="relative">
                  <input
                    id="login-password"
                    type={showPassword ? "text" : "password"}
                    className="taskly-auth-input pr-10"
                    placeholder="••••••••••••"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    autoComplete="current-password"
                    required
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    aria-label={showPassword ? "Hide password" : "Show password"}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-[#9ca3af] transition hover:text-[#374151]"
                  >
                    {showPassword ? (
                      <HiOutlineEyeSlash className="h-[18px] w-[18px]" />
                    ) : (
                      <HiOutlineEye className="h-[18px] w-[18px]" />
                    )}
                  </button>
                </div>
              </div>

              <div className="taskly-anim-stagger-3 pt-0.5">
                <TermsCheckbox checked={agreed} onChange={setAgreed} />
              </div>

              <div className="taskly-anim-stagger-3 pt-1">
                <button type="submit" className="taskly-auth-submit" disabled={busy}>
                  {busy ? "Signing in..." : "Log in"}
                </button>
              </div>
            </form>

            <div className="taskly-anim-stagger-4">
              <p className="mt-4 text-center text-[12.5px] text-[#374151]">
                Don&apos;t have an account?{" "}
                <Link to="/register" className="font-semibold text-[#3b45e3] hover:underline">
                  Sign up
                </Link>
              </p>

              <div className="my-4 flex items-center gap-3">
                <span className="h-px flex-1 bg-[#e5e7eb]" />
                <span className="text-[12px] text-[#9ca3af]">Or</span>
                <span className="h-px flex-1 bg-[#e5e7eb]" />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <button
                  type="button"
                  className="taskly-social-btn"
                  onClick={() =>
                    toast.info("Google sign-in is coming soon. Please log in with email and password.")
                  }
                >
                  <FcGoogle className="h-[18px] w-[18px]" />
                  <span>Login with Google</span>
                </button>
                <button
                  type="button"
                  className="taskly-social-btn"
                  onClick={() =>
                    toast.info("Apple sign-in is coming soon. Please log in with email and password.")
                  }
                >
                  <FaApple className="h-[17px] w-[17px] text-[#111827]" />
                  <span>Login with Apple</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Forgot Password Dialog */}
      <Dialog open={forgotOpen} onOpenChange={setForgotOpen}>
        <DialogContent className="max-w-sm bg-white text-[#111827]">
          <DialogHeader>
            <DialogTitle>Reset your password</DialogTitle>
            <DialogDescription>
              Enter your account email and we will send you password reset instructions once email
              delivery is configured.
            </DialogDescription>
          </DialogHeader>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              toast.info(
                "Password reset email delivery is not configured yet. Please contact your workspace administrator."
              );
              setForgotOpen(false);
            }}
            className="space-y-4"
          >
            <div>
              <label
                htmlFor="reset-email"
                className="mb-1.5 block text-[12.5px] font-medium text-[#111827]"
              >
                Email address
              </label>
              <input
                id="reset-email"
                type="email"
                className="taskly-auth-input"
                placeholder="workmail@gmail.com"
                value={resetEmail}
                onChange={(e) => setResetEmail(e.target.value)}
                required
              />
            </div>
            <DialogFooter>
              <button type="submit" className="taskly-auth-submit">
                Send reset link
              </button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}

export function RegisterPage() {
  const { register } = useAuth();
  const navigate = useNavigate();

  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [agreed, setAgreed] = useState(false);
  const [busy, setBusy] = useState(false);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!agreed) {
      toast.error("Please accept the Terms & Privacy to create your account.");
      return;
    }
    setBusy(true);
    try {
      await register(name.trim(), email.trim(), password);
      toast.success("Workspace ready! Welcome to Taskly.");
      navigate("/app");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Registration failed");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="taskly-auth-shell">
      <div className="taskly-auth-frame">
        <AuthVisualPanel />

        <div className="taskly-auth-panel">
          <div className="taskly-auth-form-wrap">
            <div className="taskly-anim-stagger-1 text-center">
              <h1 className="text-[28px] font-semibold tracking-[-0.025em] text-[#0f172a] sm:text-[32px]">
                Get Started Now
              </h1>
              <p className="mt-1 text-[13px] text-[#94a3b8]">
                Create your account to launch your workspace.
              </p>
            </div>

            <form onSubmit={onSubmit} className="mt-5 space-y-3">
              <div className="taskly-anim-stagger-2">
                <label
                  htmlFor="reg-name"
                  className="mb-1.5 block text-[12.5px] font-medium text-[#111827]"
                >
                  Name
                </label>
                <input
                  id="reg-name"
                  type="text"
                  className="taskly-auth-input"
                  placeholder="Enter your name..."
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  autoComplete="name"
                  required
                />
              </div>

              <div className="taskly-anim-stagger-2">
                <label
                  htmlFor="reg-email"
                  className="mb-1.5 block text-[12.5px] font-medium text-[#111827]"
                >
                  Email address
                </label>
                <input
                  id="reg-email"
                  type="email"
                  className="taskly-auth-input"
                  placeholder="workmail@gmail.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  autoComplete="email"
                  required
                />
              </div>

              <div className="taskly-anim-stagger-2">
                <label
                  htmlFor="reg-password"
                  className="mb-1.5 block text-[12.5px] font-medium text-[#111827]"
                >
                  Password
                </label>
                <div className="relative">
                  <input
                    id="reg-password"
                    type={showPassword ? "text" : "password"}
                    className="taskly-auth-input pr-10"
                    placeholder="Min. 8 characters"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    minLength={8}
                    autoComplete="new-password"
                    required
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    aria-label={showPassword ? "Hide password" : "Show password"}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-[#9ca3af] transition hover:text-[#374151]"
                  >
                    {showPassword ? (
                      <HiOutlineEyeSlash className="h-[18px] w-[18px]" />
                    ) : (
                      <HiOutlineEye className="h-[18px] w-[18px]" />
                    )}
                  </button>
                </div>
              </div>

              <div className="taskly-anim-stagger-3 pt-0.5">
                <TermsCheckbox checked={agreed} onChange={setAgreed} />
              </div>

              <div className="taskly-anim-stagger-3 pt-1">
                <button type="submit" className="taskly-auth-submit" disabled={busy}>
                  {busy ? "Creating account..." : "Sign up"}
                </button>
              </div>
            </form>

            <div className="taskly-anim-stagger-4">
              <p className="mt-4 text-center text-[12.5px] text-[#374151]">
                Have an account?{" "}
                <Link to="/login" className="font-semibold text-[#3b45e3] hover:underline">
                  Log in
                </Link>
              </p>

              <div className="my-4 flex items-center gap-3">
                <span className="h-px flex-1 bg-[#e5e7eb]" />
                <span className="text-[12px] text-[#9ca3af]">Or</span>
                <span className="h-px flex-1 bg-[#e5e7eb]" />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <button
                  type="button"
                  className="taskly-social-btn"
                  onClick={() =>
                    toast.info("Google sign-up is coming soon. Please register with email and password.")
                  }
                >
                  <FcGoogle className="h-[18px] w-[18px]" />
                  <span>Login with Google</span>
                </button>
                <button
                  type="button"
                  className="taskly-social-btn"
                  onClick={() =>
                    toast.info("Apple sign-up is coming soon. Please register with email and password.")
                  }
                >
                  <FaApple className="h-[17px] w-[17px] text-[#111827]" />
                  <span>Login with Apple</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
