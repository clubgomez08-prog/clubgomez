import { NextResponse } from "next/server";
import { supabaseAdmin, supabaseMissingEnv } from "@/lib/supabase";
import { formatearNumero, padClave, periodoDe } from "@/lib/club-gomez/claves-pool";
import { getPlanById } from "@/lib/club-gomez/planes";

export const dynamic = "force-dynamic";

const VENTANA_MS = 10 * 60 * 1000;
const MAX_POR_IP = 8;
const MAX_FALLOS_POR_CEDULA = 5;
const NO_ENCONTRADO =
  "No encontramos claves con esos datos este mes. Revisa la cédula y los últimos 4 dígitos de tu celular.";

// Por instancia del servidor: frena a quien prueba cédulas al azar.
const intentosIp = new Map();
const fallosCedula = new Map();

function contar(mapa, clave) {
  const ahora = Date.now();
  const lista = (mapa.get(clave) || []).filter((t) => ahora - t < VENTANA_MS);
  lista.push(ahora);
  mapa.set(clave, lista);
  if (mapa.size > 5000) {
    for (const [k, v] of mapa) {
      if (!v.some((t) => ahora - t < VENTANA_MS)) mapa.delete(k);
    }
  }
  return lista.length;
}

function vecesRecientes(mapa, clave) {
  const ahora = Date.now();
  return (mapa.get(clave) || []).filter((t) => ahora - t < VENTANA_MS).length;
}

function ipDe(request) {
  return (
    request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    request.headers.get("x-real-ip") ||
    "anon"
  );
}

/** "María Luisa Pérez" → "María L." */
function nombreParcial(nombre) {
  const partes = String(nombre || "").trim().split(/\s+/).filter(Boolean);
  if (!partes.length) return "Miembro";
  const primero = partes[0].charAt(0).toUpperCase() + partes[0].slice(1).toLowerCase();
  return partes[1] ? `${primero} ${partes[1].charAt(0).toUpperCase()}.` : primero;
}

export async function POST(request) {
  try {
    if (supabaseMissingEnv) {
      return NextResponse.json({ error: "Servicio no disponible" }, { status: 503 });
    }

    const ip = ipDe(request);
    if (contar(intentosIp, ip) > MAX_POR_IP) {
      return NextResponse.json(
        { error: "Demasiados intentos. Espera unos minutos e inténtalo de nuevo." },
        { status: 429 }
      );
    }

    const body = await request.json().catch(() => ({}));
    const cedula = String(body.cedula || "").replace(/\D/g, "");
    const ultimos4 = String(body.ultimos4 || "").replace(/\D/g, "");

    if (cedula.length < 5 || cedula.length > 12) {
      return NextResponse.json({ error: "Escribe tu número de cédula." }, { status: 400 });
    }
    if (ultimos4.length !== 4) {
      return NextResponse.json(
        { error: "Escribe los últimos 4 dígitos de tu celular." },
        { status: 400 }
      );
    }
    if (vecesRecientes(fallosCedula, cedula) >= MAX_FALLOS_POR_CEDULA) {
      return NextResponse.json(
        { error: "Demasiados intentos con esta cédula. Espera unos minutos." },
        { status: 429 }
      );
    }

    const conPuntos = cedula.replace(/\B(?=(\d{3})+(?!\d))/g, ".");
    const { data: encontrados } = await supabaseAdmin
      .from("miembros")
      .select("id, nombre, telefono")
      .in("cedula", [...new Set([cedula, conPuntos])])
      .limit(1);
    const miembro = encontrados?.[0] || null;

    const telDigits = String(miembro?.telefono || "").replace(/\D/g, "");
    if (!miembro || telDigits.length < 4 || !telDigits.endsWith(ultimos4)) {
      contar(fallosCedula, cedula);
      return NextResponse.json({ error: NO_ENCONTRADO }, { status: 404 });
    }

    const periodo = periodoDe();
    const { data: membresias } = await supabaseAdmin
      .from("membresias")
      .select(
        "id, plan_id, sorteo_id, claves(numero, periodo, sorteo_id), sorteos_rifa(id, nombre, fecha_sorteo, loteria, slug)"
      )
      .eq("miembro_id", miembro.id)
      .eq("estado", "activa");

    const planNombreCache = new Map();
    async function nombrePlan(planId) {
      const id = String(planId || "");
      if (planNombreCache.has(id)) return planNombreCache.get(id);
      let nombre = getPlanById(id)?.nombre || id || "Plan";
      if (/^[0-9a-f-]{36}$/i.test(id)) {
        const { data: fila } = await supabaseAdmin
          .from("sorteo_planes")
          .select("nombre")
          .eq("id", id)
          .maybeSingle();
        if (fila?.nombre) nombre = fila.nombre;
      }
      planNombreCache.set(id, nombre);
      return nombre;
    }

    const grupos = [];
    for (const m of membresias || []) {
      const numeros = (m.claves || [])
        .filter((c) =>
          m.sorteo_id
            ? !c.sorteo_id || c.sorteo_id === m.sorteo_id
            : c.periodo === periodo && !c.sorteo_id
        )
        .map((c) => {
          const digits = String(c.numero ?? "").replace(/\D/g, "");
          return digits.length >= 4 ? formatearNumero(c.numero, 4) : padClave(c.numero);
        })
        .sort();
      if (!numeros.length) continue;
      const s = m.sorteos_rifa || null;
      grupos.push({
        plan: await nombrePlan(m.plan_id),
        numeros,
        sorteo: s
          ? {
              nombre: s.nombre || null,
              fecha: s.fecha_sorteo || null,
              loteria: s.loteria || null,
              slug: s.slug || null,
            }
          : null,
      });
    }

    if (!grupos.length) {
      return NextResponse.json({ error: NO_ENCONTRADO }, { status: 404 });
    }

    // Un pie por sorteo distinto (Navidad 26 dic, etc.). Ya no usa la campaña vieja.
    const sorteosUnicos = [];
    const vistos = new Set();
    for (const g of grupos) {
      const key = g.sorteo?.fecha || g.sorteo?.slug || "";
      if (!g.sorteo || !key || vistos.has(key)) continue;
      vistos.add(key);
      sorteosUnicos.push(g.sorteo);
    }

    return NextResponse.json({
      ok: true,
      nombre: nombreParcial(miembro.nombre),
      grupos,
      total: grupos.reduce((n, g) => n + g.numeros.length, 0),
      sorteos: sorteosUnicos,
      // Compat: primer sorteo encontrado (el de la compra, no la campaña).
      sorteo: sorteosUnicos[0] || null,
    });
  } catch (err) {
    console.error("[claves/verificar]", err);
    return NextResponse.json(
      { error: "No pudimos consultar en este momento. Inténtalo más tarde." },
      { status: 500 }
    );
  }
}
