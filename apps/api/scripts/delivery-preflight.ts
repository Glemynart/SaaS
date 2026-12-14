import { runDeliveryPreflight } from '../src/ops/delivery-preflight-cli';

void runDeliveryPreflight().then((exitCode) => {
  process.exitCode = exitCode;
});
