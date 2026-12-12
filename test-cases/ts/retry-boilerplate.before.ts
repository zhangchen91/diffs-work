async function refreshToken() {
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      return await auth.refresh({ clientId: CLIENT_ID });
    } catch (e) {
      await sleep(2 ** attempt * 100);
    }
  }
  throw new Error('refresh failed');
}

export async function upload(file: Blob) {
  await refreshToken();
  return s3.putObject({ Bucket: BUCKET, Key: keyFor(file), Body: file });
}
