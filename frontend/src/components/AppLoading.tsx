import { LogoM } from './auth/LogoWordmark';

export function AppLoading({ message }: { message: string }) {
  return (
    <div className="min-h-dvh bg-surface grid place-items-center px-6">
      <div role="status" className="flex flex-col items-center gap-5 text-center">
        <LogoM className="h-11 w-auto animate-pulse motion-reduce:animate-none" />
        <p className="text-sm text-on-surface-variant">{message}</p>
      </div>
    </div>
  );
}
