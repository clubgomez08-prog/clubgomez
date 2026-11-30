"use client";

import { useEffect, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { scrollToId } from "./hooks";
import CtaButton from "./CtaButton";
import { irASuscribir } from "@/lib/club-gomez/flujo-suscripcion";
import { trackInitiateCheckoutThenGo } from "@/lib/club-gomez/meta-pixel";
import { getPlanById } from "@/lib/club-gomez/planes";

/** Solo Ver mis claves (PC y menú móvil). */
const NAV_SIMPLE = [
  { id: "ver-mis-claves", label: "Ver mis claves", href: "/#ver-mis-claves" },
];

export default function Header({
  planEconomicoId = null,
  sorteoSlug = "",
  cerrado = false,
}) {
  const pathname = usePathname();
  const [scrolled, setScrolled] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [isDesktop, setIsDesktop] = useState(false);
  const sinFiltro = pathname === "/navidad";

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 24);
    const onResize = () => setIsDesktop(window.innerWidth >= 768);
    onScroll();
    onResize();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onResize);
    return () => {
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onResize);
    };
  }, []);

  useEffect(() => {
    document.body.style.overflow = menuOpen ? "hidden" : "";
    return () => {
      document.body.style.overflow = "";
    };
  }, [menuOpen]);

  function goHomeSection(id) {
    setMenuOpen(false);
    if (document.getElementById(id)) {
      scrollToId(id);
      return;
    }
    window.location.assign(`/#${id}`);
  }

  function handleNav(item) {
    setMenuOpen(false);
    if (item.href.startsWith("/#")) {
      goHomeSection(item.id);
    }
  }

  function irACompraEconomica() {
    setMenuOpen(false);
    if (cerrado) {
      goHomeSection("membresias");
      return;
    }
    if (planEconomicoId) {
      const planMeta = getPlanById(planEconomicoId) || {
        id: planEconomicoId,
        nombre: "Plan",
        precio: 0,
      };
      trackInitiateCheckoutThenGo(planMeta, () => {
        irASuscribir({ planId: planEconomicoId, sorteoSlug });
      });
      return;
    }
    goHomeSection("membresias");
  }

  return (
    <>
      <header
        style={{
          position: "fixed",
          top: 0,
          left: 0,
          right: 0,
          zIndex: 100,
          padding: scrolled ? "8px 16px" : "10px 16px",
          transition: "padding 0.25s ease, background 0.25s ease",
          background: scrolled
            ? "rgba(5,6,7,0.42)"
            : "linear-gradient(180deg, rgba(5,6,7,0.45) 0%, rgba(5,6,7,0.12) 70%, transparent 100%)",
          backdropFilter: sinFiltro ? "none" : scrolled ? "blur(10px)" : "blur(6px)",
          borderBottom: "1px solid transparent",
        }}
      >
        <div
          style={{
            maxWidth: 1200,
            margin: "0 auto",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 12,
          }}
        >
          <Link
            href="/"
            onClick={() => setMenuOpen(false)}
            style={{
              background: "none",
              border: "none",
              padding: 0,
              cursor: "pointer",
              display: "flex",
              alignItems: "center",
            }}
            aria-label="Club Gómez — Inicio"
          >
            <Image
              src="/club-gomez/logo-header.png"
              alt="Club Gómez"
              width={220}
              height={80}
              style={{
                height: "clamp(40px, 5.2vw, 52px)",
                width: "auto",
                objectFit: "contain",
              }}
              priority
            />
          </Link>

          {isDesktop && (
            <nav style={{ display: "flex", alignItems: "center", gap: 4 }}>
              {NAV_SIMPLE.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleNav(item)}
                  style={{
                    background: "none",
                    border: "none",
                    color: "rgba(255,255,255,0.92)",
                    fontSize: 12,
                    fontWeight: 600,
                    padding: "6px 10px",
                    cursor: "pointer",
                    fontFamily: "Poppins, sans-serif",
                    borderRadius: 8,
                    textShadow: "0 1px 10px rgba(0,0,0,0.65)",
                  }}
                >
                  {item.label}
                </button>
              ))}
            </nav>
          )}

          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            {!isDesktop && (
              <button
                type="button"
                onClick={() => setMenuOpen(true)}
                aria-label="Abrir menú"
                style={{
                  width: 36,
                  height: 36,
                  borderRadius: 10,
                  border: "1px solid rgba(184,227,81,0.35)",
                  background: "rgba(9,9,9,0.8)",
                  color: "#B8E351",
                  fontSize: 20,
                  cursor: "pointer",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                ☰
              </button>
            )}
          </div>
        </div>
      </header>

      {menuOpen && (
        <div
          style={{
            position: "fixed",
            inset: 0,
            zIndex: 200,
            background: "rgba(0,0,0,0.7)",
          }}
          onClick={() => setMenuOpen(false)}
        >
          <aside
            className="cg-drawer-enter"
            onClick={(e) => e.stopPropagation()}
            style={{
              position: "absolute",
              top: 0,
              right: 0,
              width: "min(320px, 88vw)",
              height: "100%",
              background: "#090909",
              borderLeft: "1px solid rgba(184,227,81,0.2)",
              padding: "24px 20px",
              display: "flex",
              flexDirection: "column",
              gap: 8,
            }}
          >
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                marginBottom: 16,
              }}
            >
              <Image
                src="/club-gomez/logo-mark.jpg"
                alt="Club Gómez"
                width={56}
                height={56}
                style={{ borderRadius: 12, objectFit: "cover" }}
              />
              <button
                type="button"
                onClick={() => setMenuOpen(false)}
                style={{
                  background: "none",
                  border: "none",
                  color: "#B8E351",
                  fontSize: 28,
                  cursor: "pointer",
                }}
              >
                ×
              </button>
            </div>
            {NAV_SIMPLE.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => handleNav(item)}
                style={{
                  textAlign: "left",
                  background: "rgba(255,255,255,0.04)",
                  border: "1px solid rgba(255,255,255,0.08)",
                  borderRadius: 12,
                  padding: "14px 16px",
                  color: "#fff",
                  fontWeight: 700,
                  fontSize: 15,
                  cursor: "pointer",
                  fontFamily: "Poppins, sans-serif",
                }}
              >
                {item.label}
              </button>
            ))}
            <div style={{ marginTop: "auto", display: "flex", flexDirection: "column", gap: 10 }}>
              <CtaButton onClick={irACompraEconomica} animate={false}>
                ¡Suscribirme!
              </CtaButton>
            </div>
          </aside>
        </div>
      )}
    </>
  );
}
