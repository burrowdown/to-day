import { useMutation } from '@tanstack/react-query';
import { request } from './api.ts';
import { isSignedOut } from './query-client.ts';

export function SignOut() {
  const signOut = useMutation({
    mutationFn: () => request('POST', '/auth/logout'),
    // A full page load, so nothing from the session stays in memory.
    onSuccess: () => window.location.assign('/'),
    onError: (error) => {
      if (isSignedOut(error)) window.location.assign('/');
    },
  });

  return (
    <>
      <button className="button" type="button" onClick={() => signOut.mutate()}>
        Sign out
      </button>
      {signOut.isError && <p className="bad">Couldn&apos;t sign out. Try again.</p>}
    </>
  );
}
