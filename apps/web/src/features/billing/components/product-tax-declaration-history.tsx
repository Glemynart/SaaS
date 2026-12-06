import type { ProductTaxDeclaration } from '../services/product-tax-declarations-api';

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
            {new Date(declaration.createdAt).toLocaleDateString()}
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
