import { Moon, Sun } from "lucide-react";
import { useTema } from "../contexto/temaContexto";

interface BotonTemaProps {
  className?: string;
  mostrarTexto?: boolean;
}

function BotonTema({ className = "", mostrarTexto = false }: BotonTemaProps) {
  const { esOscuro, alternarTema } = useTema();
  const etiqueta = esOscuro ? "Cambiar a modo claro" : "Cambiar a modo oscuro";

  return (
    <button
      type="button"
      className={`boton-tema ${className}`.trim()}
      onClick={alternarTema}
      title={etiqueta}
      aria-label={etiqueta}
      aria-pressed={esOscuro}
    >
      {esOscuro ? <Sun size={18} aria-hidden="true" /> : <Moon size={18} aria-hidden="true" />}
      {mostrarTexto && (
        <span>{esOscuro ? "Modo claro" : "Modo oscuro"}</span>
      )}
    </button>
  );
}

export default BotonTema;
