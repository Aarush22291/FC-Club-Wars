// The Neon SDK owns the cookie and provider response protocol for its three
// allowlisted operations. Keep it lazy so ordinary application API imports do
// not initialize the browser auth client.
type AuthClient = typeof import("../auth-client").authClient;

export const authApi = {
  async signIn(...args: Parameters<AuthClient["signIn"]["email"]>) {
    const { authClient } = await import("../auth-client");
    return authClient.signIn.email(...args);
  },
  async signOut(...args: Parameters<AuthClient["signOut"]>) {
    const { authClient } = await import("../auth-client");
    return authClient.signOut(...args);
  },
  async session(...args: Parameters<AuthClient["getSession"]>) {
    const { authClient } = await import("../auth-client");
    return authClient.getSession(...args);
  },
};
