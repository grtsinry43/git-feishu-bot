import { createDecipheriv, createHash } from "node:crypto";

/**
 * Decrypt Feishu encrypted event callback.
 * Algorithm: AES-256-CBC, key = SHA256(encrypt_key), IV = first 16 bytes of ciphertext.
 */
export function decryptFeishuEvent(
  encrypt: string,
  encryptKey: string
): Record<string, any> {
  const key = createHash("sha256").update(encryptKey).digest();
  const cipherBuffer = Buffer.from(encrypt, "base64");

  const iv = cipherBuffer.subarray(0, 16);
  const cipherText = cipherBuffer.subarray(16);

  const decipher = createDecipheriv("aes-256-cbc", key, iv);
  let decrypted = decipher.update(cipherText, undefined, "utf8");
  decrypted += decipher.final("utf8");

  return JSON.parse(decrypted);
}
