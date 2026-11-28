import { NextRequest } from 'next/server';
import { InvalidJsonBodyError, serializeJsonBody } from './request-body';

describe('serializeJsonBody', () => {
  it('serializes valid JSON values for the backend proxy', async () => {
    const request = new NextRequest('http://localhost/api/example', {
      method: 'POST',
      body: JSON.stringify({ value: 'synthetic' }),
    });

    await expect(serializeJsonBody(request)).resolves.toBe('{"value":"synthetic"}');
  });

  it('classifies malformed JSON without including submitted content', async () => {
    const request = new NextRequest('http://localhost/api/example', {
      method: 'POST',
      body: '{not-json',
    });

    await expect(serializeJsonBody(request)).rejects.toBeInstanceOf(InvalidJsonBodyError);
    await expect(
      serializeJsonBody(
        new NextRequest('http://localhost/api/example', {
          method: 'POST',
          body: '{still-not-json',
        }),
      ),
    ).rejects.toThrow('Invalid JSON request body');
  });
});
