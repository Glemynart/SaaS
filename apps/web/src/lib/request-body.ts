import type { NextRequest } from 'next/server';

export class InvalidJsonBodyError extends Error {
  constructor() {
    super('Invalid JSON request body');
    this.name = 'InvalidJsonBodyError';
  }
}

export async function serializeJsonBody(request: NextRequest): Promise<string> {
  try {
    const body: unknown = await request.json();
    return JSON.stringify(body) as string;
  } catch {
    throw new InvalidJsonBodyError();
  }
}
