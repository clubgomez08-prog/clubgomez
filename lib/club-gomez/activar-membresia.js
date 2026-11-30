import { PLANES_MEMBRESIA } from "@/lib/club-gomez/planes";
import {
  asignarClavesDelPool,
  canalClaveDeOrigen,
  periodoDe,
  validarClavesFisicas,
} from "@/lib/club-gomez/claves-pool";
import { parseFechaNacimiento } from "@/lib/club-gomez/fecha-nacimiento";
import { enviarTicketCompra } from "@/lib/email";
import { leerSorteoPor } from "@/lib/club-gomez/sorteos";
import {
  buscarMiembroPorIdentidad,
  buscarMiembroParaVentaFisica,
  esCedulaPlaceholder,
  esTelefonoPlaceholder,
} from "@/lib/club-gomez/miembro-identidad";

export function esEmailPlaceholder(email) {
  const e = String(email || "")
    .trim()
    .toLowerCase();
  if (!e || !e.includes("@")) return true;
  return (
    e.startsWith("fisico.") || e.endsWith("@sin-email.clubgomez.co")
  );
}

/**
 * Activa membresía (WhatsApp / admin / Bold) + claves + correo.
 */
export async function activarMembresiaManual(
  supabaseAdmin,
  {
    planId,
    plan: planElegido = null,
    nombre,
    cedula,
    email,
    telefono,
    ciudad,
    fechaNacimiento = null,
    origen = "whatsapp",
    solicitudId = null,
    boldOrderId = null,
    boldTransactionId = null,
    montoCop = null,
    clavesManuales = null,
    sorteoId = null,
    rangoFisico = null,
    rangoWeb = null,
    /** Si es false, no manda el correo (ej. venta física lo envía después, editado). */
    enviarCorreo = true,
  }
) {
  const plan = planElegido || PLANES_MEMBRESIA[planId] || PLANES_MEMBRESIA.esencial;

  async function yaActivoPorBold() {
    if (!boldOrderId) return null;
    const { data: pagoExistente } = await supabaseAdmin
      .from("pagos")
      .select("id, miembro_id, membresia_id")
      .eq("wompi_reference", boldOrderId)
      .maybeSingle();
    if (!pagoExistente) return null;
    const { data: miembroPago } = pagoExistente.miembro_id
      ? await supabaseAdmin
          .from("miembros")
          .select("*")
          .eq("id", pagoExistente.miembro_id)
          .maybeSingle()
      : { data: null };
    let clavesYa = [];
    if (pagoExistente.membresia_id) {
      const { data: clavesRows } = await supabaseAdmin
        .from("claves")
        .select("numero")
        .eq("membresia_id", pagoExistente.membresia_id);
      clavesYa = (clavesRows || []).map((c) => c.numero);
    }
    return {
      miembro: miembroPago,
      membresia: pagoExistente.membresia_id
        ? { id: pagoExistente.membresia_id }
        : null,
      plan,
      claves: clavesYa,
      emailOk: false,
      alreadyActive: true,
    };
  }

  const previo = await yaActivoPorBold();
  if (previo) return previo;

  // Evita carrera webhook + página de retorno: solo uno convierte la solicitud.
  let reclamoBold = false;
  if (boldOrderId && solicitudId) {
    const { data: claimed, error: claimErr } = await supabaseAdmin
      .from("solicitudes_membresia")
      .update({ estado: "convertida" })
      .eq("id", solicitudId)
      .in("estado", ["nueva", "contactada"])
      .select("id")
      .maybeSingle();
    if (claimErr) throw new Error(claimErr.message);
    if (!claimed) {
      const otra = await yaActivoPorBold();
      if (otra) return otra;
      return {
        miembro: null,
        membresia: null,
        plan,
        claves: [],
        emailOk: false,
        alreadyActive: true,
      };
    }
    reclamoBold = true;
  }

  async function liberarReclamoBold() {
    if (!reclamoBold || !solicitudId) return;
    await supabaseAdmin
      .from("solicitudes_membresia")
      .update({ estado: "nueva" })
      .eq("id", solicitudId)
      .eq("estado", "convertida");
  }

  const inicia = new Date();
  const periodo = periodoDe(inicia);

  // Físico: validar los números impresos antes de crear o tocar nada.
  const numerosFisicos =
    Array.isArray(clavesManuales) && clavesManuales.length
      ? await validarClavesFisicas(supabaseAdmin, {
          numeros: clavesManuales,
          periodo,
          countEsperado: plan.clavesLibre ? undefined : plan.claves,
          sorteoId,
          rango: rangoFisico,
        })
      : null;

  const telefonoNorm = String(telefono || "").trim();
  const telefonoDigits = telefonoNorm.replace(/\D/g, "");
  const emailRaw = String(email || "")
    .trim()
    .toLowerCase();
  const emailKey =
    !esTelefonoPlaceholder(telefonoNorm) && telefonoDigits
      ? telefonoDigits.slice(0, 16)
      : `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
  const emailNorm = esEmailPlaceholder(emailRaw)
    ? `fisico.${emailKey}@sin-email.clubgomez.co`
    : emailRaw;
  const cedulaRaw = String(cedula || "").trim() || null;
  const cedulaNorm =
    cedulaRaw && !esCedulaPlaceholder(cedulaRaw) ? cedulaRaw : null;
  const dob = parseFechaNacimiento(fechaNacimiento);

  const origenDb =
    origen === "manual" || origen === "fisico"
      ? "manual"
      : origen === "bold"
        ? "bold"
        : origen === "admin"
          ? "admin"
          : "whatsapp";

  let metodoPago =
    origenDb === "bold" ? "bold" : origenDb === "manual" ? "efectivo" : "otro";

  // Venta física: mismo celular/cédula real = misma persona (2ª compra = otro paquete).
  // No une por 0000000000 / placeholders.
  let miembro =
    origenDb === "manual"
      ? await buscarMiembroParaVentaFisica(supabaseAdmin, {
          email: emailNorm,
          cedula: cedulaNorm,
          telefono: telefonoNorm,
        })
      : await buscarMiembroPorIdentidad(supabaseAdmin, {
          email: emailNorm,
          cedula: cedulaNorm,
          telefono: telefonoNorm,
        });

  if (!miembro) {
    const insertRow = {
      nombre: String(nombre || "").trim(),
      email: emailNorm,
      telefono: telefonoNorm || "0000000000",
      ciudad: ciudad || null,
      estado: "activo",
      cedula: cedulaNorm || `fis-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`,
    };
    if (dob) insertRow.fecha_nacimiento = dob;

    const { data: created, error: createErr } = await supabaseAdmin
      .from("miembros")
      .insert(insertRow)
      .select("*")
      .single();
    if (createErr?.code === "23505") {
      miembro =
        origenDb === "manual"
          ? await buscarMiembroParaVentaFisica(supabaseAdmin, {
              email: emailNorm,
              cedula: cedulaNorm,
              telefono: telefonoNorm,
            })
          : await buscarMiembroPorIdentidad(supabaseAdmin, {
              email: emailNorm,
              cedula: cedulaNorm,
              telefono: telefonoNorm,
            });
      if (!miembro) throw new Error(createErr.message);
    } else if (createErr) {
      throw new Error(createErr.message);
    } else {
      miembro = created;
    }
  }

  if (miembro) {
    const otraVez = await yaActivoPorBold();
    if (otraVez) return otraVez;

    const updateRow = {
      telefono: telefonoNorm || miembro.telefono,
      ciudad: ciudad || miembro.ciudad,
      estado: "activo",
      updated_at: new Date().toISOString(),
    };
    // Venta física: no pisar el nombre de un cliente ya existente.
    if (origenDb !== "manual") {
      updateRow.nombre = String(nombre || miembro.nombre).trim();
    } else if (!String(miembro.nombre || "").trim() && nombre) {
      updateRow.nombre = String(nombre).trim();
    }
    const cedulaActual = String(miembro.cedula || "");
    if (
      cedulaNorm &&
      (!cedulaActual || cedulaActual.startsWith("fis-") || esCedulaPlaceholder(cedulaActual))
    ) {
      updateRow.cedula = cedulaNorm;
    }
    if (dob && !miembro.fecha_nacimiento) {
      updateRow.fecha_nacimiento = dob;
    }

    let { data: updated, error: upErr } = await supabaseAdmin
      .from("miembros")
      .update(updateRow)
      .eq("id", miembro.id)
      .select("*")
      .single();
    if (upErr?.code === "23505") {
      // Choque de cédula/teléfono único: seguimos con la ficha encontrada.
      const retry = { ...updateRow };
      delete retry.cedula;
      if (origenDb === "manual") delete retry.telefono;
      ({ data: updated, error: upErr } = await supabaseAdmin
        .from("miembros")
        .update(retry)
        .eq("id", miembro.id)
        .select("*")
        .single());
      if (upErr?.code === "23505") {
        updated = miembro;
        upErr = null;
      }
    }
    if (upErr) {
      await liberarReclamoBold();
      throw new Error(upErr.message);
    }
    miembro = updated || miembro;
  }

  let vence = null;
  if (sorteoId) {
    const { data: sorteoRow } = await supabaseAdmin
      .from("sorteos_rifa")
      .select("fecha_sorteo")
      .eq("id", sorteoId)
      .maybeSingle();
    const fecha = sorteoRow?.fecha_sorteo;
    if (fecha && /^\d{4}-\d{2}-\d{2}$/.test(fecha)) {
      vence = new Date(`${fecha}T23:59:59-05:00`);
    }
  } else {
    vence = new Date(inicia);
    vence.setDate(vence.getDate() + 30);
  }

  let memRow = null;
  {
    const insertPayload = {
      miembro_id: miembro.id,
      plan_id: plan.id,
      estado: "activa",
      inicia_en: inicia.toISOString(),
      vence_en: vence ? vence.toISOString() : null,
      origen: origenDb,
      ...(sorteoId ? { sorteo_id: sorteoId } : {}),
    };
    let { data, error } = await supabaseAdmin
      .from("membresias")
      .insert(insertPayload)
      .select("*")
      .single();

    if (error && origenDb === "bold") {
      insertPayload.origen = "whatsapp";
      ({ data, error } = await supabaseAdmin
        .from("membresias")
        .insert(insertPayload)
        .select("*")
        .single());
    }
    if (error) {
      await liberarReclamoBold();
      throw new Error(error.message);
    }
    memRow = data;
  }

  let numeros = [];
  let clavesErr = null;
  const canal = canalClaveDeOrigen(origenDb);

  // Sin números asignados la membresía no sirve: se borra para no dejar fantasmas.
  async function descartarMembresia(err) {
    await supabaseAdmin.from("membresias").delete().eq("id", memRow.id);
    await liberarReclamoBold();
    throw err;
  }

  if (numerosFisicos) {
    numeros = numerosFisicos;
    const insertRes = await supabaseAdmin.from("claves").insert(
      numeros.map((numero) => ({
        membresia_id: memRow.id,
        numero,
        periodo,
        ...(sorteoId ? { sorteo_id: sorteoId } : {}),
      }))
    );
    if (insertRes.error) {
      const dup =
        insertRes.error.code === "23505" ||
        /duplicate|unique/i.test(insertRes.error.message || "");
      await descartarMembresia(
        new Error(
          dup
            ? "Uno de esos números se acaba de asignar a otra venta. Revisa el mapa y elige otros."
            : insertRes.error.message
        )
      );
    }
  } else {
    for (let attempt = 0; attempt < 4; attempt++) {
      try {
        numeros = await asignarClavesDelPool(supabaseAdmin, {
          count: plan.claves,
          periodo,
          canal,
          sorteoId,
          rango: canal === "fisico" ? rangoFisico : rangoWeb,
        });
      } catch (err) {
        await descartarMembresia(err);
      }
      const insertRes = await supabaseAdmin.from("claves").insert(
        numeros.map((numero) => ({
          membresia_id: memRow.id,
          numero,
          periodo,
          ...(sorteoId ? { sorteo_id: sorteoId } : {}),
        }))
      );
      clavesErr = insertRes.error;
      if (!clavesErr) break;
      const msg = String(clavesErr.message || "").toLowerCase();
      const isDup =
        clavesErr.code === "23505" ||
        msg.includes("duplicate") ||
        msg.includes("unique");
      if (!isDup) break;
    }
    if (clavesErr) await descartarMembresia(new Error(clavesErr.message));
  }

  if (!plan.clavesLibre && numeros.length !== plan.claves) {
    throw new Error(
      `El plan ${plan.nombre} (${plan.precioLabel}) debe asignar ${plan.claves} oportunidad${plan.claves === 1 ? "" : "es"}; se obtuvieron ${numeros.length}.`
    );
  }

  const pagoPayload = {
    membresia_id: memRow.id,
    miembro_id: miembro.id,
    monto_cop: montoCop || plan.precio,
    estado: "aprobado",
    metodo: metodoPago,
    wompi_reference: boldOrderId || null,
    wompi_transaction_id: boldTransactionId || null,
    pagado_en: new Date().toISOString(),
    raw: boldOrderId
      ? { bold_order_id: boldOrderId, bold_transaction_id: boldTransactionId }
      : null,
  };

  let { error: pagoErr } = await supabaseAdmin.from("pagos").insert(pagoPayload);
  if (pagoErr && String(pagoErr.message || "").toLowerCase().includes("metodo")) {
    pagoPayload.metodo = "otro";
    ({ error: pagoErr } = await supabaseAdmin.from("pagos").insert(pagoPayload));
  }
  if (pagoErr) {
    const dup =
      pagoErr.code === "23505" ||
      /duplicate|unique|wompi_reference/i.test(String(pagoErr.message || ""));
    if (dup && boldOrderId) {
      await supabaseAdmin.from("claves").delete().eq("membresia_id", memRow.id);
      await supabaseAdmin.from("membresias").delete().eq("id", memRow.id);
      const otra = await yaActivoPorBold();
      if (otra) return otra;
      await liberarReclamoBold();
    }
    console.error("[activarMembresiaManual] pago:", pagoErr.message);
  }

  if (solicitudId && !reclamoBold) {
    await supabaseAdmin
      .from("solicitudes_membresia")
      .update({ estado: "convertida" })
      .eq("id", solicitudId);
  }

  let emailOk = false;
  const emailDestino = miembro.email;
  if (enviarCorreo && !esEmailPlaceholder(emailDestino)) {
    let sorteoMsg = null;
    if (sorteoId) {
      try {
        sorteoMsg = (await leerSorteoPor(supabaseAdmin, { id: sorteoId })).sorteo;
      } catch {
        sorteoMsg = null;
      }
    }
    try {
      await enviarTicketCompra(
        {
          id: miembro.id,
          nombre: miembro.nombre,
          email: emailDestino,
          cantidad_boletos: numeros.length,
          total_pagado: montoCop || plan.precio,
        },
        { nombre: `Plan ${plan.nombre}` },
        numeros,
        { useParticipantEmail: true, sorteo: sorteoMsg }
      );
      emailOk = true;
    } catch (err) {
      console.error("[activarMembresiaManual] email:", err?.message || err);
    }
  }

  return {
    miembro,
    membresia: memRow,
    plan,
    claves: numeros,
    emailOk,
  };
}
