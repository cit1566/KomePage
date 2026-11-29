import {
  DIARY_IMAGE_BUCKET,
  DIARY_IMAGE_PREFIX,
  diaryImageExtension,
  getOwnedDiaryImagePath,
  validateDiaryImageFile,
} from "./diaryImageRules.ts";

interface UploadOptions {
  cacheControl: string;
  contentType: string;
  upsert: false;
}

interface StorageBucketClient {
  upload(
    path: string,
    file: File,
    options: UploadOptions,
  ): Promise<{ data: { path: string } | null; error: Error | null }>;

  remove(paths: string[]): Promise<{ error: Error | null }>;
}

export interface StorageClient {
  from(bucketId: string): StorageBucketClient;
}

export function createDiaryImageStorageClient(
  storage: StorageClient,

  createId: () => string = () => crypto.randomUUID(),
) {
  return {
    async upload(file: File, userId: string): Promise<{ path: string; reference: string }> {
      const validationError = validateDiaryImageFile(file);
      if (validationError) throw new Error(validationError);


      const extension = diaryImageExtension(file.type);
      if (!extension) throw new Error("지원하지 않는 이미지 형식입니다.");
      const path = `${userId}/${createId()}.${extension}`;
      const reference = `${DIARY_IMAGE_PREFIX}${path}`;
      if (getOwnedDiaryImagePath(reference, userId) !== path) throw new Error("이미지 저장 경로를 확인할 수 없습니다.");
      const bucket = storage.from(DIARY_IMAGE_BUCKET);
      const { data, error } = await bucket.upload(path, file, {
        cacheControl: "0",
        contentType: file.type,
        upsert: false,
      });
      if (error) throw error;
      if (data?.path !== path) throw new Error("이미지 저장 결과를 확인할 수 없습니다.");
      return { path, reference };
    },

    async removeIfOwned(imageUrl: string, userId: string): Promise<boolean> {
      const path = getOwnedDiaryImagePath(imageUrl, userId);
      if (!path) return false;
      const { error } = await storage.from(DIARY_IMAGE_BUCKET).remove([path]);
      if (error) throw error;
      return true;
    },
  };
}
