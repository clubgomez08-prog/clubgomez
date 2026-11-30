"use client";

import { Suspense, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { useSearchParams } from "next/navigation";
import { trackPurchase } from "@/lib/club-gomez/meta-pixel";
import { WA_NUMBER_DIGITS } from "@/lib/club-gomez/claves-whatsapp";

const WA_SOPORTE = `https://wa.me/${WA_NUMBER_DIGITS}?text=${encodeURIComponent(
  "Hola Club Gómez, tengo una duda sobre mi compra."
)}`;

function primerNombre(nombre) {
  const t = String(nombre || "").trim();
  if (!t) return "";
  return t.split(/\s+/)[0];
}

function TarjetaResultado({
  estado,
  nombre,
  email,
  orderId,
  txStatus,
  clavesCount,
  mensajeError,
}) {
  const ok = estado === "ok";
  const error = estado === "error";
  const corto = primerNombre(nombre);

  return (
    <main
      style={{
        minHeight: "100vh",
        background:
          "radial-gradient(ellipse 70% 50% at 50% -10%, rgba(184,227,81,0.18), transparent 55%), #050607",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: 20,
        fontFamily: "var(--font-poppins), Poppins, sans-serif",
        color: "#fff",
      }}
    >
      <div
        style={{
          width: "100%",
          maxWidth: 460,
          background: "#090909",
          border: "1px solid rgba(184,227,81,0.22)",
          borderRadius: 20,
          padding: "32px 28px",
          textAlign: "center",
        }}
      >
        <Image
          src="/club-gomez/logo-full.png"
          alt="Club Gómez"
          width={140}
          height={70}
          style={{ height: 56, width: "auto", margin: "0 auto 16px" }}
        />

        <h1 style={{ margin: "0 0 10px", fontSize: "1.4rem" }}>
          {ok
            ? corto
              ? `¡Gracias, ${corto}!`
              : "¡Gracias por tu compra!"
            : error
              ? "Pago pendiente o fallido"
              : "Confirmando…"}
        </h1>

        {ok && clavesCount > 0 ? (
          <p style={{ color: "#B8E351", fontWeight: 700, margin: "0 0 14px" }}>
            {clavesCount === 1
              ? "1 oportunidad asignada"
              : `${clavesCount} oportunidades asignadas`}
          </p>
        ) : null}

        {ok ? (
          <div
            style={{
              margin: "0 0 8px",
              color: "rgba(255,255,255,0.72)",
              lineHeight: 1.55,
              fontSize: 15,
              display: "grid",
              gap: 10,
            }}
          >
            <p style={{ margin: 0 }}>Gracias por tu compra.</p>
            <p style={{ margin: 0 }}>
              {`Tus números llegaron a `}
              <span style={{ color: "#B8E351", wordBreak: "break-all" }}>
                {email || "tu correo"}
              </span>
              .
            </p>
            <p style={{ margin: 0 }}>
              También puedes consultar tus claves al final de la página del
              sorteo.
            </p>
            <p style={{ margin: 0 }}>
              Si tienes alguna duda, escríbenos por WhatsApp.
            </p>
          </div>
        ) : (
          <p
            style={{
              margin: "0 0 18px",
              color: "rgba(255,255,255,0.65)",
              lineHeight: 1.5,
            }}
          >
            {mensajeError}
          </p>
        )}

        {orderId ? (
          <p
            style={{
              fontSize: 12,
              color: "rgba(255,255,255,0.35)",
              marginTop: 8,
            }}
          >
            Ref: {orderId}
            {txStatus ? ` · ${txStatus}` : ""}
          </p>
        ) : null}

        <div style={{ display: "grid", gap: 10, marginTop: 22 }}>
          {ok ? (
            <>
              <Link
                href="/"
                style={{
                  display: "block",
                  padding: "14px 18px",
                  borderRadius: 12,
                  background: "linear-gradient(135deg, #d4f06a, #b8e351)",
                  color: "#050607",
                  fontWeight: 700,
                  textDecoration: "none",
                }}
              >
                Volver al inicio
              </Link>
              <a
                href={WA_SOPORTE}
                target="_blank"
                rel="noopener noreferrer"
                style={{
                  display: "block",
                  padding: "12px 18px",
                  borderRadius: 12,
                  border: "1px solid rgba(184,227,81,0.35)",
                  color: "#B8E351",
                  fontWeight: 600,
                  textDecoration: "none",
                  fontSize: 14,
                }}
              >
                Escribir por WhatsApp
              </a>
            </>
          ) : (
            <Link
              href="/"
              style={{
                display: "block",
                padding: "14px 18px",
                borderRadius: 12,
                background: "linear-gradient(135deg, #d4f06a, #b8e351)",
                color: "#050607",
                fontWeight: 700,
                textDecoration: "none",
              }}
            >
              Volver al inicio
            </Link>
          )}
        </div>
      </div>
    </main>
  );
}

function ResultadoPagoInner() {
  const searchParams = useSearchParams();
  const orderId = searchParams.get("bold-order-id") || "";
  const txStatus = searchParams.get("bold-tx-status") || "";
  const esVistaPrevia = searchParams.get("vista") === "1";

  const demoNombre = searchParams.get("nombre") || "Daniel Gómez";
  const demoEmail =
    searchParams.get("email") || "danielgomez1996d@gmail.com";

  const [estado, setEstado] = useState(() => {
    if (esVistaPrevia) return "ok";
    return orderId ? "loading" : "error";
  });
  const [mensajeError, setMensajeError] = useState(() =>
    orderId || esVistaPrevia
      ? "Confirmando tu pago con Bold…"
      : "No llegó el identificador del pago."
  );
  const [clavesCount, setClavesCount] = useState(() =>
    esVistaPrevia ? 3 : 0
  );
  const [nombre, setNombre] = useState(() => (esVistaPrevia ? demoNombre : ""));
  const [email, setEmail] = useState(() => (esVistaPrevia ? demoEmail : ""));

  const vistaProps = useMemo(
    () => ({
      estado,
      nombre,
      email,
      orderId: esVistaPrevia
        ? orderId || "cg_ejemplo_vista_previa"
        : orderId,
      txStatus: esVistaPrevia ? txStatus || "approved" : txStatus,
      clavesCount,
      mensajeError,
    }),
    [estado, nombre, email, orderId, txStatus, clavesCount, mensajeError]
  );

  useEffect(() => {
    if (esVistaPrevia || !orderId) return;

    let cancelled = false;
    let attempts = 0;
    let timer = null;

    async function confirmar() {
      attempts += 1;
      try {
        const res = await fetch("/api/bold/confirmar", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ orderId, txStatus }),
        });
        const data = await res.json().catch(() => ({}));

        if (cancelled) return;

        if (data.ok) {
          setEstado("ok");
          setClavesCount(data.clavesCount || 0);
          setNombre(data.nombre || "");
          setEmail(data.email || "");
          trackPurchase(
            {
              id: data.planId || "esencial",
              nombre: data.planNombre || "Membresía Club Gómez",
              precio: Number(data.value) || 0,
            },
            {
              orderId,
              user: {
                email: data.email,
                telefono: data.telefono,
                nombre: data.nombre,
                ciudad: data.ciudad,
                fecha_nacimiento: data.fecha_nacimiento,
              },
            }
          );
          return;
        }

        if (data.pending && attempts < 6) {
          setMensajeError("Bold aún procesa el pago… reintentando.");
          timer = window.setTimeout(confirmar, 2500);
          return;
        }

        setEstado("error");
        setMensajeError(data.error || "No se pudo confirmar el pago.");
      } catch {
        if (cancelled) return;
        if (attempts < 4) {
          timer = window.setTimeout(confirmar, 2500);
          return;
        }
        setEstado("error");
        setMensajeError("Error de conexión al confirmar el pago.");
      }
    }

    confirmar();
    return () => {
      cancelled = true;
      if (timer) window.clearTimeout(timer);
    };
  }, [orderId, txStatus, esVistaPrevia]);

  return <TarjetaResultado {...vistaProps} />;
}

export default function PagoResultadoPage() {
  return (
    <Suspense
      fallback={
        <main
          style={{
            minHeight: "100vh",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            background: "#050607",
            color: "rgba(255,255,255,0.5)",
          }}
        >
          Cargando…
        </main>
      }
    >
      <ResultadoPagoInner />
    </Suspense>
  );
}
