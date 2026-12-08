'use client';

import { use } from 'react';
import { useMe } from '@/features/auth/hooks/use-auth';
import { getPrivateIdentityReadState } from '@/features/auth/private-identity-read-state';
import {
  ElectronicInvoicePreparationWorkspace,
  electronicInvoicePreparationWorkspaceKey,
} from '@/features/electronic-invoicing/components/electronic-invoice-preparation-workspace';

export default function ElectronicInvoicePreparationPage({
  params,
}: {
  params: Promise<{ invoiceId: string }>;
}) {
  const { invoiceId } = use(params);
  const meQuery = useMe();
  const user = meQuery.data?.user;
  const identityState = getPrivateIdentityReadState({
    isLoading: meQuery.isLoading || meQuery.isFetching,
    isError: meQuery.isError,
    userId: user?.id,
    tenantId: user?.tenantId,
  });
  const identity =
    user?.id && user.tenantId
      ? { userId: user.id, tenantId: user.tenantId, role: user.rol }
      : undefined;

  return (
    <ElectronicInvoicePreparationWorkspace
      key={electronicInvoicePreparationWorkspaceKey(invoiceId, identity)}
      invoiceId={invoiceId}
      user={user}
      identityState={identityState}
    />
  );
}
