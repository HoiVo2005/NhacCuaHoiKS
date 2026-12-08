/**
 * Kiểm chứng cấu hình PHÁT HÀNH (deploy): npx tsx scripts/verify-deploy.ts
 *
 * Kiểm tra cấu hình deploy Vercel và luồng migrate production để tránh lỗi advisory lock của Neon.
 */
import { readFileSync } from "node:fs";
import path from "node:path";

import { resolveStorageDriver } from "../src/lib/storage";
import { storageUploadErrorMessage } from "../src/lib/storage/upload-error";

const results: string[] = [];

function check(label: string, passed: boolean, detail = ""): void {
  results.push(`${passed ? "PASS" : "FAIL"} | ${label}${detail ? ` | chi tiet: ${detail}` : ""}`);
}

const read = (file: string) => readFileSync(path.join(process.cwd(), file), "utf8");

const dockerfile = read("Dockerfile");
const startScript = read("scripts/docker-start.cjs");
const unlockScript = read("scripts/unlock-migrations.cjs");
const prismaConfig = read("prisma.config.ts");
const vercelJson = read("vercel.json");
const writeEnvScript = read("scripts/write-env.cjs");
const readme = read("README.md");
const uploadRoute = read("src/app/api/upload/route.ts");
const storageUploadErrors = read("src/lib/storage/upload-error.ts");

check(
  "Dockerfile khoi dong qua `scripts/docker-start.cjs` (khong nhoi shell dai vao CMD)",
  dockerfile.includes('CMD ["node", "scripts/docker-start.cjs"]') &&
    dockerfile.includes("COPY --from=builder /app/scripts/docker-start.cjs ./scripts/docker-start.cjs") &&
    dockerfile.includes(
      "COPY --from=builder /app/scripts/unlock-migrations.cjs ./scripts/unlock-migrations.cjs",
    ),
);

check(
  "Migrate di duong TRUC TIEP: uu tien DIRECT_URL, neu thieu thi bo '-pooler' khoi DATABASE_URL",
  startScript.includes("function migrateUrl()") &&
    startScript.includes('replace("-pooler", "")') &&
    startScript.includes("process.env.DIRECT_URL") &&
    startScript.includes("process.env.DATABASE_URL"),
);

check(
  "Go advisory lock con treo TRUOC khi migrate (nguyen nhan P1002 sau khi container bi kill)",
  startScript.includes("unlock-migrations.cjs") &&
    unlockScript.includes("pg_terminate_backend(pid)") &&
    unlockScript.includes("locktype = 'advisory'") &&
    /* Không được chặn khởi động nếu không gỡ được lock */
    unlockScript.includes("[unlock] Bo qua (khong go duoc lock)"),
);

check(
  "Migrate THU LAI nhieu lan (2 deploy chay song song tranh lock -> khong con that bai)",
  startScript.includes("MAX_ATTEMPTS = 4") && startScript.includes("RETRY_DELAY_MS = 5000"),
);

check(
  "Migrate loi KHONG lam chet container: van chay web + ghi canh bao ro rang",
  startScript.includes("runMigrations(url);") &&
    startScript.includes("startServer();") &&
    startScript.includes("CANH BAO: migrate khong thanh cong"),
);

check(
  "Chuyen tiep tin hieu dung (SIGTERM/SIGINT) cho Next.js de docker tat em",
  startScript.includes('"SIGTERM"') &&
    startScript.includes('"SIGINT"') &&
    startScript.includes("child.kill(signal)"),
);

check(
  "prisma.config.ts uu tien DIRECT_URL cho CLI (migrate/studio) - khong bao gio qua pooler",
  prismaConfig.includes("process.env.DIRECT_URL") &&
    prismaConfig.includes("process.env.DATABASE_URL"),
);

check(
  "Vercel build chay prisma generate + migrate deploy truoc next build",
  vercelJson.includes('"framework": "nextjs"') &&
    vercelJson.includes("prisma generate && prisma migrate deploy && next build"),
);

check(
  "Tai lieu (README + `npm run env:write`) noi ro DIRECT_URL va loi P1002",
  writeEnvScript.includes("DIRECT_URL") &&
    writeEnvScript.includes("DATABASE_URL") &&
    readme.includes("DIRECT_URL") &&
    readme.includes("P1002"),
);

check(
  "Health endpoint hien commit deploy tu bien he thong Vercel",
  read("src/app/api/health/route.ts").includes("VERCEL_GIT_COMMIT_SHA"),
);

check(
  "Upload tra loi ro khi thieu cau hinh S3",
  storageUploadErrorMessage(new Error("Thiếu cấu hình S3"), "s3").includes("S3_BUCKET"),
);
check(
  "Upload huong dan sua quyen S3 va khong lo secret",
  !storageUploadErrorMessage(
    Object.assign(new Error("secret-value"), { name: "AccessDenied" }),
    "s3",
  ).includes("secret-value") &&
    storageUploadErrorMessage(
      Object.assign(new Error("secret-value"), { name: "AccessDenied" }),
      "s3",
    ).includes("PutObject"),
);
check(
  "Upload chi ro bucket khi S3 khong tim thay",
  storageUploadErrorMessage(
    Object.assign(new Error("upload failed"), { name: "NoSuchBucket" }),
    "s3",
  ).includes("S3_BUCKET"),
);
check(
  "Vercel khong am tham dung local storage khi STORAGE_DRIVER thieu/sai",
  (() => {
    try {
      resolveStorageDriver(undefined, true);
      return false;
    } catch (error) {
      return error instanceof Error && error.message.includes("STORAGE_DRIVER=s3");
    }
  })(),
);
check(
  "Vercel chap nhan STORAGE_DRIVER co dau nhay bao quanh gia tri",
  resolveStorageDriver('"s3"', true) === "s3",
);
check(
  "ENOENT huong dan kiem tra storage driver va environment Vercel",
  storageUploadErrorMessage(Object.assign(new Error("missing"), { code: "ENOENT" }), "local")
    .includes("Production/Preview"),
);
check(
  "API upload dung thong bao loi storage da phan loai",
  uploadRoute.includes("storageUploadErrorMessage(error, driver)") &&
    storageUploadErrors.includes("AuthorizationHeaderMalformed"),
);

const failed = results.filter((line) => line.startsWith("FAIL"));
console.log(results.join("\n"));
console.log(`\nTONG KET: ${results.length - failed.length} PASS / ${failed.length} FAIL`);
process.exitCode = failed.length === 0 ? 0 : 1;
