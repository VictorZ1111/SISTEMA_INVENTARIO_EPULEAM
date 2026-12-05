import { createContext } from "react";

type EjecutarConCargaApartado = <T>(operacion: () => Promise<T>) => Promise<T>;

export const CargaApartadoContext = createContext<EjecutarConCargaApartado>(
  (operacion) => operacion(),
);
