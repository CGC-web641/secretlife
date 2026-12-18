import { FakeClock, SystemClock } from "@/server/adapters/clock";
import { MemoryStorageAdapter } from "@/server/adapters/storage/memory";
import { R2StorageAdapter } from "@/server/adapters/storage/r2";
import { describeStorageContract } from "@/tests/contracts/storage.contract";

describeStorageContract("memory", async () => new MemoryStorageAdapter(new FakeClock()));

// Real R2 runs only where a test bucket's credentials are provided (a CI job with secrets).
const r2 = {
  accountId: process.env.R2_TEST_ACCOUNT_ID ?? "",
  accessKeyId: process.env.R2_TEST_ACCESS_KEY_ID ?? "",
  secretAccessKey: process.env.R2_TEST_SECRET_ACCESS_KEY ?? "",
  bucket: process.env.R2_TEST_BUCKET ?? "",
};
const hasR2 = Object.values(r2).every((value) => value !== "");

describeStorageContract(
  "r2",
  async () =>
    new R2StorageAdapter(
      { ...r2, buckets: { private: r2.bucket, public: r2.bucket } },
      new SystemClock(),
    ),
  { skip: !hasR2 },
);
