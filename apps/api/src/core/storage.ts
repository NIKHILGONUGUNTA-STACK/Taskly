import fs from "fs";
import path from "path";
import crypto from "crypto";
import { env } from "../config/env.js";

export interface StorageProvider {
  save(buffer: Buffer, originalName: string): Promise<string>;
  getPath(storageKey: string): string;
  remove(storageKey: string): Promise<void>;
}

const uploadRoot = path.resolve(env.UPLOAD_DIR);

class LocalStorageProvider implements StorageProvider {
  constructor() {
    if (!fs.existsSync(uploadRoot)) {
      fs.mkdirSync(uploadRoot, { recursive: true });
    }
  }

  async save(buffer: Buffer, originalName: string): Promise<string> {
    const ext = path.extname(originalName).replace(/[^a-zA-Z0-9.]/g, "").slice(0, 12);
    const key = `${Date.now()}-${crypto.randomUUID()}${ext}`;
    await fs.promises.writeFile(path.join(uploadRoot, key), buffer);
    return key;
  }

  getPath(storageKey: string): string {
    const safeKey = path.basename(storageKey);
    return path.join(uploadRoot, safeKey);
  }

  async remove(storageKey: string): Promise<void> {
    const filePath = this.getPath(storageKey);
    if (fs.existsSync(filePath)) {
      await fs.promises.unlink(filePath);
    }
  }
}

export const storageProvider: StorageProvider = new LocalStorageProvider();
