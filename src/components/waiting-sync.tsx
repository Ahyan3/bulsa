import { WaitingEntries } from "@/components/waiting-entries";
import { createClient } from "@/lib/supabase/server";

/** Says who is signed in, so what was typed offline can only go to the account it was typed in. */
export async function WaitingSync() {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  const id = data?.claims?.sub;
  return id ? <WaitingEntries account={id} /> : null;
}
