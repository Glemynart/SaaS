export interface User {
  id: string;
  email: string;
  role: 'ADMIN' | 'OPERADOR' | 'VIEWER';
}

export * from './employee';
export * from './colombia-dane-departments';
export * from './fiscal-unit-candidate';
export * from './electronic-invoice-payment-terms';
export * from './electronic-invoice-preflight';
export * from './electronic-invoice-preparation-draft';
