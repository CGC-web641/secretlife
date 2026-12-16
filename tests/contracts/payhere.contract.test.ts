import { FakeClock } from "@/server/adapters/clock";
import { FakePayHereClient } from "@/server/adapters/payhere/fake";
import { HttpPayHereClient } from "@/server/adapters/payhere/http";
import { describePayHereContract } from "@/tests/contracts/payhere.contract";
import { PayHereEmulator } from "@/tests/setup/payhere-emulator";

describePayHereContract("fake", async () => {
  const client = new FakePayHereClient();
  return { client, seed: (record) => client.addPayment(record), declineNextRefund: () => client.failNext("refund", "declined") };
});

describePayHereContract("http (local emulator)", async () => {
  const emulator = new PayHereEmulator();
  const client = new HttpPayHereClient({ mode: "sandbox", appId: "app-id", appSecret: "app-secret" }, new FakeClock(), emulator.fetch);
  return { client, seed: (record) => emulator.payments.push(record), declineNextRefund: () => { emulator.declineNextRefund = true; } };
});
