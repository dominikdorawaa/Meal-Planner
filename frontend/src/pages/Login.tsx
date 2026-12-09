import { SignIn, SignUp } from '@clerk/react';
import { Wordmark } from '../components/Wordmark';

interface LoginProps {
  mode?: 'sign-in' | 'sign-up';
  error?: string | null;
}

export function Login({ mode = 'sign-in', error = null }: LoginProps) {
  return (
    <div className="min-h-screen flex flex-col items-center justify-center gap-6 p-6 bg-surface">
      <div className="flex flex-col items-center">
        <img src="/favicon.svg" alt="" className="w-16 h-16 rounded-2xl mb-4" />
        <h1 className="text-2xl text-on-surface"><Wordmark /></h1>
      </div>
      {error && <p role="alert" className="max-w-sm text-red-400 text-sm text-center">{error}</p>}
      {mode === 'sign-up'
        ? <SignUp routing="path" path="/sign-up" signInUrl="/login" />
        : <SignIn routing="path" path="/login" signUpUrl="/sign-up" />}
    </div>
  );
}
