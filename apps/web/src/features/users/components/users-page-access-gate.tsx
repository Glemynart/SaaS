import type { ReactNode } from 'react';
import { AlertTriangle, ShieldAlert } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';

type UsersPageAccessGateProps = {
  isLoading: boolean;
  isError: boolean;
  isAdmin: boolean;
  onRetry: () => void;
  children: ReactNode;
};

export function UsersPageAccessGate({
  isLoading,
  isError,
  isAdmin,
  onRetry,
  children,
}: UsersPageAccessGateProps) {
  if (isLoading) {
    return (
      <div
        role="status"
        className="rounded-xl border border-border bg-surface p-6 text-sm text-muted-foreground"
      >
        Verificando permisos…
      </div>
    );
  }

  if (isError) {
    return (
      <EmptyState
        icon={AlertTriangle}
        title="No pudimos verificar tu acceso."
        description="Revisa tu conexión e inténtalo nuevamente."
        action={
          <Button variant="outline" size="sm" onClick={onRetry}>
            Reintentar
          </Button>
        }
      />
    );
  }

  if (!isAdmin) {
    return (
      <EmptyState
        icon={ShieldAlert}
        title="No tienes permiso para administrar usuarios."
        description="Solicita a un administrador de la empresa que gestione estas cuentas."
      />
    );
  }

  return children;
}
