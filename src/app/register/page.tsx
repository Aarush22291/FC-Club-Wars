import { RegisterForm } from "@/components/register-form";
import { getIdentity } from "@/server/auth/session";
export const metadata = { title: "Register your club" };
export default async function Register() {
  const identity = await getIdentity(true);
  return (
    <main id="main-content" tabIndex={-1}>
      <RegisterForm
        identity={
          identity ? { name: identity.name, email: identity.email } : undefined
        }
      />
    </main>
  );
}
