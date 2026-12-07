/**
 * 联通考试助手 · 解锁页用的解密逻辑
 * 和 site/share/build.js 用同一套参数：PBKDF2-SHA256(60 万次) → AES-256-GCM
 * 答案不上传，全部在浏览器里算。
 */

const encoder = new TextEncoder();

/** 归一化：忽略空格、全角空格、常见中英文标点，大小写不敏感 */
export function normalizeAnswer(value) {
  return String(value)
    .toLowerCase()
    .replace(/[\s\u3000]+/g, '')
    .replace(/[，。、；：！？,.;:!?'"“”‘’（）()【】\[\]<>《》\-—_~～]/g, '');
}

function base64ToBytes(b64) {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

function bytesToHex(bytes) {
  let hex = '';
  for (const b of bytes) hex += b.toString(16).padStart(2, '0');
  return hex;
}

export async function sha256Hex(bytes) {
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return bytesToHex(new Uint8Array(digest));
}

async function deriveKey(answer, saltB64, iterations) {
  const baseKey = await crypto.subtle.importKey('raw', encoder.encode(normalizeAnswer(answer)), 'PBKDF2', false, [
    'deriveKey',
  ]);
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt: base64ToBytes(saltB64), iterations, hash: 'SHA-256' },
    baseKey,
    { name: 'AES-GCM', length: 256 },
    false,
    ['decrypt']
  );
}

/**
 * @returns {Promise<Array<{name:string,mime:string,size:number,sha256:string,bytes:Uint8Array,ok:boolean}>>}
 */
export async function decryptBundle(bundle, answer, onProgress) {
  const key = await deriveKey(answer, bundle.salt, bundle.iter);
  const result = [];
  for (const file of bundle.files) {
    const plain = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: base64ToBytes(file.iv), tagLength: 128 },
      key,
      base64ToBytes(file.ct)
    );
    const bytes = new Uint8Array(plain);
    const ok = (await sha256Hex(bytes)) === file.sha256;
    result.push({ ...file, bytes, ok });
    if (onProgress) onProgress(result.length, bundle.files.length, file.name);
  }
  return result;
}
