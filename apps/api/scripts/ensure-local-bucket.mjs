// Creates the redesign's bucket in the local file store if it is missing.
// It lives in apps/api because that is where the S3 client is installed:
//   pnpm --filter @openconferences/api exec node scripts/ensure-local-bucket.mjs
import { CreateBucketCommand, HeadBucketCommand, S3Client } from '@aws-sdk/client-s3';

const endpoint = process.env.S3_ENDPOINT ?? 'http://127.0.0.1:9000';
const bucket = process.env.S3_BUCKET ?? 'openconferences-redesign';

if (!/^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?\/?$/.test(endpoint)) {
  console.error(`Refusing to create a bucket at ${endpoint}: it is not a local file store.`);
  process.exit(1);
}

const client = new S3Client({
  endpoint,
  region: process.env.S3_REGION ?? 'us-east-1',
  forcePathStyle: true,
  credentials: {
    accessKeyId: process.env.S3_ACCESS_KEY ?? 'minioadmin',
    secretAccessKey: process.env.S3_SECRET_KEY ?? 'minioadmin',
  },
});

try {
  await client.send(new HeadBucketCommand({ Bucket: bucket }));
  console.log(`Bucket "${bucket}" is there.`);
} catch (error) {
  if (error?.$metadata?.httpStatusCode !== 404) {
    console.error(`The file store at ${endpoint} did not answer. Is MinIO running?`);
    process.exit(1);
  }
  await client.send(new CreateBucketCommand({ Bucket: bucket }));
  console.log(`Bucket "${bucket}" created.`);
}
