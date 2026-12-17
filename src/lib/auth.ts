import { db } from "@/db";
import { createAuth } from "@/lib/auth-config";

// Normal application authentication uses the development database.
export const auth = createAuth(db);
