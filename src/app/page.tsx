import Link from "next/link";

import { LogoutButton } from "@/components/auth/logout-button";
import { getSession } from "@/lib/auth-session";

export const instant = false;

export default async function Home() {
  const session = await getSession();

  return (
    <main className="flex min-h-screen flex-col items-center justify-center bg-background px-6 py-12">
      <div className="w-full max-w-2xl space-y-8 text-center">
        <div className="space-y-3">
          <h1 className="text-4xl font-bold tracking-tight">Pasabuy</h1>
          <p className="text-muted-foreground">Your convenient way to shop and buy together.</p>
        </div>

        {session ? (
          <div className="space-y-4 rounded-2xl border bg-card p-8">
            <h2 className="text-2xl font-semibold">Welcome, {session.user.name}!</h2>

            <p className="text-sm text-muted-foreground">
              You are logged in as {session.user.email}.
            </p>

            <div className="flex items-center justify-center gap-4">
              <Link href="/profile" className="text-sm underline">
                Manage profile and addresses
              </Link>
              <LogoutButton />
            </div>
          </div>
        ) : (
          <div className="space-y-4 rounded-2xl border bg-card p-8">
            <h2 className="text-2xl font-semibold">Welcome to Pasabuy!</h2>

            <p className="text-sm text-muted-foreground">
              Log in or create an account to get started.
            </p>

            <div className="flex flex-col justify-center gap-3 sm:flex-row">
              <Link
                href="/login"
                className="rounded-lg bg-primary px-6 py-2 text-sm font-medium text-primary-foreground hover:opacity-90"
              >
                Log in
              </Link>

              <Link
                href="/register"
                className="rounded-lg border px-6 py-2 text-sm font-medium hover:bg-muted"
              >
                Create account
              </Link>
            </div>
          </div>
        )}
      </div>
    </main>
  );
}
