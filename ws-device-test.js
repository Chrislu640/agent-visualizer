import WebSocket from 'ws';
import { sign, createPublicKey, verify } from 'crypto';
import { readFileSync } from 'fs';
import { homedir } from 'os';

const ED25519_SPKI_PREFIX = Buffer.from('302a300506032b6570032100', 'hex');

// Load device identity from ~/.openclaw/identity/device.json
const deviceIdentity = JSON.parse(readFileSync(homedir() + '/.openclaw/identity/device.json', 'utf8'));
const DEVICE_IDENTITY = {
  deviceId: deviceIdentity.deviceId,
  publicKeyPem: deviceIdentity.publicKeyPem,
  privateKeyPem: deviceIdentity.privateKeyPem
};

// Load device token from ~/.openclaw/identity/device-auth.json
const deviceAuth = JSON.parse(readFileSync(homedir() + '/.openclaw/identity/device-auth.json', 'utf8'));
const DEVICE_TOKEN = deviceAuth.tokens.operator.token;

console.log('Device ID:', DEVICE_IDENTITY.deviceId);
console.log('Device Token:', DEVICE_TOKEN);
console.log('Private Key:', DEVICE_IDENTITY.privateKeyPem);

// Base64url encode without padding
function base64UrlEncode(buffer) {
  return buffer.toString('base64url').replace(/=/g, '');
}

// Sign payload with Ed25519 private key
function signPayload(privateKeyPem, payload) {
  const privateKey = privateKeyPem.trim();
  console.log('Signing payload:', payload);
  const signature = sign(null, Buffer.from(payload), privateKey);
  console.log('Raw signature (hex):', signature.toString('hex'));
  return base64UrlEncode(signature);
}

// Build device auth payload (v3 format)
function buildDeviceAuthPayload(params) {
  const scopes = params.scopes.join(',');
  const token = params.token ?? '';
  const platform = params.platform.toLowerCase();
  const deviceFamily = 'unknown';

  return [
    'v3',
    params.deviceId,
    params.clientId,
    params.clientMode,
    params.role,
    scopes,
    String(params.signedAtMs),
    token,
    params.nonce,
    platform,
    deviceFamily
  ].join('|');
}

// Derive raw public key (base64url) from PEM
function derivePublicKeyRaw(publicKeyPem) {
  const spki = createPublicKey(publicKeyPem).export({
    type: 'spki',
    format: 'der'
  });
  if (spki.length === ED25519_SPKI_PREFIX.length + 32 && spki.subarray(0, ED25519_SPKI_PREFIX.length).equals(ED25519_SPKI_PREFIX)) {
    return base64UrlEncode(spki.subarray(ED25519_SPKI_PREFIX.length));
  }
  return base64UrlEncode(spki);
}

const ws = new WebSocket('ws://127.0.0.1:18789');

ws.on('open', () => {
  console.log('Connected');
});

ws.on('message', (data) => {
  const msg = JSON.parse(data.toString());
  console.log('Received:', JSON.stringify(msg, null, 2));

  // Handle challenge
  if (msg.type === 'event' && msg.event === 'connect.challenge' && msg.payload) {
    const { nonce, ts } = msg.payload;
    console.log('Challenge nonce:', nonce);

    const scopes = ['operator.admin', 'operator.write'];
    const signedAtMs = Date.now();
    const role = 'operator';
    const platform = process.platform || 'linux';

    // Build and sign payload
    const payload = buildDeviceAuthPayload({
      deviceId: DEVICE_IDENTITY.deviceId,
      clientId: 'cli',
      clientMode: 'cli',
      role,
      scopes,
      signedAtMs,
      token: DEVICE_TOKEN,
      nonce,
      platform
    });

    const signature = signPayload(DEVICE_IDENTITY.privateKeyPem, payload);
    const publicKeyRaw = derivePublicKeyRaw(DEVICE_IDENTITY.publicKeyPem);

    console.log('Device auth payload:', payload);
    console.log('Signature:', signature);
    console.log('Public key (raw):', publicKeyRaw);

    // Verify locally before sending
    const sigBuffer = Buffer.from(signature, 'base64url');
    const localVerify = verify(null, Buffer.from(payload), DEVICE_IDENTITY.publicKeyPem, sigBuffer);
    console.log('Local verification:', localVerify);

    // Send connect request with device identity
    ws.send(JSON.stringify({
      type: 'req',
      id: 'connect_1',
      method: 'connect',
      params: {
        minProtocol: 3,
        maxProtocol: 3,
        client: {
          id: 'cli',
          displayName: 'Agent Visualizer',
          version: '1.0.0',
          platform,
          mode: 'cli',
          deviceFamily: 'unknown'
        },
        scopes,
        auth: {
          token: DEVICE_TOKEN
        },
        device: {
          id: DEVICE_IDENTITY.deviceId,
          publicKey: publicKeyRaw,
          signature,
          signedAt: signedAtMs,
          nonce
        }
      }
    }));
  }

  // Handle connect response
  if (msg.type === 'res' && msg.id === 'connect_1') {
    if (msg.ok) {
      console.log('✅ Authenticated with device identity!');
      console.log('Payload:', JSON.stringify(msg.payload, null, 2));

      // Test chat.send
      setTimeout(() => {
        console.log('\n--- Testing chat.send method ---');
        ws.send(JSON.stringify({
          type: 'req',
          id: 'chat_1',
          method: 'chat.send',
          params: {
            sessionKey: 'agent:main:main',
            message: 'Hello from device auth test!',
            idempotencyKey: 'test_' + Date.now()
          }
        }));
      }, 500);
    } else {
      console.log('❌ Authentication failed:', msg.error);
    }
  }

  // Handle chat.send response
  if (msg.type === 'res' && msg.id === 'chat_1') {
    console.log('chat.send response:', JSON.stringify(msg, null, 2));
    if (msg.ok) {
      console.log('✅ chat.send succeeded!');
    } else {
      console.log('❌ chat.send failed:', msg.error);
    }
  }
});

ws.on('error', (err) => {
  console.error('WS Error:', err.message);
});

ws.on('close', (code, reason) => {
  console.log('Closed:', code, reason?.toString() || '');
});

setTimeout(() => ws.close(), 10000);
