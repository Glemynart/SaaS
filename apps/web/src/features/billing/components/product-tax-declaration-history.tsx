import type { ProductTaxDeclaration } from '../services/product-tax-declarations-api';

function formatCreatedAtUtc(createdAt: string): {
  dateTime: string | undefined;
  label: string;
} {
  const date = new Date(createdAt);
  if (Number.isNaN(date.getTime())) {
    return { dateTime: undefined, label: 'fecha no disponible' };
  }

  const iso = date.toISOString();
  return {
    dateTime: iso,
    label: `${iso.slice(0, 19).replace('T', ' ')} UTC`,
  };
}

export function ProductTaxDeclarationHistory({
  declarations,
}: {
  declarations: readonly ProductTaxDeclaration[];
}) {
  if (declarations.length === 0) {
    return (
      <p className="text-sm text-muted-foreground">
        No hay propuestas registradas para este producto.
      </p>
    );
  }

  return (
    <ol className="space-y-2" aria-label="Historial de versiones">
      {declarations.map((declaration) => (
        <li key={declaration.id} className="rounded-md bg-muted/40 px-3 py-2 text-sm">
          <p>
            Versión {declaration.version} · Pendiente de revisión ·{' '}
            <time dateTime={formatCreatedAtUtc(declaration.createdAt).dateTime}>
              Registrada: {formatCreatedAtUtc(declaration.createdAt).label}
            </time>
          </p>
          <p className="mt-1 text-xs text-muted-foreground">
            Vigencia declarada: desde {declaration.declaredEffectiveFrom ?? 'no indicada'} · hasta{' '}
            {declaration.declaredEffectiveTo ?? 'no indicada'}
          </p>
          <ul className="mt-1 list-disc pl-5 text-xs text-muted-foreground">
            {declaration.components.map((component) => (
              <li key={`${declaration.id}-${component.position}`}>
                <span>
                  {component.componentKind}: {component.referenceSystem} {component.referenceCode}
                  {' — '}
                  {component.referenceLabelSnapshot}
                  {component.declaredRate !== null &&
                    ` · tarifa declarada ${component.declaredRate}%`}
                </span>
                <p>
                  Fuente declarada: {component.sourceLabel}
                  {component.sourceVersion !== null &&
                    ` · Versión de fuente: ${component.sourceVersion}`}
                </p>
                {component.sourceReference !== null && (
                  <p className="break-all">Referencia documental: {component.sourceReference}</p>
                )}
              </li>
            ))}
          </ul>
        </li>
      ))}
    </ol>
  );
}
