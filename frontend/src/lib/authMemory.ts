const SIGNED_IN_KEY = 'mp_signed_in_before';

function read(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function write(key: string, value: string) {
  try {
    localStorage.setItem(key, value);
  } catch {
    return;
  }
}

export function hasSignedInOnDevice(): boolean {
  return read(SIGNED_IN_KEY) === '1';
}

export function rememberSignedIn() {
  write(SIGNED_IN_KEY, '1');
}

export function signedOutPath(): '/login' | '/sign-up' {
  return hasSignedInOnDevice() ? '/login' : '/sign-up';
}
