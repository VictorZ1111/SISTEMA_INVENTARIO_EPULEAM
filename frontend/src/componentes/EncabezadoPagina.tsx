import AccionesNotificaciones from "./AccionesNotificaciones";

interface Props {
  titulo: string;
  descripcion?: string;
  etiqueta?: string;
}

function EncabezadoPagina({ titulo, descripcion, etiqueta }: Props) {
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
        <AccionesNotificaciones />
      </div>
    </div>
  );
}

export default EncabezadoPagina;