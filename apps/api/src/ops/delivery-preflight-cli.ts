import {
  createR2PreflightSender,
  DeliveryPreflightError,
  resolveR2PreflightCredentials,
  resolveSmtpPreflightCredentials,
  verifyR2WriteAccess,
  verifySmtpAccess,
} from './delivery-preflight';

export type DeliveryPreflightArguments = {
  r2Write: boolean;
  confirmedBucket?: string;
  smtpVerify: boolean;
  smtpConnectionConfirmed: boolean;
};

type Output = Pick<Console, 'log' | 'error'>;

const USAGE = `Safe delivery preflight (does not send email or access tenant data)

R2 writes one random 32-byte object and attempts to delete it. Both flags are required:
  node apps/api/dist/src/ops/delivery-preflight-cli.js --r2-write --confirm-r2-bucket=REPLACE_WITH_EXACT_PRIVATE_STAGING_BUCKET

SMTP makes one TLS-protected connection/authentication attempt and sends no email:
  node apps/api/dist/src/ops/delivery-preflight-cli.js --smtp-verify --confirm-smtp-connect

No provider call is made without an explicit operation flag. Credentials may use
their matching *_FILE variables; values are not printed or copied into process.env.`;

export async function runDeliveryPreflight(
  values: string[] = process.argv.slice(2),
  output: Output = console,
): Promise<number> {
  let args: DeliveryPreflightArguments;
  try {
    args = parseArguments(values);
  } catch (error) {
    if (error instanceof Error && isArgumentError(error.message)) {
      output.log(USAGE);
    } else {
      output.error('Preflight failed: PREFLIGHT_FAILED_UNEXPECTED');
    }
    return 2;
  }

  if (!args.r2Write && !args.smtpVerify) {
    output.log(USAGE);
    return 2;
  }

  let failed = false;
  if (args.r2Write) {
    let close: (() => void) | undefined;
    try {
      const credentials = resolveR2PreflightCredentials();
      const r2 = createR2PreflightSender(credentials);
      close = r2.close;
      const result = await verifyR2WriteAccess(
        process.env,
        args.confirmedBucket,
        r2.send,
        credentials,
      );
      output.log(`R2 round-trip, SHA-256 and cleanup: PASS (${result.sha256})`);
    } catch (error) {
      failed = true;
      reportFailure(error, output);
    } finally {
      close?.();
    }
  }

  if (args.smtpVerify) {
    if (!args.smtpConnectionConfirmed) {
      failed = true;
      output.error(
        'SMTP verify skipped: add --confirm-smtp-connect to authorize one connection/authentication attempt.',
      );
    } else {
      try {
        const credentials = resolveSmtpPreflightCredentials();
        await verifySmtpAccess(process.env, undefined, credentials);
        output.log(
          'SMTP TLS connection and authentication: PASS (no email sent)',
        );
      } catch (error) {
        failed = true;
        reportFailure(error, output);
      }
    }
  }

  return failed ? 1 : 0;
}

export function parseArguments(values: string[]): DeliveryPreflightArguments {
  const result: DeliveryPreflightArguments = {
    r2Write: false,
    smtpVerify: false,
    smtpConnectionConfirmed: false,
  };

  for (const value of values) {
    if (value === '--r2-write') result.r2Write = true;
    else if (value === '--smtp-verify') result.smtpVerify = true;
    else if (value === '--confirm-smtp-connect') {
      result.smtpConnectionConfirmed = true;
    } else if (value.startsWith('--confirm-r2-bucket=')) {
      result.confirmedBucket = value.slice('--confirm-r2-bucket='.length);
    } else {
      throw new Error('INVALID_ARGUMENTS');
    }
  }

  if (result.r2Write && !result.confirmedBucket) {
    throw new Error('R2_BUCKET_CONFIRMATION_REQUIRED');
  }
  if (!result.r2Write && result.confirmedBucket) {
    throw new Error('R2_FLAG_REQUIRED');
  }
  if (result.r2Write && result.smtpVerify) {
    throw new Error('PREFLIGHTS_MUST_RUN_SEPARATELY');
  }
  return result;
}

function isArgumentError(message: string): boolean {
  return (
    message === 'INVALID_ARGUMENTS' ||
    message === 'R2_BUCKET_CONFIRMATION_REQUIRED' ||
    message === 'R2_FLAG_REQUIRED' ||
    message === 'PREFLIGHTS_MUST_RUN_SEPARATELY'
  );
}

function reportFailure(error: unknown, output: Output): void {
  if (error instanceof DeliveryPreflightError) {
    output.error(`Preflight failed: ${error.code}`);
    if (error.cleanupKey) {
      output.error(
        `Manual cleanup may be required for the synthetic object key: ${error.cleanupKey}`,
      );
    }
    return;
  }
  output.error('Preflight failed: PREFLIGHT_FAILED_UNEXPECTED');
}

if (require.main === module) {
  void runDeliveryPreflight().then((exitCode) => {
    process.exitCode = exitCode;
  });
}
