import { useState, type FormEvent } from 'react';
import { X } from 'lucide-react';
import { api, setAccessToken, type ApiMeta, type AuthUser } from '../lib/api';

export function AuthModal({
  open,
  onClose,
  meta,
  user,
  onAuthChange,
}: {
  open: boolean;
  onClose: () => void;
  meta: ApiMeta | null;
  user: AuthUser | null;
  onAuthChange: (user: AuthUser | null) => void;
}) {
  const [mode, setMode] = useState<'signin' | 'signup'>('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  if (!open) return null;

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setNotice(null);
    if (!email.trim() || password.length < 6) {
      setError('Enter a valid email and a password of at least 6 characters.');
      return;
    }

    setSubmitting(true);
    try {
      if (mode === 'signin') {
        const res = await api.signIn(email.trim(), password);
        setAccessToken(res.accessToken);
        onAuthChange(res.user);
        onClose();
      } else {
        const res = await api.signUp(email.trim(), password);
        if (res.accessToken && res.user) {
          setAccessToken(res.accessToken);
          onAuthChange(res.user);
          onClose();
        } else if (res.needsEmailConfirmation) {
          setNotice('Account created. Check your inbox to confirm your email before signing in.');
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authentication failed.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleSignOut() {
    setSubmitting(true);
    try {
      await api.signOut();
    } finally {
      setAccessToken(null);
      onAuthChange(null);
      setSubmitting(false);
      onClose();
    }
  }

  return (
    <div className="fixed inset-0 z-[1400] flex items-center justify-center p-4" role="dialog" aria-modal="true" aria-label="Operator Account">
      <div className="fixed inset-0 bg-[#04120D]/80 backdrop-blur-md" onClick={onClose} />
      <div className="relative z-10 w-full max-w-md rounded-2xl glass-float p-6 shadow-2xl">
        <div className="flex items-start justify-between gap-4 mb-5">
          <div>
            <h2 className="font-display text-lg font-semibold text-[#EAF7EF]">Operator Account</h2>
            <p className="text-xs text-[#8EB2A0] mt-1">
              Optional Supabase authentication proxied securely through the server.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close sign in dialog"
            className="p-1.5 text-[#8EB2A0] hover:text-[#EAF7EF] rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00C781]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {!meta?.authConfigured ? (
          <div className="space-y-3 text-sm text-[#B8D8C6]">
            <p className="leading-relaxed">
              Supabase authentication credentials are not yet configured on the server. Add{' '}
              <code className="font-mono text-[#75E6B1] text-xs">SUPABASE_URL</code>,{' '}
              <code className="font-mono text-[#75E6B1] text-xs">SUPABASE_PUBLISHABLE_KEY</code>, and{' '}
              <code className="font-mono text-[#75E6B1] text-xs">SUPABASE_SECRET_KEY</code>{' '}
              in your environment secrets to enable live operator sign-in and cloud PostgreSQL persistence.
            </p>
            <button
              type="button"
              onClick={onClose}
              className="w-full py-2.5 px-4 rounded-lg bg-[#103024] hover:bg-[#1A4D3B] text-sm font-medium text-[#EAF7EF] transition-colors"
            >
              Continue in Preview Mode
            </button>
          </div>
        ) : user ? (
          <div className="space-y-4">
            <div className="py-3 border-y border-[#00C781]/14">
              <div className="text-xs text-[#8EB2A0]">Signed in as</div>
              <div className="text-sm font-medium text-[#EAF7EF] mt-0.5">{user.email}</div>
            </div>
            <button
              type="button"
              disabled={submitting}
              onClick={handleSignOut}
              className="w-full py-2.5 px-4 rounded-lg bg-[#103024] hover:bg-[#1A4D3B] text-sm font-medium text-[#EAF7EF] transition-colors disabled:opacity-60"
            >
              Sign Out
            </button>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="flex gap-1 p-1 rounded-lg bg-[#0D261D]/85 border border-[#00C781]/14">
              <button
                type="button"
                onClick={() => {
                  setMode('signin');
                  setError(null);
                  setNotice(null);
                }}
                className={`flex-1 py-1.5 text-xs font-medium rounded-md transition-colors ${
                  mode === 'signin' ? 'bg-[#00C781]/20 text-[#75E6B1]' : 'text-[#8EB2A0] hover:text-[#EAF7EF]'
                }`}
              >
                Sign In
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode('signup');
                  setError(null);
                  setNotice(null);
                }}
                className={`flex-1 py-1.5 text-xs font-medium rounded-md transition-colors ${
                  mode === 'signup' ? 'bg-[#00C781]/20 text-[#75E6B1]' : 'text-[#8EB2A0] hover:text-[#EAF7EF]'
                }`}
              >
                Create Account
              </button>
            </div>

            <div>
              <label htmlFor="auth-email" className="block text-xs font-medium text-[#B8D8C6] mb-1.5">
                Email address
              </label>
              <input
                id="auth-email"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="engineer@municipality.gov"
                className="w-full px-3 py-2 rounded-lg bg-[#071C16] border border-[#00C781]/24 text-sm text-[#EAF7EF] placeholder:text-[#6F9682] focus:outline-none focus:ring-2 focus:ring-[#00C781]"
              />
            </div>

            <div>
              <label htmlFor="auth-password" className="block text-xs font-medium text-[#B8D8C6] mb-1.5">
                Password
              </label>
              <input
                id="auth-password"
                type="password"
                required
                minLength={6}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Minimum 6 characters"
                className="w-full px-3 py-2 rounded-lg bg-[#071C16] border border-[#00C781]/24 text-sm text-[#EAF7EF] placeholder:text-[#6F9682] focus:outline-none focus:ring-2 focus:ring-[#00C781]"
              />
            </div>

            {error ? <p className="text-xs text-rose-400">{error}</p> : null}
            {notice ? <p className="text-xs text-[#00C781]">{notice}</p> : null}

            <button
              type="submit"
              disabled={submitting}
              className="w-full py-2.5 px-4 rounded-xl bg-gradient-to-r from-[#00C781] to-[#75E6B1] hover:from-[#12DA92] hover:to-[#B7FF4A] text-[#051811] text-sm font-semibold shadow-[0_0_24px_-6px_rgba(0,199,129,0.6)] transition-all disabled:opacity-60"
            >
              {submitting
                ? 'Please wait...'
                : mode === 'signin'
                  ? 'Sign In'
                  : 'Create Account'}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
