"use client";

import { useRouter } from "next/navigation";
import { useId, useRef, useState, useTransition, type FormEvent } from "react";

import { Button } from "@/components/ui/button";
import type { getProfile, listAddresses } from "@/lib/profiles/service";

type Profile = Awaited<ReturnType<typeof getProfile>>;
type Address = Awaited<ReturnType<typeof listAddresses>>[number];
type FieldErrors = Record<string, string[] | undefined>;

const addressFields = [
  { name: "label", label: "Address label", max: 60, autoComplete: "off" },
  { name: "recipient", label: "Recipient", max: 100, autoComplete: "shipping name" },
  {
    name: "phone",
    label: "Delivery phone",
    max: 16,
    autoComplete: "shipping tel",
    pattern: "[+]?[0-9]{7,15}",
  },
  { name: "line1", label: "Street address", max: 200, autoComplete: "shipping address-line1" },
  {
    name: "line2",
    label: "Address line 2",
    max: 200,
    autoComplete: "shipping address-line2",
    optional: true,
  },
  { name: "barangay", label: "Barangay", max: 100, autoComplete: "off", optional: true },
  {
    name: "city",
    label: "City or municipality",
    max: 100,
    autoComplete: "shipping address-level2",
  },
  { name: "province", label: "Province", max: 100, autoComplete: "shipping address-level1" },
  {
    name: "postalCode",
    label: "Postal code",
    max: 4,
    autoComplete: "shipping postal-code",
    pattern: "[0-9]{4}",
  },
] as const;

function Field({
  name,
  label,
  value,
  required,
  max,
  pattern,
  autoComplete,
  error,
  inputRef,
}: {
  name: string;
  label: string;
  value?: string | null;
  required?: boolean;
  max: number;
  pattern?: string;
  autoComplete: string;
  error?: string;
  inputRef?: (element: HTMLInputElement | null) => void;
}) {
  const id = useId();
  return (
    <label htmlFor={id} className="grid gap-1.5 text-sm font-medium">
      {label}
      <input
        ref={inputRef}
        id={id}
        name={name}
        defaultValue={value ?? ""}
        required={required}
        maxLength={max}
        pattern={pattern}
        autoComplete={autoComplete}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? id + "-error" : undefined}
        className="min-w-0 rounded-lg border bg-background px-3 py-2 focus-visible:ring-2 focus-visible:ring-ring"
      />
      {error && (
        <span id={id + "-error"} className="text-destructive">
          {error}
        </span>
      )}
    </label>
  );
}

function formValues(event: FormEvent<HTMLFormElement>) {
  event.preventDefault();
  return Object.fromEntries(
    Array.from(new FormData(event.currentTarget), ([name, value]) => [
      name,
      String(value).trim() || null,
    ]),
  );
}

function focusInput(element: HTMLInputElement | null) {
  element?.focus();
}

export function ProfileEditor({ profile, addresses }: { profile: Profile; addresses: Address[] }) {
  const router = useRouter();
  const editorTrigger = useRef<HTMLElement | null>(null);
  const base = "/api/profile/addresses";
  const [editing, setEditing] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [fields, setFields] = useState<FieldErrors>({});
  const [form, setForm] = useState<"profile" | "address" | null>(null);
  const current = addresses.find((item) => item.id === editing);

  function save(
    path: string,
    method: string,
    message: string,
    body?: object,
    source?: "profile" | "address",
  ) {
    setNotice("");
    setError("");
    setFields({});
    setForm(source ?? null);
    startTransition(async () => {
      try {
        const response = await fetch(path, {
          method,
          ...(body
            ? { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }
            : {}),
        });
        if (!response.ok) {
          const data = await response.json();
          setError(data.message ?? "The request failed.");
          setFields(data.fields ?? {});
          return;
        }

        if (source === "address" || (method === "DELETE" && path === base + "/" + editing)) {
          setEditing(null);
        }
        setNotice(message);
        router.refresh();
      } catch {
        setError("Unable to complete the request. Please try again.");
      }
    });
  }

  return (
    <div className="space-y-6">
      <div aria-live="polite" role="status">
        {pending ? "Saving…" : notice}
      </div>
      {error && (
        <p role="alert" className="text-destructive">
          {error}
        </p>
      )}
      <section
        className="space-y-4 rounded-xl border bg-card p-4 sm:p-6"
        aria-labelledby="profile-heading"
      >
        <h2 id="profile-heading" className="text-xl font-semibold">
          Profile
        </h2>
        <form
          onSubmit={(event) =>
            save("/api/profile", "PATCH", "Profile saved.", formValues(event), "profile")
          }
        >
          <fieldset disabled={pending} className="grid gap-4 sm:grid-cols-2">
            <Field
              name="displayName"
              label="Display name"
              value={profile.displayName}
              max={100}
              autoComplete="nickname"
              error={form === "profile" ? fields.displayName?.[0] : undefined}
            />
            <Field
              name="phone"
              label="Profile phone"
              value={profile.phone}
              max={16}
              autoComplete="tel"
              pattern="[+]?[0-9]{7,15}"
              error={form === "profile" ? fields.phone?.[0] : undefined}
            />
            <Button type="submit" className="justify-self-start">
              Save profile
            </Button>
          </fieldset>
        </form>
      </section>

      <section
        className="space-y-4 rounded-xl border bg-card p-4 sm:p-6"
        aria-labelledby="addresses-heading"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 id="addresses-heading" className="text-xl font-semibold">
            Delivery addresses
          </h2>
          <Button
            type="button"
            disabled={pending || editing === "new"}
            onClick={(event) => {
              editorTrigger.current = event.currentTarget;
              setFields({});
              setEditing("new");
            }}
          >
            Add address
          </Button>
        </div>
        {!addresses.length && <p className="text-muted-foreground">You have no saved addresses.</p>}
        {addresses.map((address) => {
          const path = base + "/" + address.id;
          return (
            <article
              key={address.id}
              aria-label={address.label}
              className="space-y-2 rounded-lg border p-4 break-words"
            >
              <h3 className="font-semibold">
                {address.label}
                {address.isDefault && (
                  <span className="ml-2 text-sm text-muted-foreground">Default</span>
                )}
              </h3>
              <p>
                {address.recipient} · {address.phone}
              </p>
              <p>
                {[
                  address.line1,
                  address.line2,
                  address.barangay,
                  address.city,
                  address.province,
                  address.postalCode,
                ]
                  .filter(Boolean)
                  .join(", ")}
              </p>
              <div className="flex flex-wrap gap-2">
                <Button
                  variant="outline"
                  type="button"
                  disabled={pending}
                  onClick={(event) => {
                    editorTrigger.current = event.currentTarget;
                    setFields({});
                    setEditing(address.id);
                  }}
                >
                  Edit
                </Button>
                {!address.isDefault && (
                  <Button
                    variant="outline"
                    type="button"
                    disabled={pending}
                    onClick={() => save(path + "/default", "PUT", "Default address updated.")}
                  >
                    Set default
                  </Button>
                )}
                <Button
                  variant="destructive"
                  type="button"
                  disabled={pending}
                  onClick={() => {
                    if (window.confirm("Delete this delivery address?")) {
                      save(path, "DELETE", "Address deleted.");
                    }
                  }}
                >
                  Delete
                </Button>
              </div>
            </article>
          );
        })}

        {editing && (
          <form
            key={editing}
            aria-labelledby="edit-address-heading"
            className="space-y-4 rounded-lg border p-4"
            onSubmit={(event) =>
              save(
                current ? base + "/" + current.id : base,
                current ? "PATCH" : "POST",
                "Address saved.",
                formValues(event),
                "address",
              )
            }
          >
            <h3 id="edit-address-heading" className="font-semibold">
              {current ? "Edit delivery address" : "New delivery address"}
            </h3>
            <fieldset disabled={pending} className="grid gap-4 sm:grid-cols-2">
              {addressFields.map((field) => (
                <Field
                  key={field.name}
                  inputRef={field.name === "label" ? focusInput : undefined}
                  {...field}
                  required={!("optional" in field)}
                  value={current?.[field.name]}
                  error={form === "address" ? fields[field.name]?.[0] : undefined}
                />
              ))}
            </fieldset>
            <div className="flex gap-2">
              <Button type="submit" disabled={pending}>
                Save address
              </Button>
              <Button
                type="button"
                variant="outline"
                disabled={pending}
                onClick={() => {
                  setEditing(null);
                  requestAnimationFrame(() => editorTrigger.current?.focus());
                }}
              >
                Cancel
              </Button>
            </div>
          </form>
        )}
      </section>
    </div>
  );
}
