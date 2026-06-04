// Wallet top-up endpoint.
// IMPORTANT: This endpoint is DISABLED until a real payment gateway is wired up.
// Previously it credited the wallet directly with no payment verification, which
// allowed any authenticated user to mint unlimited credits. Re-enable only after
// integrating a payment provider (e.g. Paystack) and crediting the wallet ONLY
// from a verified server-side webhook.
const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

Deno.serve((req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });

  return new Response(
    JSON.stringify({
      error: "Wallet top-ups are temporarily unavailable. A payment provider must be configured.",
    }),
    { status: 503, headers: { ...corsHeaders, "Content-Type": "application/json" } },
  );
});
