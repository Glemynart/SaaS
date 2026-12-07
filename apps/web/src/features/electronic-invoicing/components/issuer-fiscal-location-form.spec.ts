import { canSaveIssuerFiscalLocation } from './issuer-fiscal-location-form';

const validForm = {
  hasIdentity: true,
  isAdmin: true,
  hasLocationData: true,
  isFetching: false,
  isError: false,
  municipalitiesLoading: false,
  municipalitiesError: false,
  direccion: 'Calle de prueba 123',
  municipioId: 'municipio-a',
  motivo: 'Actualización del domicilio fiscal',
  updatePending: false,
};

describe('issuer fiscal location form', () => {
  it('allows an administrator to save a complete and current location', () => {
    expect(canSaveIssuerFiscalLocation(validForm)).toBe(true);
  });

  it('blocks saving when the server revalidation failed despite cached location data', () => {
    expect(canSaveIssuerFiscalLocation({ ...validForm, isError: true })).toBe(false);
  });

  it('does not expose an editable form to non-administrators', () => {
    expect(canSaveIssuerFiscalLocation({ ...validForm, isAdmin: false })).toBe(false);
  });
});
