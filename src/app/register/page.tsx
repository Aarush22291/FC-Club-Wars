import { RegisterForm } from "@/components/register-form";
import { getIdentity } from "@/server/auth/session";
export default async function Register() {
  const identity = await getIdentity(true);
  return (
    <RegisterForm
      identity={
        identity ? { name: identity.name, email: identity.email } : undefined
      }
    />
  );
}
