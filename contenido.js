// Público: devuelve las notas y el resumen corregido que guardaste en el panel.
export async function onRequestGet({ env }) {
  let estado = { resumen: null, notas: [] };
  try {
    const guardado = env.CONTENIDO && (await env.CONTENIDO.get("estado", "json"));
    if (guardado) estado = guardado;
  } catch (e) {}
  return new Response(JSON.stringify(estado), {
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "public, max-age=30" },
  });
}
