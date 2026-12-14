import { parseArguments, runDeliveryPreflight } from './delivery-preflight-cli';

describe('delivery preflight CLI', () => {
  it('prints usage and exits without provider operations when no action is selected', async () => {
    const output = { log: jest.fn(), error: jest.fn() };

    await expect(runDeliveryPreflight([], output)).resolves.toBe(2);

    expect(output.log).toHaveBeenCalledWith(
      expect.stringContaining(
        'No provider call is made without an explicit operation flag.',
      ),
    );
    expect(output.error).not.toHaveBeenCalled();
  });

  it('requires exact bucket confirmation for an R2 write', () => {
    expect(() => parseArguments(['--r2-write'])).toThrow(
      'R2_BUCKET_CONFIRMATION_REQUIRED',
    );
    expect(
      parseArguments([
        '--r2-write',
        '--confirm-r2-bucket=synthetic-private-bucket',
      ]),
    ).toMatchObject({
      r2Write: true,
      confirmedBucket: 'synthetic-private-bucket',
    });
  });

  it('requires explicit connection confirmation for SMTP', () => {
    expect(parseArguments(['--smtp-verify']).smtpConnectionConfirmed).toBe(
      false,
    );
    expect(
      parseArguments(['--smtp-verify', '--confirm-smtp-connect'])
        .smtpConnectionConfirmed,
    ).toBe(true);
  });

  it('requires R2 and SMTP preflights to run as separate isolated operations', () => {
    expect(() =>
      parseArguments([
        '--r2-write',
        '--confirm-r2-bucket=synthetic-private-bucket',
        '--smtp-verify',
      ]),
    ).toThrow('PREFLIGHTS_MUST_RUN_SEPARATELY');
  });
});
