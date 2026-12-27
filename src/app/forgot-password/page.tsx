import { ForgotPasswordForm } from "@/components/password-recovery";

export const metadata = { title: "Forgot password" };

export default function ForgotPassword() {
  return (
    <main id="main-content" tabIndex={-1}>
      <ForgotPasswordForm />
    </main>
  );
}
