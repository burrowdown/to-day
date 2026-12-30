export function SignIn() {
  const failed = new URLSearchParams(window.location.search).get('signin') === 'failed';
  return (
    <main className="signed-out">
      {failed && <p className="bad">Sign-in didn&apos;t work. Try again.</p>}
      <a className="button" href="/api/auth/login">
        Sign in with GitHub
      </a>
    </main>
  );
}
