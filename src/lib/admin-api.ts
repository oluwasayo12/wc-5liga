import { supabase } from "@/integrations/supabase/client";

export async function adminFetch(action: string, body?: any) {
  const method = body ? "POST" : "GET";
  const queryString = `action=${action}`;

  if (method === "GET") {
    const res = await supabase.functions.invoke(`admin?${queryString}`, {});
    if (res.error) throw new Error(res.error.message);
    if (res.data?.error) throw new Error(res.data.error);
    return res.data;
  }

  const res = await supabase.functions.invoke(`admin?${queryString}`, { body });
  if (res.error) throw new Error(res.error.message);
  if (res.data?.error) throw new Error(res.data.error);
  return res.data;
}
