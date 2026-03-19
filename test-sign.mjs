import { sign, createPublicKey, verify } from 'crypto';

const privateKeyPem = `-----BEGIN PRIVATE KEY-----
MC4CAQAwBQYDK2VwBCIEIHwWlRlcUB3l0WnzoCpg4rnyz3fQu8OKVTxuHWk6j3NF
-----END PRIVATE KEY-----`;

const payload = 'test payload';
const sig = sign(null, Buffer.from(payload), privateKeyPem);
console.log('Signature:', sig.toString('base64url'));

// Verify
const publicKeyPem = `-----BEGIN PUBLIC KEY-----
MCowBQYDK2VwAyEA7ag5DZuHmFtWShlie3pT7QnKvuPICMlpJKj/1ZHXU9M=
-----END PUBLIC KEY-----`;
const pubKey = createPublicKey(publicKeyPem);
const valid = verify(null, Buffer.from(payload), pubKey, sig);
console.log('Verify:', valid);
