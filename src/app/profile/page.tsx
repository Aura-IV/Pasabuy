import Link from "next/link";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { Suspense } from "react";

import { checkAuthorization } from "@/lib/authorization/errors";
import { getProfile, listAddresses } from "@/lib/profiles/service";

import { ProfileEditor } from "./profile-editor";

async function ProfileContent() {
  const requestHeaders = await headers();
  const result = await checkAuthorization(() =>
    Promise.all([getProfile(requestHeaders), listAddresses(requestHeaders)]),
  );
  if (!result.ok) {
    if (result.error.code === "unauthenticated") redirect("/login");
    return <p role="alert">{result.error.message}</p>;
  }

  const [profile, addresses] = result.value;
  return <ProfileEditor profile={profile} addresses={addresses} />;
}

export default function ProfilePage() {
  return (
    <main className="mx-auto max-w-3xl space-y-6 px-4 py-8 sm:px-8">
      <Link href="/" className="text-sm underline">
        Home
      </Link>
      <h1 className="text-3xl font-bold">Profile and delivery addresses</h1>
      <Suspense fallback={<p role="status">Loading your profile…</p>}>
        <ProfileContent />
      </Suspense>
    </main>
  );
}
