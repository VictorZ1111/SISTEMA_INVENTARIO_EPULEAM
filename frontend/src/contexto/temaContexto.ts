import { createContext, useContext } from "react";

export type TemaAplicacion = "claro" | "oscuro";

export interface TemaContextoValor {
  tema: TemaAplicacion;
  esOscuro: boolean;
  alternarTema: () => void;
  establecerTema: (nuevoTema: TemaAplicacion) => void;
}

export const TemaContext = createContext<TemaContextoValor | undefined>(undefined);

export function useTema() {
  const contexto = useContext(TemaContext);
  if (!contexto) {
    throw new Error("useTema debe usarse dentro de TemaProvider");
  }
  return contexto;
}
