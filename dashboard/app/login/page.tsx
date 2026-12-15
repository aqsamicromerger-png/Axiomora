import { login } from "../actions";

const MESSAGES: Record<string, string> = {
  wrong: "That password is not right.",
  config: "The dashboard is missing settings on Vercel. See docs/DEPLOYMENT.md.",
};

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const { error } = await searchParams;
  return (
    <main>
      <form action={login} className="card login">
        <h1>
          AXIO<span>MORA</span>
        </h1>
        {error && MESSAGES[error] && <p className="notice bad">{MESSAGES[error]}</p>}
        <label htmlFor="password">Password</label>
        <input id="password" name="password" type="password" autoComplete="current-password" required autoFocus />
        <button type="submit">Sign in</button>
      </form>
    </main>
  );
}
