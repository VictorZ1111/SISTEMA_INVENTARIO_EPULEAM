import UleamLoader from "./UleamLoader";

interface Props {
  pantallaCompleta?: boolean;
}

export default function CargaApartado({ pantallaCompleta = false }: Props) {
  return (
    <div
      className={pantallaCompleta
        ? "uleam-apartado-cargando uleam-apartado-cargando--pantalla-completa"
        : "uleam-apartado-cargando"}
    >
      <UleamLoader
        size={122}
        texto={pantallaCompleta ? "Cargando sesión..." : "Cargando apartado..."}
      />
    </div>
  );
}
