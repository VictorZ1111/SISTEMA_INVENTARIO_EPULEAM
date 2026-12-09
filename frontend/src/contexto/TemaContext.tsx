import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { TemaContext, type TemaAplicacion } from "./temaContexto";

const CLAVE_STORAGE_TEMA = "epuleam_tema";

function leerTemaInicial(): TemaAplicacion {
  if (typeof window === "undefined") return "claro";
  try {
    const guardado = window.localStorage.getItem(CLAVE_STORAGE_TEMA);
    if (guardado === "oscuro" || guardado === "claro") return guardado;
    if (window.matchMedia?.("(prefers-color-scheme: dark)").matches) {
      return "oscuro";
    }
  } catch {
    // Ignorar fallos de almacenamiento (navegación privada o restricciones)
  }
  return "claro";
}

function aplicarTemaEnDocumento(tema: TemaAplicacion) {
  if (typeof document === "undefined") return;
  const esOscuro = tema === "oscuro";
  document.documentElement.dataset.tema = tema;
  document.documentElement.style.colorScheme = esOscuro ? "dark" : "light";
  const metaTema = document.querySelector('meta[name="theme-color"]');
  if (metaTema) {
    metaTema.setAttribute("content", esOscuro ? "#071121" : "#fafafa");
  }
}

export function TemaProvider({ children }: { children: ReactNode }) {
  const [tema, setTema] = useState<TemaAplicacion>(leerTemaInicial);

  useEffect(() => {
    aplicarTemaEnDocumento(tema);
    try {
      window.localStorage.setItem(CLAVE_STORAGE_TEMA, tema);
    } catch {
      // Ignorar si localStorage no está disponible
    }
  }, [tema]);

  const establecerTema = useCallback((nuevoTema: TemaAplicacion) => {
    setTema(nuevoTema);
  }, []);

  const alternarTema = useCallback(() => {
    setTema((actual) => (actual === "oscuro" ? "claro" : "oscuro"));
  }, []);

  const valor = useMemo(
    () => ({
      tema,
      esOscuro: tema === "oscuro",
      alternarTema,
      establecerTema,
    }),
    [tema, alternarTema, establecerTema],
  );

  return <TemaContext.Provider value={valor}>{children}</TemaContext.Provider>;
}
