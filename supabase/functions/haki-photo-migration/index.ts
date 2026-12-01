// Disabled: the one-time move of old package photos to the private bucket
// finished on 14/11/2026 (17 photos). Kept only as a stub that does nothing.
Deno.serve(() => new Response(JSON.stringify({ error: 'Esta función ya no está activa.' }), { status: 410, headers: { 'content-type': 'application/json' } }));
