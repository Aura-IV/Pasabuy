-- Bind an operator-reviewed array of existing Better Auth user UUIDs as $1.
-- Run against disposable PostgreSQL for tests. Shared execution needs PB-03 approval.
INSERT INTO public.user_profiles (user_id, role, status)
SELECT id, 'customer', 'active'
FROM public.users
WHERE id = ANY($1::uuid[])
ORDER BY id
ON CONFLICT (user_id) DO NOTHING;
