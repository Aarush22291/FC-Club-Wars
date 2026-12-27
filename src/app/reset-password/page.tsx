import { ResetPasswordForm } from "@/components/password-recovery";

export const dynamic = "force-dynamic";
export const metadata = { title: "Reset password" };

export default function ResetPassword() {
  return (
    <main id="main-content" tabIndex={-1}>
      <ResetPasswordForm />
    </main>
  );
}
