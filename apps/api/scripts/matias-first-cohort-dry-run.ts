import { createMatiasFirstCohortDryRunReport } from './matias-first-cohort-v1';

if (process.argv.length > 2) {
  throw new Error(
    'This dry-run accepts no arguments and cannot send requests.',
  );
}

process.stdout.write(
  `${JSON.stringify(createMatiasFirstCohortDryRunReport(), null, 2)}\n`,
);
