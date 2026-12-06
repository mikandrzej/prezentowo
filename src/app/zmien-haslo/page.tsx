import { PasswordForm } from "@/components/PasswordForm";
import { requireUser } from "@/server/session";

export default async function ForcePasswordChangePage() {
  const user = await requireUser({ allowPasswordChange: true });
  return (
    <div className="mx-auto max-w-sm">
      <h1 className="mb-2">Ustaw nowe hasło</h1>
      {user.mustChangePassword && (
        <p className="mb-4 text-sm text-stone-600">Logujesz się hasłem tymczasowym. Ustaw własne hasło, aby kontynuować.</p>
      )}
      <PasswordForm needsCurrent={!user.mustChangePassword} />
    </div>
  );
}

