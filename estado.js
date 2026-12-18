// Solo para ti: lee y guarda el contenido. Exige un acceso válido de Cloudflare Access.
const json = (datos, estado = 200) =>
  new Response(JSON.stringify(datos), {
    status: estado,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" },
  });

function decodificar(texto) {
  const relleno = texto.replace(/-/g, "+").replace(/_/g, "/");
  return Uint8Array.from(atob(relleno), (c) => c.charCodeAt(0));
}

async function accesoValido(request, env) {
  try {
    const token = request.headers.get("Cf-Access-Jwt-Assertion");
    if (!token || !env.TEAM_DOMAIN || !env.POLICY_AUD) return false;
    const [cabecera, carga, firma] = token.split(".");
    if (!firma) return false;
    const h = JSON.parse(new TextDecoder().decode(decodificar(cabecera)));
    const p = JSON.parse(new TextDecoder().decode(decodificar(carga)));
    const ahora = Date.now() / 1000;
    if (h.alg !== "RS256" || !(p.exp > ahora) || (p.nbf && p.nbf > ahora)) return false;
    if (![].concat(p.aud).includes(env.POLICY_AUD)) return false;
    if (p.iss !== `https://${env.TEAM_DOMAIN}`) return false;
    const claves = await (await fetch(`https://${env.TEAM_DOMAIN}/cdn-cgi/access/certs`)).json();
    const jwk = claves.keys.find((k) => k.kid === h.kid);
    if (!jwk) return false;
    const clave = await crypto.subtle.importKey("jwk", jwk, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["verify"]);
    return await crypto.subtle.verify("RSASSA-PKCS1-v1_5", clave, decodificar(firma), new TextEncoder().encode(`${cabecera}.${carga}`));
  } catch (e) {
    return false;
  }
}

const texto = (v, max) => String(v ?? "").trim().slice(0, max);
const enlace = (v) => {
  try {
    const u = new URL(String(v));
    return u.protocol === "http:" || u.protocol === "https:" ? u.href : "";
  } catch (e) {
    return "";
  }
};
const fecha = (v) => (Number.isFinite(Date.parse(v)) ? new Date(v).toISOString() : null);

function limpiar(e) {
  const salida = { resumen: null, notas: [] };
  if (e && e.resumen && texto(e.resumen.texto, 1500)) {
    salida.resumen = { texto: texto(e.resumen.texto, 1500), hasta: fecha(e.resumen.hasta) };
  }
  for (const n of Array.isArray(e && e.notas) ? e.notas.slice(0, 30) : []) {
    const titulo = texto(n.titulo, 140);
    if (!titulo) continue;
    salida.notas.push({
      id: texto(n.id, 40) || crypto.randomUUID(),
      titulo,
      texto: texto(n.texto, 2000),
      enlace: enlace(n.enlace),
      fecha: fecha(n.fecha) || new Date().toISOString(),
    });
  }
  return salida;
}

export async function onRequest({ request, env }) {
  if (!(await accesoValido(request, env))) return json({ error: "No autorizado" }, 401);
  if (!env.CONTENIDO) return json({ error: "Falta conectar el almacenamiento KV" }, 500);
  if (request.method === "GET") {
    return json((await env.CONTENIDO.get("estado", "json")) || { resumen: null, notas: [] });
  }
  if (request.method === "PUT") {
    if (!(request.headers.get("content-type") || "").includes("application/json")) return json({ error: "Formato no válido" }, 415);
    let cuerpo;
    try {
      cuerpo = await request.json();
    } catch (e) {
      return json({ error: "JSON no válido" }, 400);
    }
    const estado = limpiar(cuerpo);
    await env.CONTENIDO.put("estado", JSON.stringify(estado));
    return json(estado);
  }
  return json({ error: "Método no permitido" }, 405);
}
