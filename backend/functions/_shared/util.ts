import { createHash } from 'node:crypto';

/** MD5 十六进制摘要，用于易支付（epay）类网关的签名。 */
export function md5Hex(s: string): string {
  return createHash('md5').update(s, 'utf8').digest('hex');
}

/**
 * 易支付（epay）类网关的 MD5 签名。
 * 规则：把除 sign / sign_type 外的非空参数按 key 字典序排列，
 * 拼成 `k1=v1&k2=v2...`，末尾追加商户密钥，再取 MD5。
 */
export function epaySign(params: Record<string, string>, key: string): string {
  const keys = Object.keys(params).filter((k) => k !== 'sign' && k !== 'sign_type' && params[k] !== '').sort();
  const raw = keys.map((k) => `${k}=${params[k]}`).join('&') + key;
  return md5Hex(raw);
}
