import AccionesNotificaciones from "./AccionesNotificaciones";

interface Props {
  titulo: string;
  descripcion?: string;
  etiqueta?: string;
  alActualizar?: () => Promise<void>;
}

function EncabezadoPagina({ titulo, descripcion, etiqueta, alActualizar }: Props) {
  return (
    <div className="encabezado-pagina">
      <div>
        <h1>{titulo}</h1>

        {descripcion && (
          <p>{descripcion}</p>
        )}
      </div>

      <div className="encabezado-acciones">
        {etiqueta && <span className="etiqueta-encabezado">{etiqueta}</span>}
        <AccionesNotificaciones alActualizar={alActualizar} />
      </div>
    </div>
  );
}

export default EncabezadoPagina;