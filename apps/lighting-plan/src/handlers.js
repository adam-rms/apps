// The editor's work all happens in its page (src/main.tsx). AdamRMS runs an App's handlers on
// the server; it has one, so the App has code to install.
export async function ping() {
  return { ok: true };
}
