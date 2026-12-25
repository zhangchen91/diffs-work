export async function upload(file: Blob) {
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      return await s3.putObject({ Bucket: BUCKET, Key: keyFor(file), Body: file });
    } catch (e) {
      await sleep(2 ** attempt * 100);
    }
  }
  throw new Error('upload failed');
}
